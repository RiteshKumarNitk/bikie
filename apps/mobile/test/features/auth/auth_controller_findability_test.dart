import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exception.dart';
import 'package:mobile/core/push/push_registration_service.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/user_model.dart';
import 'package:mobile/features/auth/domain/auth_controller.dart';
import 'package:mobile/features/auth/domain/auth_state.dart';
import 'package:mobile/features/nearby_riders/domain/rider_findability_service.dart';
import 'package:mocktail/mocktail.dart';

class _MockAuthRepository extends Mock implements AuthRepository {}

class _MockPush extends Mock implements PushRegistrationService {}

class _MockFindability extends Mock implements RiderFindabilityService {}

UserModel _rider({String id = 'u1'}) => UserModel.fromJson({
      'id': id,
      'name': 'Test',
      'email': '$id@bikie.app',
      'role': 'RENTER',
      'accountType': 'RIDER',
    });

void main() {
  late _MockAuthRepository authRepository;
  late _MockPush push;
  late _MockFindability findability;

  setUp(() {
    authRepository = _MockAuthRepository();
    push = _MockPush();
    findability = _MockFindability();
    when(() => push.registerForCurrentUser()).thenAnswer((_) async {});
    when(() => push.unregisterCurrentDevice()).thenAnswer((_) async {});
    when(() => findability.restore()).thenAnswer((_) async {});
  });

  AuthController controller() => AuthController(authRepository, push, findability);

  group('session bootstrap/login restores the signed-in account\'s findability preference', () {
    test('bootstrap() with an existing session restores it', () async {
      when(() => authRepository.getSession()).thenAnswer((_) async => _rider());
      await controller().bootstrap();
      verify(() => findability.restore()).called(1);
    });

    test('bootstrap() with no session never restores anything', () async {
      when(() => authRepository.getSession()).thenAnswer((_) async => null);
      await controller().bootstrap();
      verifyNever(() => findability.restore());
    });

    test('signIn() restores the just-signed-in account\'s own preference', () async {
      when(() => authRepository.signIn(email: any(named: 'email'), password: any(named: 'password')))
          .thenAnswer((_) async => _rider());
      await controller().signIn(email: 'a@bikie.app', password: 'x');
      verify(() => findability.restore()).called(1);
    });

    test('verifyOtp() restores the account\'s preference after OTP sign-in', () async {
      when(() => authRepository.verifyOtp(
            phoneNumber: any(named: 'phoneNumber'),
            code: any(named: 'code'),
            reqId: any(named: 'reqId'),
            legalConsent: any(named: 'legalConsent'),
          )).thenAnswer((_) async => _rider());
      await controller().verifyOtp(phoneNumber: '+911234567890', code: '1234');
      verify(() => findability.restore()).called(1);
    });
  });

  group('logout stops findability tracking so it never leaks into the next session', () {
    test('signOut() stops it', () async {
      when(() => authRepository.signOut()).thenAnswer((_) async {});
      await controller().signOut();
      verify(() => findability.stop()).called(1);
    });

    test('signOut() still signs out locally when the server call fails', () async {
      when(() => authRepository.signOut()).thenThrow(ApiException(statusCode: 400, message: 'Invalid JSON'));
      final ctrl = controller();
      await ctrl.signOut();
      expect(ctrl.state, const AuthState.unauthenticated());
    });

    test('forceLogout() (expired session) also stops it', () {
      controller().forceLogout();
      verify(() => findability.stop()).called(1);
    });
  });

  test(
    'logging into a different account on the same device restores THAT account\'s own setting — '
    'restore() is called fresh on every login, never skipped because a previous session already ran it',
    () async {
      final ctrl = controller();
      when(() => authRepository.signOut()).thenAnswer((_) async {});
      when(() => authRepository.signIn(email: any(named: 'email'), password: any(named: 'password')))
          .thenAnswer((invocation) async => _rider(id: invocation.namedArguments[#email] as String));

      await ctrl.signIn(email: 'first@bikie.app', password: 'x');
      await ctrl.signOut();
      await ctrl.signIn(email: 'second@bikie.app', password: 'x');

      // restore() ran once per login (not cached/skipped the second time), and stop() ran on the
      // logout in between — each account's state is independently re-fetched from the backend.
      verify(() => findability.restore()).called(2);
      verify(() => findability.stop()).called(1);
    },
  );

  group('ADR-102 — bootstrap never signs a user out just because the server was unreachable', () {
    AuthController fastController() =>
        AuthController(authRepository, push, findability, bootstrapRetryDelays: const [Duration.zero, Duration.zero]);

    test('a network error is retried and recovers into the signed-in state', () async {
      var calls = 0;
      when(() => authRepository.getSession()).thenAnswer((_) async {
        calls++;
        if (calls < 3) throw ApiException(statusCode: 0, message: 'Network error');
        return _rider();
      });
      final c = fastController();
      await c.bootstrap();
      expect(calls, 3);
      expect(c.state.status, AuthStatus.authenticated);
    });

    test('a persistent 5xx ends on the retry splash, not the login screen', () async {
      when(() => authRepository.getSession())
          .thenAnswer((_) async => throw ApiException(statusCode: 503, message: 'down'));
      final c = fastController();
      await c.bootstrap();
      expect(c.state.status, AuthStatus.unknown);
      expect(c.state.error, AuthController.connectionErrorMessage);
      verify(() => authRepository.getSession()).called(3);
    });

    test('Retry after a connection error clears it and can succeed', () async {
      when(() => authRepository.getSession())
          .thenAnswer((_) async => throw ApiException(statusCode: 0, message: 'offline'));
      final c = fastController();
      await c.bootstrap();
      expect(c.state.error, isNotNull);
      when(() => authRepository.getSession()).thenAnswer((_) async => _rider());
      await c.bootstrap();
      expect(c.state.status, AuthStatus.authenticated);
      expect(c.state.error, isNull);
    });

    test('a 401 signs out immediately without retrying', () async {
      when(() => authRepository.getSession())
          .thenAnswer((_) async => throw ApiException(statusCode: 401, message: 'Unauthorized'));
      final c = fastController();
      await c.bootstrap();
      expect(c.state.status, AuthStatus.unauthenticated);
      verify(() => authRepository.getSession()).called(1);
    });

    test('an unexpected non-API error still resolves (never stuck on the splash)', () async {
      when(() => authRepository.getSession()).thenAnswer((_) async => throw const FormatException('bad json'));
      final c = fastController();
      await c.bootstrap();
      expect(c.state.status, AuthStatus.unauthenticated);
    });
  });
}
