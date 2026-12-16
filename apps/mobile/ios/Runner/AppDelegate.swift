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
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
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
  }
}
