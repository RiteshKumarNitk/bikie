import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/dio_client.dart';
import 'package:mobile/features/offers/presentation/membership_offers_section.dart';
import 'package:mocktail/mocktail.dart';

class _MockDio extends Mock implements Dio {}

Response<T> _res<T>(String path, int status, T data) =>
    Response<T>(requestOptions: RequestOptions(path: path), statusCode: status, data: data);

void main() {
  late _MockDio dio;
  late int claimedCallbacks;

  setUp(() {
    dio = _MockDio();
    claimedCallbacks = 0;
  });

  Future<void> pump(WidgetTester tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [dioProvider.overrideWithValue(dio)],
        child: MaterialApp(
          home: Scaffold(
            body: ListView(children: [MembershipOffersSection(onClaimed: () => claimedCallbacks++)]),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('shows the available free offer and claims it by id only', (tester) async {
    when(() => dio.get('/api/offers/available')).thenAnswer(
      (_) async => _res('/api/offers/available', 200, {
        'offer': {
          'id': 'offer-1',
          'kind': 'LAUNCH_OFFER',
          'name': 'Launch offer',
          'durationLabel': '3 months',
          'description': null,
          'spotsLeft': 42,
          'endsAt': null,
        },
      }),
    );
    when(() => dio.post('/api/offers/claim', data: any(named: 'data'))).thenAnswer(
      (_) async => _res('/api/offers/claim', 201, {
        'ok': true,
        'membershipId': 'm-1',
        'endDate': '2027-03-14T10:00:00.000Z',
        'offerName': 'Launch offer',
        'durationLabel': '3 months',
      }),
    );

    await pump(tester);

    expect(find.text('Launch offer'), findsOneWidget);
    expect(find.textContaining('No card or UPI needed'), findsOneWidget);
    expect(find.text('42 spots left'), findsOneWidget);

    await tester.tap(find.text('Claim 3 months free'));
    await tester.pumpAndSettle();

    verify(() => dio.post('/api/offers/claim', data: {'offerId': 'offer-1'})).called(1);
    expect(claimedCallbacks, 1);
    expect(find.textContaining('Free membership active until'), findsOneWidget);
  });

  testWidgets('redeems a typed code and shows the server message on failure', (tester) async {
    when(() => dio.get('/api/offers/available')).thenAnswer((_) async => _res('/api/offers/available', 200, {'offer': null}));
    when(() => dio.post('/api/offers/redeem', data: any(named: 'data'))).thenThrow(
      DioException(
        requestOptions: RequestOptions(path: '/api/offers/redeem'),
        response: _res('/api/offers/redeem', 409, {
          'error': 'ALREADY_CLAIMED',
          'message': 'You have already claimed this offer.',
        }),
      ),
    );

    await pump(tester);
    expect(find.text('Start free trial'), findsNothing);

    await tester.tap(find.text('Have a code?'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'jaipur3');
    await tester.tap(find.text('Apply'));
    await tester.pumpAndSettle();

    verify(() => dio.post('/api/offers/redeem', data: {'code': 'jaipur3'})).called(1);
    expect(find.text('You have already claimed this offer.'), findsOneWidget);
    expect(claimedCallbacks, 0);
  });
}
