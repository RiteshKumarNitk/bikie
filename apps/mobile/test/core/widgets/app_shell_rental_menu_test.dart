import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/providers.dart';
import 'package:mobile/core/push/notification_permission.dart';
import 'package:mobile/core/push/push_registration_service.dart';
import 'package:mobile/core/storage/app_preferences.dart';
import 'package:mobile/core/widgets/app_shell.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/user_model.dart';
import 'package:mobile/features/auth/domain/auth_controller.dart';
import 'package:mobile/features/auth/domain/auth_state.dart';
import 'package:mobile/features/nearby_riders/domain/rider_findability_service.dart';
import 'package:mobile/features/partner_dashboard/domain/partner_dashboard_providers.dart';
import 'package:mobile/features/partner_fleet/data/partner_fleet_models.dart';
import 'package:mobile/features/partner_fleet/domain/partner_fleet_providers.dart';
import 'package:mobile/features/partner_membership/domain/partner_membership_providers.dart';
import 'package:mocktail/mocktail.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _MockPush extends Mock implements PushRegistrationService {}

class _MockFindability extends Mock implements RiderFindabilityService {}

class _MockAuthRepository extends Mock implements AuthRepository {}

class _FakeNotificationPermissionService implements NotificationPermissionService {
  @override
  Future<NotificationPermissionState> check() async => NotificationPermissionState.granted;
  @override
  Future<NotificationPermissionState> request() async => NotificationPermissionState.granted;
  @override
  Future<void> openSystemSettings() async {}
}

final _provider = UserModel.fromJson({
  'id': 'sp1',
  'name': 'Test Shop',
  'email': 'shop@bikie.app',
  'role': 'PARTNER',
  'accountType': 'SERVICE_PROVIDER',
});

PartnerBooking _booking(String id, String status) => PartnerBooking.fromJson({
      'id': id,
      'status': status,
      'startDate': '2027-01-05T10:00:00.000Z',
      'endDate': '2027-01-07T10:00:00.000Z',
      'totalPrice': 1200,
      'bike': {'name': 'Activa 6G'},
      'renter': {'name': 'Asha'},
    });

/// ADR-123 — the rental Service Provider bottom menu.
void main() {
  group('tab sets', () {
    test('picks the rental set only for a Service Provider with FLEET', () {
      expect(shellTabSetFor(isPartner: false, hasFleet: true), ShellTabSet.rider);
      expect(shellTabSetFor(isPartner: true, hasFleet: false), ShellTabSet.partner);
      expect(shellTabSetFor(isPartner: true, hasFleet: true), ShellTabSet.rentalPartner);
    });

    test('rental set has Bookings in place of Messages; other sets unchanged', () {
      expect(AppShell.rentalPartnerTabs, ['/', '/partner/requests', '/partner/active', '/partner/bookings', '/profile']);
      expect(AppShell.tabsFor(ShellTabSet.partner), AppShell.partnerTabs);
      expect(AppShell.partnerTabs, contains('/messages'));
      expect(AppShell.partnerTabs, isNot(contains('/partner/bookings')));
      expect(indexForTab(AppShell.rentalPartnerTabs, '/partner/bookings'), 3);
      expect(indexForTab(AppShell.rentalPartnerTabs, '/messages'), 0);
    });
  });

  group('menu', () {
    late _MockPush push;
    late _MockFindability findability;
    late AppPreferences prefs;

    setUp(() async {
      push = _MockPush();
      when(() => push.registerForCurrentUser()).thenAnswer((_) async {});
      findability = _MockFindability();
      when(() => findability.restore()).thenAnswer((_) async {});
      SharedPreferences.setMockInitialValues({});
      prefs = AppPreferences(await SharedPreferences.getInstance());
    });

    Future<void> pumpShell(
      WidgetTester tester, {
      required List<String> features,
      List<PartnerBooking> bookings = const [],
    }) async {
      final router = GoRouter(
        initialLocation: '/',
        routes: [
          ShellRoute(
            builder: (context, state, child) => AppShell(child: child),
            routes: [
              GoRoute(path: '/', builder: (_, __) => const Text('home-screen')),
              GoRoute(path: '/partner/bookings', builder: (_, __) => const Text('bookings-screen')),
            ],
          ),
        ],
      );
      await tester.pumpWidget(ProviderScope(
        overrides: [
          appPreferencesProvider.overrideWithValue(prefs),
          notificationPermissionServiceProvider.overrideWithValue(_FakeNotificationPermissionService()),
          pushRegistrationServiceProvider.overrideWithValue(push),
          riderFindabilityServiceProvider.overrideWithValue(findability),
          activePartnerMembershipProvider.overrideWith((ref) async => null),
          partnerAvailabilityProvider.overrideWith((ref) async => false),
          partnerFeaturesProvider.overrideWith((ref) async => PartnerFeatures(features)),
          partnerBookingsProvider.overrideWith((ref) async => bookings),
          authControllerProvider.overrideWith(
            (ref) => AuthController(_MockAuthRepository(), push, findability)..state = AuthState.authenticated(_provider),
          ),
        ],
        child: MaterialApp.router(routerConfig: router),
      ));
      await tester.pumpAndSettle();
    }

    String navLabels(WidgetTester tester) => tester
        .widgetList<NavigationDestination>(find.byType(NavigationDestination))
        .map((d) => d.label)
        .join(',');

    testWidgets('a rental provider gets SOS / Active / Bookings, no Messages', (tester) async {
      await pumpShell(tester, features: const ['SOS', 'FLEET']);
      expect(navLabels(tester), 'Home,SOS,Active,Bookings,Profile');
    });

    testWidgets('any other provider keeps the old menu', (tester) async {
      await pumpShell(tester, features: const ['SOS']);
      expect(navLabels(tester), 'Home,Requests,Active,Messages,Profile');
    });

    testWidgets('Bookings shows a badge with the number of requests waiting', (tester) async {
      await pumpShell(tester, features: const ['SOS', 'FLEET'], bookings: [
        _booking('b1', 'PENDING'),
        _booking('b2', 'PENDING'),
        _booking('b3', 'CONFIRMED'),
      ]);
      final tab = find.byKey(const Key('nav-partner-bookings'));
      expect(find.descendant(of: tab, matching: find.text('2')), findsOneWidget);
    });

    testWidgets('no badge when nothing is waiting, and the tab opens Bookings', (tester) async {
      await pumpShell(tester, features: const ['SOS', 'FLEET'], bookings: [_booking('b3', 'CONFIRMED')]);
      final tab = find.byKey(const Key('nav-partner-bookings'));
      final badges = tester.widgetList<Badge>(find.descendant(of: tab, matching: find.byType(Badge)));
      expect(badges.every((b) => !b.isLabelVisible), isTrue);

      await tester.tap(tab);
      await tester.pumpAndSettle();
      expect(find.text('bookings-screen'), findsOneWidget);
    });
  });
}
