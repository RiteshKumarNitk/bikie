import 'dart:async';
import 'dart:convert';
import 'dart:ui' show Color;

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart'
    show TargetPlatform, debugPrint, defaultTargetPlatform, kIsWeb, visibleForTesting;
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import 'push_channels.dart';

/// Fires whenever a notification is tapped — whether the OS auto-displayed it
/// (background/terminated, FCM's own tap intent) or we drew it ourselves (foreground, a local
/// notification). Payload is always the notify() call's `{type, entity, entityId}`. A plain
/// broadcast stream rather than a Riverpod provider, because the isolate that handles a
/// terminated-app launch has no `ProviderContainer` at all — `NotificationDeepLinkResolver`
/// (which does need Riverpod, for Dio) subscribes to this from the main isolate instead.
final StreamController<Map<String, String>> notificationTapController =
    StreamController<Map<String, String>>.broadcast();

/// The notification tap that launched a terminated app, if any (ADR-114). Kept here instead of
/// being added to [notificationTapController]: bootstrap runs before `runApp()`, when nothing is
/// listening yet, and a broadcast stream drops events with no listener — so a helper tapping an
/// SOS push from a closed app used to land on Home instead of the alert. `pushTapListenerProvider`
/// takes it once it has subscribed.
Map<String, String>? _launchTap;

/// Returns the launch tap once, then forgets it, so it is never handled twice.
Map<String, String>? takeLaunchNotificationTap() {
  final tap = _launchTap;
  _launchTap = null;
  return tap;
}

@visibleForTesting
void setLaunchNotificationTapForTest(Map<String, String>? tap) => _launchTap = tap;

final FlutterLocalNotificationsPlugin localNotificationsPlugin = FlutterLocalNotificationsPlugin();

Map<String, String> _stringData(Map<String, dynamic> data) =>
    data.map((key, value) => MapEntry(key, value?.toString() ?? ''));

/// Foreground display details for a notification in [channel]. `sos_channel` already has
/// `Importance.max` + sound + vibration (`push_channels.dart`), which is what actually drives
/// heads-up/sound/vibration on Android 8+ — the extras here (red tint, public lock-screen
/// visibility, the `alarm` category) are the visual/semantic layer on top, scoped to SOS only
/// so every other notification type renders exactly as before.
AndroidNotificationDetails buildAndroidNotificationDetails(AndroidNotificationChannel channel) {
  final isSos = channel.id == PushChannels.sos.id;
  return AndroidNotificationDetails(
    channel.id,
    channel.name,
    channelDescription: channel.description,
    importance: Importance.max,
    priority: Priority.high,
    color: isSos ? const Color(0xFFEF4444) : null,
    visibility: isSos ? NotificationVisibility.public : null,
    category: isSos ? AndroidNotificationCategory.alarm : null,
  );
}

/// iOS has no channel concept — every type gets the same alert/badge/sound treatment. SOS's
/// extra urgency on Android (red tint, lock-screen visibility, alarm category) has no iOS
/// equivalent short of a `critical` entitlement Apple grants case-by-case, which this app does
/// not have; out of scope here.
const _darwinNotificationDetails = DarwinNotificationDetails(presentAlert: true, presentBadge: true, presentSound: true);

/// Must be a top-level (or static) function — firebase_messaging spawns a fresh background
/// isolate to run this for a backgrounded/terminated app, which shares no state with the main
/// isolate. Android already auto-displays `message.notification` from the system tray in this
/// case, so there is nothing to draw here; this only exists so plugin calls in this isolate
/// (e.g. a token read) have an initialized Firebase app to call into.
@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  await Firebase.initializeApp();
}

