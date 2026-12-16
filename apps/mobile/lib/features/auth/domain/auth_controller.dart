import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/network/auth_interceptor.dart';
import '../../../core/push/push_registration_service.dart';
import '../../legal/data/legal_models.dart';
import '../../nearby_riders/domain/rider_findability_service.dart';
import '../data/auth_repository.dart';
import 'auth_state.dart';

final authControllerProvider = StateNotifierProvider<AuthController, AuthState>((ref) {
  final controller = AuthController(
    ref.watch(authRepositoryProvider),
    ref.watch(pushRegistrationServiceProvider),
    ref.watch(riderFindabilityServiceProvider),
  );
  ref.listen<int>(authLogoutSignalProvider, (previous, next) {
    if (previous != null && next != previous) {
      controller.forceLogout();
    }
  });
  controller.bootstrap();
  return controller;
});

class AuthController extends StateNotifier<AuthState> {
  AuthController(
    this._repository,
    this._push,
    this._findability, {
    List<Duration> bootstrapRetryDelays = const [Duration(seconds: 1), Duration(seconds: 3)],
  })  : _bootstrapRetryDelays = bootstrapRetryDelays,
        super(const AuthState.unknown());

  static const connectionErrorMessage =
      "Couldn't connect to BIKIE. Check your internet connection and try again.";

  final AuthRepository _repository;
  final List<Duration> _bootstrapRetryDelays;
  final PushRegistrationService _push;
  final RiderFindabilityService _findability;

  /// The very first thing that runs after `runApp()` — `main.dart` shows the branded
  /// `SplashScreen` (and the router's `redirect` refuses to navigate anywhere) for as long as
  /// `state` stays `AuthState.unknown()`. This method must always resolve to *some* state,
  /// never hang (an earlier version only caught `ApiException` and left the app stuck on the
  /// splash screen forever when secure storage or JSON parsing threw).
  ///
  /// ADR-102 — it must also never sign a user out just because the server was unreachable.
  /// It used to map EVERY failure to `unauthenticated`, so opening the app on a weak network,
  /// or during a server restart/timeout, dropped a still-valid session onto the login screen
  /// ("the app logs me out after some time"). Now:
  /// - no stored token, or the server says there is no session → `unauthenticated`;
  /// - 401 → `unauthenticated` (the interceptor has already cleared the token);
  /// - network error / 5xx → retried, then `unknown(connectionErrorMessage)` with the token
  ///   kept, so the splash screen offers Retry instead of a login form;
  /// - anything else (other 4xx, unparseable response) → `unauthenticated`, as before.
  Future<void> bootstrap() async {
    if (state.status == AuthStatus.unknown && state.error != null) {
      state = const AuthState.unknown(); // Retry tapped — back to the spinner.
    }
    for (var attempt = 0;; attempt++) {
      try {
        final user = await _repository.getSession();
        if (user == null) {
          state = const AuthState.unauthenticated();
        } else {
          state = AuthState.authenticated(user);
          unawaited(_push.registerForCurrentUser());
          unawaited(_findability.restore());
        }
        return;
      } on ApiException catch (e) {
        final transient = e.statusCode == 0 || e.statusCode >= 500;
        if (!transient) {
          // A 401 has already triggered forceLogout() via the interceptor's signal; don't
          // overwrite its "session expired" message.
          if (state.status != AuthStatus.unauthenticated) state = const AuthState.unauthenticated();
          return;
        }
        if (attempt < _bootstrapRetryDelays.length) {
          await Future<void>.delayed(_bootstrapRetryDelays[attempt]);
          continue;
        }
        state = const AuthState.unknown(connectionErrorMessage);
        return;
      } catch (_) {
        state = const AuthState.unauthenticated();
        return;
      }
    }
  }

  Future<void> signIn({required String email, required String password}) async {
    try {
      final user = await _repository.signIn(email: email, password: password);
      state = AuthState.authenticated(user);
      unawaited(_push.registerForCurrentUser());
      unawaited(_findability.restore());
    } on ApiException catch (e) {
      state = AuthState.unauthenticated(e.message);
      rethrow;
    }
  }

  Future<void> signUp({required String name, required String email, required String password}) async {
    try {
      final user = await _repository.signUp(name: name, email: email, password: password);
      state = AuthState.authenticated(user);
      unawaited(_push.registerForCurrentUser());
      unawaited(_findability.restore());
    } on ApiException catch (e) {
      state = AuthState.unauthenticated(e.message);
      rethrow;
    }
  }

  /// Establishes a session from a verified OTP. Left un-caught on failure
  /// (state stays unauthenticated) — the caller (the OTP entry screen) shows
  /// its own inline error, same as the web's local `serverError` state.
  /// ADR-057 — `reqId` non-null routes through MSG91's widget verify first (release builds);
  /// see `AuthRepository.verifyOtp`.
  Future<void> verifyOtp({
    required String phoneNumber,
    required String code,
    String? reqId,
    LegalConsent? legalConsent,
  }) async {
    final user = await _repository.verifyOtp(
      phoneNumber: phoneNumber,
      code: code,
      reqId: reqId,
      legalConsent: legalConsent,
    );
    state = AuthState.authenticated(user);
    unawaited(_push.registerForCurrentUser());
    unawaited(_findability.restore());
  }

  Future<void> signOut() async {
    unawaited(_push.unregisterCurrentDevice());
    _findability.stop();
    try {
      await _repository.signOut();
    } catch (_) {
      // The local token is already deleted (AuthRepository.signOut's finally); a failed or
      // offline server call must never leave the user stuck signed in.
    }
    state = const AuthState.unauthenticated();
  }

  void forceLogout() {
    unawaited(_push.unregisterCurrentDevice());
    _findability.stop();
    state = const AuthState.unauthenticated('Your session has expired. Please log in again.');
  }

  /// Re-fetches the session and refreshes cached `state.user`. Needed after anything that
  /// changes the user's name/photo through `AuthRepository.updateUser` directly (onboarding's
  /// "Full name"/photo fields) — that call updates the account server-side but, unlike
  /// `signIn`/`signUp`/`verifyOtp` above, has no way to update this controller's own state on
  /// its own, so screens reading `authControllerProvider` (Profile's name/avatar) kept showing
  /// the stale value until the next full app restart.
  Future<void> refreshSession() async {
    final user = await _repository.getSession();
    if (user != null) state = AuthState.authenticated(user);
  }
}
