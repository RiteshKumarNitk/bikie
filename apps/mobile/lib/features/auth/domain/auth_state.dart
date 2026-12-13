import '../data/user_model.dart';

enum AuthStatus { unknown, authenticated, unauthenticated }

class AuthState {
  const AuthState({required this.status, this.user, this.error});

  /// [error] non-null means `bootstrap()` could not reach the server (offline, timeout, 5xx)
  /// while a token IS stored — the splash screen shows it with a Retry button instead of
  /// treating the user as signed out. See ADR-101.
  const AuthState.unknown([String? error]) : this(status: AuthStatus.unknown, error: error);
  const AuthState.authenticated(UserModel user) : this(status: AuthStatus.authenticated, user: user);
  const AuthState.unauthenticated([String? error]) : this(status: AuthStatus.unauthenticated, error: error);

  final AuthStatus status;
  final UserModel? user;
  final String? error;

  bool get isAuthenticated => status == AuthStatus.authenticated;
}
