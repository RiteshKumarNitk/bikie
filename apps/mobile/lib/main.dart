import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'core/providers.dart';
import 'core/push/notification_deep_link.dart';
import 'core/push/push_bootstrap.dart';
import 'core/router/app_router.dart';
import 'core/storage/app_preferences.dart';
import 'core/theme/app_theme.dart';
import 'core/update/play_store_update.dart';
import 'core/widgets/responsive_frame.dart';
import 'features/auth/domain/auth_controller.dart';
import 'features/auth/domain/auth_state.dart';
import 'features/auth/presentation/widgets/msg91_widget_host.dart';
import 'features/onboarding/presentation/splash_screen.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final prefs = await SharedPreferences.getInstance();
  // Sets up Firebase, the background message handler, and local-notification channels before
  // any UI builds — so a terminated-app launch triggered by tapping a push (`getInitialMessage`,
  // checked inside this call) is captured from the very first frame (ADR-035).
  await bootstrapPushNotifications();
  runApp(
    ProviderScope(
      overrides: [appPreferencesProvider.overrideWithValue(AppPreferences(prefs))],
      child: const BikieApp(),
    ),
  );
}

class BikieApp extends ConsumerWidget {
  const BikieApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // Activates the notification-tap subscription for the app's lifetime — a no-op provider
    // watch otherwise, deduped by Riverpod so this never subscribes twice.
    ref.watch(pushTapListenerProvider);

    final status = ref.watch(authControllerProvider.select((s) => s.status));

    if (status == AuthStatus.unknown) {
      // ADR-102 — a non-null error here means the server couldn't be reached while a session
      // token is stored: offer Retry rather than dropping the user onto the login screen.
      final error = ref.watch(authControllerProvider.select((s) => s.error));
      return MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: AppTheme.dark,
        darkTheme: AppTheme.dark,
        themeMode: ThemeMode.dark,
        home: SplashScreen(
          error: error,
          onRetry: () => ref.read(authControllerProvider.notifier).bootstrap(),
        ),
      );
    }

    final router = ref.watch(routerProvider);

    // A push tap resolved to a route (possibly moments ago, via getInitialMessage — see main())
    // is applied here once we actually have a router and a settled auth state.
    //
    // `go('/')` first, then `push(next)` — NOT a bare `go(next)`. A bare `go` replaces the
    // entire navigation stack with just the target screen; for a cold start (app was killed,
    // launched by tapping the notification) that leaves nothing beneath it, so the hardware back
    // button has nowhere to pop to and Android exits the app outright instead of returning to
    // Home. Landing on Home first, then pushing the target on top, keeps the deep link's own
    // promise (the target screen is what's shown) while giving back a real screen to return to.
    ref.listen<String?>(pendingDeepLinkRouteProvider, (previous, next) {
      if (next == null || status != AuthStatus.authenticated) return;
      if (next != '/') {
        router.go('/');
        router.push(next);
      } else {
        router.go(next);
      }
      ref.read(pendingDeepLinkRouteProvider.notifier).state = null;
    });

    return MaterialApp.router(
      title: 'BIKIE',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light,
      darkTheme: AppTheme.dark,
      themeMode: ThemeMode.dark,
      routerConfig: router,
      // Mounts the headless MSG91 widget WebView once, above every route, so it's ready before
      // login/signup need it and survives navigation between them — see Msg91WidgetHost's doc
      // comment for why OTP send/verify runs through a WebView at all.
      builder: (context, child) => Stack(
        children: [
          if (child != null) ResponsiveFrame(child: child),
          const Msg91WidgetHost(),
          // Google Play in-app updates: offers a newer release as soon as it's live (release
          // builds installed from Play only; a no-op everywhere else).
          const PlayStoreUpdateChecker(),
        ],
      ),
    );
  }
}
