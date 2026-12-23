import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/storage/app_preferences.dart';
import 'package:mobile/core/push/notification_permission.dart';
import 'package:mobile/core/push/push_registration_service.dart';
import 'package:mobile/core/widgets/be_findable_prompt.dart';
import 'package:mobile/core/widgets/notification_permission_prompt.dart';
import 'package:mobile/core/providers.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/user_model.dart';
import 'package:mobile/features/auth/domain/auth_controller.dart';
import 'package:mobile/features/auth/domain/auth_state.dart';
import 'package:mobile/features/nearby_riders/domain/nearby_riders_providers.dart';
import 'package:mobile/features/nearby_riders/domain/rider_findability_service.dart';
import 'package:mobile/features/nearby_riders/domain/rider_location_permission.dart';
import 'package:mocktail/mocktail.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _MockFindability extends Mock implements RiderFindabilityService {}

class _MockAuthRepository extends Mock implements AuthRepository {}

class _MockPush extends Mock implements PushRegistrationService {}

/// Counts dialog requests; `request()` moves to [onRequest] like the real OS dialog would.
class _FakePermission implements RiderLocationPermissionService {
  _FakePermission(this.state, {this.onRequest = RiderLocationPermissionState.granted});

  RiderLocationPermissionState state;
  final RiderLocationPermissionState onRequest;
  int requests = 0;

  @override
  Future<RiderLocationPermissionState> check() async => state;

  @override
  Future<RiderLocationPermissionState> request() async {
    requests++;
    state = onRequest;
    return state;
  }

  @override
  Future<RiderLocationPermissionState> requestAlways() async => state;

  @override
  Future<void> openSystemSettings() async {}
}

class _FakeNotificationPermission implements NotificationPermissionService {
  @override
  Future<NotificationPermissionState> check() async => NotificationPermissionState.canRequest;

  @override
  Future<NotificationPermissionState> request() async => NotificationPermissionState.granted;

  @override
  Future<void> openSystemSettings() async {}
}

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
  late _FakePermission permission;

  setUp(() async {
    resetBeFindablePromptForTest();
    resetNotificationPromptForTest();
    findability = _MockFindability();
    authRepository = _MockAuthRepository();
    push = _MockPush();
    permission = _FakePermission(RiderLocationPermissionState.granted);
    when(() => push.registerForCurrentUser()).thenAnswer((_) async {});
    when(() => findability.restore()).thenAnswer((_) async {});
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
          riderLocationPermissionServiceProvider.overrideWithValue(permission),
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

  group('location permission ask (ADR-112)', () {
    testWidgets('"Not now" still asks for the location permission once, without turning sharing on',
        (tester) async {
      permission = _FakePermission(RiderLocationPermissionState.canRequest);
      await pumpGate(tester, accountType: 'RIDER');
      expect(permission.requests, 0, reason: 'the explainer comes first');

      await tester.tap(find.text('Not now'));
      await tester.pumpAndSettle();

      expect(permission.requests, 1);
      verifyNever(() => findability.enable());
    });

    testWidgets('tapping Enable does not ask a second time', (tester) async {
      permission = _FakePermission(RiderLocationPermissionState.canRequest);
      when(() => findability.enable()).thenAnswer((_) async => RiderLocationPermissionState.canRequest);
      await pumpGate(tester, accountType: 'RIDER');

      await tester.tap(find.text('Enable'));
      await tester.pumpAndSettle();

      verify(() => findability.enable()).called(1);
      expect(permission.requests, 0);
    });

    testWidgets('sharing already on but permission missing (reinstall): asks, then resumes sharing',
        (tester) async {
      permission = _FakePermission(RiderLocationPermissionState.canRequest);
      await pumpGate(tester, accountType: 'RIDER', sharing: true);

      expect(find.text('Turn on Be Findable'), findsNothing);
      expect(permission.requests, 1);
      verify(() => findability.restore()).called(1);
    });

    testWidgets('explainer already shown in an earlier launch: still asks once this launch', (tester) async {
      await prefs.setHasShownBeFindablePrompt();
      permission = _FakePermission(RiderLocationPermissionState.canRequest);
      await pumpGate(tester, accountType: 'RIDER');

      expect(permission.requests, 1);
    });

    testWidgets('denied: no resume, and not asked again in the same launch', (tester) async {
      await prefs.setHasShownBeFindablePrompt();
      permission = _FakePermission(
        RiderLocationPermissionState.canRequest,
        onRequest: RiderLocationPermissionState.canRequest,
      );
      await pumpGate(tester, accountType: 'RIDER');
      expect(permission.requests, 1);
      verifyNever(() => findability.restore());

      // Re-login or navigation rebuilds the gate within the same app process.
      await tester.pumpWidget(const SizedBox());
      await pumpGate(tester, accountType: 'RIDER');
      expect(permission.requests, 1);
    });

    testWidgets('never asks when already granted or blocked', (tester) async {
      await prefs.setHasShownBeFindablePrompt();
      permission = _FakePermission(RiderLocationPermissionState.blocked);
      await pumpGate(tester, accountType: 'RIDER');

      expect(permission.requests, 0);
    });

    testWidgets('never asks for a Service Provider (their Home screen asks instead)', (tester) async {
      permission = _FakePermission(RiderLocationPermissionState.canRequest);
      await pumpGate(tester, accountType: 'SERVICE_PROVIDER');

      expect(permission.requests, 0);
    });
  });

  testWidgets('one prompt at a time: notifications first, then Be Findable, then location (ADR-113)',
      (tester) async {
    permission = _FakePermission(RiderLocationPermissionState.canRequest);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          appPreferencesProvider.overrideWithValue(prefs),
          notificationPermissionServiceProvider.overrideWithValue(_FakeNotificationPermission()),
          pushRegistrationServiceProvider.overrideWithValue(push),
          riderLocationPermissionServiceProvider.overrideWithValue(permission),
          riderFindabilityServiceProvider.overrideWithValue(findability),
          sharingEnabledProvider.overrideWith((ref) async => false),
          authControllerProvider.overrideWith(
            (ref) => AuthController(authRepository, push, findability)..state = AuthState.authenticated(_user('RIDER')),
          ),
        ],
        child: const MaterialApp(
          home: NotificationPermissionGate(
            child: BeFindablePromptGate(child: Scaffold(body: Text('home'))),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Turn on notifications'), findsOneWidget);
    expect(find.text('Turn on Be Findable'), findsNothing);
    expect(permission.requests, 0);

    await tester.tap(find.text('Allow notifications'));
    await tester.pumpAndSettle();

    expect(find.text('Turn on notifications'), findsNothing);
    expect(find.text('Turn on Be Findable'), findsOneWidget);
    expect(permission.requests, 0);

    await tester.tap(find.text('Not now'));
    await tester.pumpAndSettle();

    expect(permission.requests, 1);
  });
}
