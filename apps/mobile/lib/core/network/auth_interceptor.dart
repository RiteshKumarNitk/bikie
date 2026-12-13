import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../storage/secure_storage.dart';

/// Bumped by [AuthInterceptor] whenever a request comes back 401, so the
/// auth feature (which depends on `core`, never the reverse) can react by
/// clearing its in-memory session state. See ADR-007 in `.docs/DECISIONS.md`.
final authLogoutSignalProvider = StateProvider<int>((ref) => 0);

/// Attaches the stored bearer token to every request except the auth
/// endpoints themselves, and clears it on a 401.
///
/// ADR-101 — a 401 only signs the user out when it is really about the CURRENT session:
/// - the request must have carried a bearer token, and that token must still be the one in
///   storage (a slow request that started before a fresh login must not wipe the new token);
/// - Better Auth's own sign-in/OTP endpoints are excluded — a wrong code or password there is
///   a login error for the login screen, not "your session expired".
class AuthInterceptor extends Interceptor {
  AuthInterceptor(this._storage, this._ref);

  final SecureStorage _storage;
  final Ref _ref;

  static const _unauthenticatedPaths = ['/api/auth/sign-in/email', '/api/auth/sign-up/email'];

  /// Requests whose 401 is a login failure, never a session expiry.
  static const _noLogoutPaths = [
    '/api/auth/sign-in/',
    '/api/auth/sign-up/',
    '/api/auth/phone-number/',
    '/api/otp/',
  ];

  static const _sentTokenKey = 'bikie_sent_bearer_token';

  @override
  Future<void> onRequest(RequestOptions options, RequestInterceptorHandler handler) async {
    final isAuthEndpoint = _unauthenticatedPaths.any((p) => options.path.contains(p));
    if (!isAuthEndpoint) {
      final token = await _storage.readToken();
      if (token != null) {
        options.headers['Authorization'] = 'Bearer $token';
        options.extra[_sentTokenKey] = token;
      }
    }
    handler.next(options);
  }

  @override
  Future<void> onError(DioException err, ErrorInterceptorHandler handler) async {
    if (err.response?.statusCode == 401 && await _isCurrentSessionRejected(err.requestOptions)) {
      await _storage.deleteToken();
      _ref.read(authLogoutSignalProvider.notifier).state++;
    }
    handler.next(err);
  }

  Future<bool> _isCurrentSessionRejected(RequestOptions options) async {
    if (_noLogoutPaths.any((p) => options.path.contains(p))) return false;
    final sentToken = options.extra[_sentTokenKey] as String?;
    if (sentToken == null) return false;
    return sentToken == await _storage.readToken();
  }
}
