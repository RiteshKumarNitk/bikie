import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/push/notification_deep_link.dart';
import 'package:mobile/core/push/push_bootstrap.dart';
import 'package:mobile/core/push/push_registration_service.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/domain/auth_controller.dart';
import 'package:mobile/features/nearby_riders/domain/rider_findability_service.dart';
import 'package:mocktail/mocktail.dart';

class _MockDio extends Mock implements Dio {}

class _MockAuthRepository extends Mock implements AuthRepository {}

class _MockPush extends Mock implements PushRegistrationService {}

class _MockFindability extends Mock implements RiderFindabilityService {}

void main() {
  setUpAll(() {
    registerFallbackValue(RequestOptions(path: '/api/sos/sessions/s1'));
  });

  late _MockDio dio;
  late NotificationDeepLinkResolver resolver;

  setUp(() {
    dio = _MockDio();
    resolver = NotificationDeepLinkResolver(dio);
  });

  group('NotificationDeepLinkResolver.resolve', () {
    test('an SOS alert notification resolves straight to the SOS detail screen', () async {
      final path = await resolver.resolve(entity: 'sos_alert', entityId: 'alert-1');
      expect(path, '/sos/alert-1');
    });

    test('an SOS session notification resolves via the session\'s alert id', () async {
      when(() => dio.get('/api/sos/sessions/session-1')).thenAnswer(
        (_) async => Response(
          requestOptions: RequestOptions(path: '/api/sos/sessions/session-1'),
          statusCode: 200,
          data: {
            'session': {'alertId': 'alert-9'},
          },
        ),
      );

      final path = await resolver.resolve(entity: 'sos_session', entityId: 'session-1');
      expect(path, '/sos/alert-9');
    });

    test('an SOS session notification falls back to the SOS list if the lookup fails', () async {
      when(() => dio.get(any())).thenThrow(DioException(requestOptions: RequestOptions(path: '/x')));

      final path = await resolver.resolve(entity: 'sos_session', entityId: 'session-1');
      expect(path, '/sos');
    });

    test('a trip notification resolves to the trip detail screen', () async {
      final path = await resolver.resolve(entity: 'Trip', entityId: 'trip-1');
      expect(path, '/trips/trip-1');
    });

    test('a conversation notification resolves to the message thread', () async {
      final path = await resolver.resolve(entity: 'conversation', entityId: 'convo-1');
      expect(path, '/messages/convo-1');
    });

    test('ADR-117: rental notifications open the rider bookings, provider bookings or fleet', () async {
      expect(await resolver.resolve(entity: 'booking', entityId: 'bk-1'), '/bookings');
      expect(await resolver.resolve(entity: 'partner_booking', entityId: 'bk-1'), '/partner/bookings');
      expect(await resolver.resolve(entity: 'partner_bike', entityId: 'bike-1'), '/partner/fleet');
    });

    test('an unrecognized or missing entity falls back to the notifications feed', () async {
      expect(await resolver.resolve(entity: null, entityId: null), '/notifications');
      expect(await resolver.resolve(entity: 'something_else', entityId: 'x'), '/notifications');
    });
  });

  group('pushTapListenerProvider (ADR-114)', () {
    late ProviderContainer container;

    setUp(() {
      final authRepository = _MockAuthRepository();
      when(() => authRepository.getSession()).thenAnswer((_) async => null);
      container = ProviderContainer(overrides: [
        notificationDeepLinkResolverProvider.overrideWithValue(resolver),
        authControllerProvider.overrideWith((ref) => AuthController(authRepository, _MockPush(), _MockFindability())),
      ]);
    });

    tearDown(() {
      container.dispose();
      setLaunchNotificationTapForTest(null);
    });

    test('a tap that launched a closed app still lands on the SOS alert', () async {
      setLaunchNotificationTapForTest({'type': 'SOS_ALERT', 'entity': 'sos_alert', 'entityId': 'alert-7'});

      container.read(pushTapListenerProvider);
      await pumpEventQueue();

      expect(container.read(pendingDeepLinkRouteProvider), '/sos/alert-7');
      expect(takeLaunchNotificationTap(), isNull, reason: 'handled once, then forgotten');
    });

    test('no launch tap: nothing is routed until a tap arrives on the stream', () async {
      container.read(pushTapListenerProvider);
      await pumpEventQueue();
      expect(container.read(pendingDeepLinkRouteProvider), isNull);

      notificationTapController.add({'entity': 'sos_alert', 'entityId': 'alert-8'});
      await pumpEventQueue();
      expect(container.read(pendingDeepLinkRouteProvider), '/sos/alert-8');
    });
  });
}