/// Call once, before `runApp` — sets up everything that doesn't need a BuildContext or a
/// Riverpod `Ref`: Firebase itself, the background handler, the local-notification channels,
/// and the three listeners that turn an incoming/tapped push into a `notificationTapController`
/// event (foreground display, background-tap, and terminated-launch respectively).
///
/// Android and iOS only (ADR-035, extended to iOS) — a no-op everywhere else. This matters in
/// practice: `flutter run` with no device attached falls back to Chrome, and
/// `Firebase.initializeApp()` on web needs explicit `FirebaseOptions` we don't provide (there is
/// no `google-services.json` equivalent auto-loaded on web) — calling it unconditionally crashes
/// the app on launch there.
///
/// Everything below is wrapped in a try/catch and must never let an exception escape: `main()`
/// awaits this *before* `runApp()`, so an uncaught throw here — e.g. `Firebase.initializeApp()`
/// failing because `android/app/google-services.json` hasn't been added yet — would take the
/// entire app down before a single frame renders, on every device, not just fail push setup.
/// Push notifications are an enhancement; the app must always start without them.
///
/// A try/catch alone only guards against a *thrown* failure, not a *hung* one — a native plugin
/// call that never resolves (e.g. a broken platform channel) would still block `main()` from
/// ever reaching `runApp()`, with no exception for the catch below to even see. The outer
/// `.timeout()` in `bootstrapPushNotifications()` is what actually guarantees `main()` always
/// proceeds.
Future<void> bootstrapPushNotifications() async {
  if (kIsWeb ||
      (defaultTargetPlatform != TargetPlatform.android && defaultTargetPlatform != TargetPlatform.iOS)) {
    return;
  }

  try {
    await _bootstrapPushNotificationsInner().timeout(
      const Duration(seconds: 8),
      onTimeout: () => debugPrint('[Push] bootstrap timed out, continuing without push notifications'),
    );
  } catch (error, stackTrace) {
    debugPrint('[Push] bootstrap failed, continuing without push notifications: $error\n$stackTrace');
  }
}

Future<void> _bootstrapPushNotificationsInner() async {
  try {
    await Firebase.initializeApp();
    FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);

    await localNotificationsPlugin.initialize(
      const InitializationSettings(
        android: AndroidInitializationSettings('@mipmap/launcher_icon'),
        // Permission is requested separately via NotificationPermissionController, not here.
        iOS: DarwinInitializationSettings(requestAlertPermission: false, requestBadgePermission: false, requestSoundPermission: false),
      ),
      onDidReceiveNotificationResponse: (response) {
        final payload = response.payload;
        if (payload == null || payload.isEmpty) return;
        final decoded = jsonDecode(payload) as Map;
        notificationTapController.add(decoded.map((k, v) => MapEntry(k.toString(), v?.toString() ?? '')));
      },
    );

    final androidPlugin = localNotificationsPlugin
        .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    if (androidPlugin != null) {
      for (final channel in PushChannels.all) {
        await androidPlugin.createNotificationChannel(channel);
      }
    }

    // Foreground: FCM does NOT auto-display a system-tray notification while the app is open —
    // draw it ourselves via flutter_local_notifications, in the channel matching its type.
    FirebaseMessaging.onMessage.listen((message) async {
      final notification = message.notification;
      if (notification == null) return;
      final channel = PushChannels.forType(message.data['type'] as String?);
      await localNotificationsPlugin.show(
        message.hashCode,
        notification.title,
        notification.body,
        NotificationDetails(
          android: buildAndroidNotificationDetails(channel),
          iOS: _darwinNotificationDetails,
        ),
        payload: jsonEncode(_stringData(message.data)),
      );
    });

    // Backgrounded app, tapped: the OS already drew the notification; this only fires on tap.
    FirebaseMessaging.onMessageOpenedApp.listen((message) {
      notificationTapController.add(_stringData(message.data));
    });

    // Terminated app, launched by tapping a notification: check once at startup and keep it for
    // `pushTapListenerProvider` (see [_launchTap]). Two sources: a push the OS drew itself, and
    // one we drew as a local notification while the app was open, then tapped after it closed.
    final initialMessage = await FirebaseMessaging.instance.getInitialMessage();
    if (initialMessage != null) {
      _launchTap = _stringData(initialMessage.data);
    } else {
      final launch = await localNotificationsPlugin.getNotificationAppLaunchDetails();
      final payload = launch?.notificationResponse?.payload;
      if (launch?.didNotificationLaunchApp == true && payload != null && payload.isNotEmpty) {
        final decoded = jsonDecode(payload) as Map;
        _launchTap = decoded.map((k, v) => MapEntry(k.toString(), v?.toString() ?? ''));
      }
    }
  } catch (error, stackTrace) {
    debugPrint('[Push] bootstrap failed, continuing without push notifications: $error\n$stackTrace');
  }
}
