import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/providers.dart';
import 'package:mobile/core/push/push_registration_service.dart';
import 'package:mobile/core/router/app_router.dart';
import 'package:mobile/core/storage/app_preferences.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/user_model.dart';
import 'package:mobile/features/auth/domain/auth_controller.dart';
import 'package:mobile/features/auth/domain/auth_state.dart';
import 'package:mobile/features/nearby_riders/domain/rider_findability_service.dart';
import 'package:mocktail/mocktail.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _MockPush extends Mock implements PushRegistrationService {}

class _MockFindability extends Mock implements RiderFindabilityService {}

class _MockAuthRepository extends Mock implements AuthRepository {}

class _TestAuthController extends AuthController {
  _TestAuthController() : super(_MockAuthRepository(), _MockPush(), _MockFindability());

  void set(AuthState value) => state = value;
}

UserModel _user(String accountType) => UserModel.fromJson({
      'id': 'u1',
      'name': 'Test',
      'email': 't@bikie.app',
      'role': 'RENTER',
      'accountType': accountType,
    });

/// The router must be built once and survive auth changes: rebuilding it on login disposed the
/// Login/Signup screen mid-flow (new Riders skipped onboarding; SP signup could stop before its
/// account type was applied).
void main() {
  test('routerProvider keeps the same GoRouter across login, account-type change and logout', () async {
    SharedPreferences.setMockInitialValues({});
    final prefs = AppPreferences(await SharedPreferences.getInstance());
    final auth = _TestAuthController()..set(const AuthState.unauthenticated());
    final container = ProviderContainer(overrides: [
      appPreferencesProvider.overrideWithValue(prefs),
      authControllerProvider.overrideWith((ref) => auth),
    ]);
    addTearDown(container.dispose);

    final router = container.read(routerProvider);
    auth.set(AuthState.authenticated(_user('RIDER')));
    container.read(authFlowInProgressProvider.notifier).state = true;
    auth.set(AuthState.authenticated(_user('SERVICE_PROVIDER')));
    auth.set(const AuthState.unauthenticated());

    expect(identical(container.read(routerProvider), router), isTrue);
  });
}
