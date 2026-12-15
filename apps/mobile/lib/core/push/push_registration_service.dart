import 'dart:async';
import 'dart:io';

import 'package:device_info_plus/device_info_plus.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:package_info_plus/package_info_plus.dart';

import 'push_token_repository.dart';

final pushRegistrationServiceProvider = Provider<PushRegistrationService>((ref) {
  return PushRegistrationService(ref.watch(pushTokenRepositoryProvider));
});

/// Obtains an FCM token and registers it against the existing push-token route — called right
/// after a successful login/signup/OTP-verify/session-bootstrap (ADR-035), and again whenever
/// notification permission becomes granted. Also re-registers on token refresh (FCM rotates
/// tokens occasionally) and removes the token on logout. Android and iOS only (ADR-035, extended
/// to iOS) — every method below is a no-op on any other platform.
///
/// Does NOT ask for notification permission. That used to happen here, silently, as a side effect
/// of login — the dialog appeared with no explanation while the app was navigating (and, for a new
/// Service Provider, at the same moment as the location dialog), and if it was dismissed nothing
/// ever asked again. Permission is now requested deliberately, with an explanation
/// (`notification_permission.dart` / `NotificationPermissionPrompt`). The token is registered
/// regardless: an FCM token is valid while notifications are off, so the moment the user turns
/// them on, pushes arrive — no restart or re-login needed.
class PushRegistrationService {
  PushRegistrationService(this._repository);

  final PushTokenRepository _repository;
  StreamSubscription<String>? _refreshSub;
  bool _registered = false;

  Future<void> registerForCurrentUser() async {
    if ((!Platform.isAndroid && !Platform.isIOS) || _registered) return;
    try {
      if (Platform.isIOS && !await _waitForApnsToken()) return;
      final token = await FirebaseMessaging.instance.getToken();
      if (token == null) return;
      await _register(token);
      // Only once it actually succeeded — a failed attempt is retried on the next call.
      _registered = true;
      _refreshSub ??= FirebaseMessaging.instance.onTokenRefresh.listen(_register);
    } catch (_) {
      // Push registration is a best-effort enhancement — it must never break login.
    }
  }

  /// On iOS, `FirebaseMessaging.getToken()` needs an APNs token to exist first — right after
  /// launch there's a brief window where it doesn't yet. A handful of short retries covers that;
  /// if it's still null (e.g. no real APNs entitlement/provisioning, or a simulator), give up
  /// rather than hang — push registration must never block login.
  Future<bool> _waitForApnsToken() async {
    for (var attempt = 0; attempt < 5; attempt++) {
      if (await FirebaseMessaging.instance.getAPNSToken() != null) return true;
      await Future<void>.delayed(const Duration(milliseconds: 500));
    }
    return false;
  }

  Future<void> _register(String token) async {
    var deviceId = 'unknown';
    String? deviceName;
    try {
      if (Platform.isAndroid) {
        final android = await DeviceInfoPlugin().androidInfo;
        deviceId = android.id;
        deviceName = '${android.manufacturer} ${android.model}'.trim();
      } else if (Platform.isIOS) {
        final ios = await DeviceInfoPlugin().iosInfo;
        deviceId = ios.identifierForVendor ?? deviceId;
        deviceName = ios.name;
      }
    } catch (_) {
      // Fall back to the generic deviceId above — registration still proceeds.
    }
    final packageInfo = await PackageInfo.fromPlatform();
    await _repository.register(
      token: token,
      deviceId: deviceId,
      deviceName: deviceName,
      appVersion: '${packageInfo.version}+${packageInfo.buildNumber}',
    );
  }

  Future<void> unregisterCurrentDevice() async {
    if (!Platform.isAndroid && !Platform.isIOS) return;
    try {
      final token = await FirebaseMessaging.instance.getToken();
      if (token != null) await _repository.unregister(token);
      await FirebaseMessaging.instance.deleteToken();
    } catch (_) {
      // Logout must never hang/fail on push cleanup.
    }
    await _refreshSub?.cancel();
    _refreshSub = null;
    _registered = false;
  }
}
