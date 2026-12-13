import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/auth_interceptor.dart';
import 'package:mobile/core/storage/secure_storage.dart';
import 'package:mocktail/mocktail.dart';

class _MockStorage extends Mock implements SecureStorage {}

class _RequestHandler extends RequestInterceptorHandler {
  RequestOptions? passed;
  @override
  void next(RequestOptions requestOptions) => passed = requestOptions;
}

class _ErrorHandler extends ErrorInterceptorHandler {
  @override
  void next(DioException err) {}
}

/// ADR-101 — a 401 must only sign the user out when it is about the session currently stored.
void main() {
  late _MockStorage storage;
  late ProviderContainer container;
  late AuthInterceptor interceptor;

  setUp(() {
    storage = _MockStorage();
    when(() => storage.deleteToken()).thenAnswer((_) async {});
    container = ProviderContainer();
    interceptor = container.read(Provider((ref) => AuthInterceptor(storage, ref)));
  });

  tearDown(() => container.dispose());

  Future<RequestOptions> send(String path, {String? storedToken}) async {
    when(() => storage.readToken()).thenAnswer((_) async => storedToken);
    final handler = _RequestHandler();
    await interceptor.onRequest(RequestOptions(path: path), handler);
    return handler.passed!;
  }

  Future<void> fail401(RequestOptions options) => interceptor.onError(
        DioException(
          requestOptions: options,
          response: Response(requestOptions: options, statusCode: 401),
        ),
        _ErrorHandler(),
      );

  test('401 for the current token clears it and signals logout', () async {
    final options = await send('/api/partner/profile', storedToken: 'tok-a');
    expect(options.headers['Authorization'], 'Bearer tok-a');
    await fail401(options);
    verify(() => storage.deleteToken()).called(1);
    expect(container.read(authLogoutSignalProvider), 1);
  });

  test('a stale 401 for a token that has since been replaced does nothing', () async {
    final options = await send('/api/partner/profile', storedToken: 'old-token');
    when(() => storage.readToken()).thenAnswer((_) async => 'new-token');
    await fail401(options);
    verifyNever(() => storage.deleteToken());
    expect(container.read(authLogoutSignalProvider), 0);
  });

  test('a 401 from the OTP verify endpoint is a login error, not a logout', () async {
    final options = await send('/api/auth/phone-number/verify', storedToken: 'tok-a');
    await fail401(options);
    verifyNever(() => storage.deleteToken());
    expect(container.read(authLogoutSignalProvider), 0);
  });

  test('a 401 on a request sent without any token does nothing', () async {
    final options = await send('/api/membership/plans');
    await fail401(options);
    verifyNever(() => storage.deleteToken());
  });
}
