import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/storage/app_preferences.dart';
import 'package:mobile/core/widgets/be_findable_prompt.dart';
import 'package:mobile/core/providers.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/user_model.dart';
import 'package:mobile/features/auth/domain/auth_controller.dart';
import 'package:mobile/features/auth/domain/auth_state.dart';
import 'package:mobile/features/nearby_riders/domain/nearby_riders_providers.dart';
import 'package:mobile/features/nearby_riders/domain/rider_findability_service.dart';
import 'package:mobile/features/nearby_riders/domain/rider_location_permission.dart';
import 'package:mobile/core/push/push_registration_service.dart';
import 'package:mocktail/mocktail.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _MockFindability extends Mock implements RiderFindabilityService {}

class _MockAuthRepository extends Mock implements AuthRepository {}

class _MockPush extends Mock implements PushRegistrationService {}

UserModel _user(String accountType) => UserModel.fromJson({
      'id': 'u1',
      'name': 'Test User',
      'email': 't@bikie.app',
      'role': accountType == 'SERVICE_PROVIDER' ? 'PARTNER' : 'RENTER',
      'accountType': accountType,
    });

void main() {
  late _MockFindability findability;
  late _MockAuthRepository authRepository;
  late _MockPush push;
  late AppPreferences prefs;

  setUp(() async {
    resetBeFindablePromptForTest();
    findability = _MockFindability();
    authRepository = _MockAuthRepository();
    push = _MockPush();
    when(() => push.registerForCurrentUser()).thenAnswer((_) async {});
    SharedPreferences.setMockInitialValues({});
    prefs = AppPreferences(await SharedPreferences.getInstance());
  });

  Future<void> pumpGate(
    WidgetTester tester, {
    required String accountType,
    bool sharing = false,
  }) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          appPreferencesProvider.overrideWithValue(prefs),
          riderFindabilityServiceProvider.overrideWithValue(findability),
          sharingEnabledProvider.overrideWith((ref) async => sharing),
          authControllerProvider.overrideWith(
            (ref) => AuthController(authRepository, push, findability)..state = AuthState.authenticated(_user(accountType)),
          ),
        ],
        child: const MaterialApp(home: BeFindablePromptGate(child: Scaffold(body: Text('home')))),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('offers the explainer once for a Rider who is not yet sharing', (tester) async {
    await pumpGate(tester, accountType: 'RIDER');

    expect(find.text('Turn on Be Findable'), findsOneWidget);
    expect(prefs.hasShownBeFindablePrompt, isTrue);
  });

  testWidgets('tapping Enable calls the findability service and closes the sheet', (tester) async {
    when(() => findability.enable()).thenAnswer((_) async => RiderLocationPermissionState.granted);
    await pumpGate(tester, accountType: 'RIDER');
    expect(find.text('Turn on Be Findable'), findsOneWidget);

    await tester.tap(find.text('Enable'));
    await tester.pumpAndSettle();

    verify(() => findability.enable()).called(1);
    expect(find.text('Turn on Be Findable'), findsNothing);
  });

  testWidgets('never offers it to a Service Provider account', (tester) async {
    await pumpGate(tester, accountType: 'SERVICE_PROVIDER');

    expect(find.text('Turn on Be Findable'), findsNothing);
    expect(prefs.hasShownBeFindablePrompt, isFalse);
  });

  testWidgets('never offers it when sharing is already on', (tester) async {
    await pumpGate(tester, accountType: 'RIDER', sharing: true);

    expect(find.text('Turn on Be Findable'), findsNothing);
    expect(prefs.hasShownBeFindablePrompt, isTrue);
  });

  testWidgets('never offers it again once already shown', (tester) async {
    await prefs.setHasShownBeFindablePrompt();
    await pumpGate(tester, accountType: 'RIDER');

    expect(find.text('Turn on Be Findable'), findsNothing);
  });
}
