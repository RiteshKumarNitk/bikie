import FirebaseCore
import FirebaseMessaging
import Flutter
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    // Configured natively (before any plugin) so the APNs token callback below can always reach
    // Messaging — Dart's Firebase.initializeApp() then reuses this same default app.
    if FirebaseApp.app() == nil {
      FirebaseApp.configure()
    }
    let launched = super.application(application, didFinishLaunchingWithOptions: launchOptions)
    // firebase_messaging is supposed to call this when it registers, but with the UIScene /
    // implicit-engine setup it never did: no APNs callback fired, so no FCM token and no
    // push_subscription row (verified on device, 2026-12-17). Requesting it here is harmless —
    // it shows no prompt (permission is asked separately) and iOS dedupes repeat requests.
    application.registerForRemoteNotifications()
    return launched
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
  }

  // firebase_messaging picks the APNs token type from the build configuration (Debug → sandbox,
  // anything else → production), not from how the app is actually signed. A Release build signed
  // with a development profile (`flutter run --release` on a test iPhone) gets a sandbox token
  // labelled "production", and APNs silently drops every push. `.unknown` makes Firebase read
  // the real aps-environment from the embedded provisioning profile instead — correct for local,
  // TestFlight and App Store builds alike. Runs after super so it overrides the plugin's value.
  override func application(
    _ application: UIApplication,
    didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
  ) {
    super.application(application, didRegisterForRemoteNotificationsWithDeviceToken: deviceToken)
    Messaging.messaging().setAPNSToken(deviceToken, type: .unknown)
    // Native log lines (unlike Dart's print, these reach the device console in release builds).
    NSLog("[Push][native] APNs token received (%d bytes)", deviceToken.count)
    Messaging.messaging().token { token, error in
      if let error = error {
        NSLog("[Push][native] FCM token error: %@", error.localizedDescription)
      } else {
        NSLog("[Push][native] FCM token ok: %@…", String((token ?? "nil").prefix(12)))
      }
    }
  }

  override func application(
    _ application: UIApplication,
    didFailToRegisterForRemoteNotificationsWithError error: Error
  ) {
    super.application(application, didFailToRegisterForRemoteNotificationsWithError: error)
    NSLog("[Push][native] APNs registration FAILED: %@", error.localizedDescription)
  }
}
