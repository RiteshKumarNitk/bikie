// ADR-119 (revised by ADR-120) — the handover and return forms (no photos, one extra cost), the earnings
// screen, and the card opening the forms.
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exception.dart';
import 'package:mobile/features/partner_fleet/data/partner_fleet_models.dart';
import 'package:mobile/features/partner_fleet/data/partner_fleet_repository.dart';
import 'package:mobile/features/partner_fleet/domain/partner_fleet_providers.dart';
import 'package:mobile/features/partner_fleet/presentation/booking_handover_screen.dart';
import 'package:mobile/features/partner_fleet/presentation/booking_return_screen.dart';
import 'package:mobile/features/partner_fleet/presentation/partner_bookings_screen.dart';
import 'package:mobile/features/partner_fleet/presentation/partner_earnings_screen.dart';

class _FakeRepo extends PartnerFleetRepository {
  _FakeRepo() : super(Dio());

  final calls = <String>[];
  Map<String, Object?>? handoverArgs;
  Map<String, Object?>? returnArgs;
  ApiException? handoverError;

  @override
  Future<void> updateBookingStatus(String bookingId, String status, {bool noShow = false, String? note}) async =>
      calls.add('$bookingId:$status');

  @override
  Future<void> handOver(
    String bookingId, {
    required String otp,
    required String licenceNumber,
    required int odometerKm,
    required String fuelLevel,
    double? depositCollected,
    String? note,
  }) async {
    if (handoverError != null) throw handoverError!;
    handoverArgs = {
      'id': bookingId,
      'otp': otp,
      'licence': licenceNumber,
      'odometer': odometerKm,
      'fuel': fuelLevel,
      'deposit': depositCollected,
    };
  }

  @override
  Future<ReturnResult> returnBike(
    String bookingId, {
    required int odometerKm,
    required String fuelLevel,
    double? extraCharge,
    String? extraChargeNote,
    double? depositReturned,
    String? note,
  }) async {
    returnArgs = {
      'odometer': odometerKm,
      'fuel': fuelLevel,
      'extra': extraCharge,
      'extraNote': extraChargeNote,
      'deposit': depositReturned,
    };
    return ReturnResult(finalAmount: 3000 + (extraCharge ?? 0), depositReturned: depositReturned ?? 2000, extraCharge: extraCharge);
  }
}

PartnerBooking _booking(String status) => PartnerBooking.fromJson({
      'id': 'bk1',
      'status': status,
      'startDate': DateTime.utc(2027, 1, 5, 4, 30).toIso8601String(),
      'endDate': DateTime.utc(2027, 1, 7, 12, 30).toIso8601String(),
      'totalPrice': 3000,
      'securityDeposit': 2000,
      'pickupCity': 'Jaipur',
      'bike': {'name': 'Classic 350', 'imageUrl': ''},
      'renter': {'name': 'Asha'},
      'rentalDays': 3,
      'rules': {'kmLimitPerDay': 150, 'extraKmRate': 5, 'lateChargePerHour': 100, 'helmetCount': 1},
      if (status == 'ACTIVE') ...{
        'depositCollected': 2000,
        'handedOverAt': DateTime.utc(2027, 1, 5, 4, 40).toIso8601String(),
        'licenceNumber': 'RJ14 2019 0012345',
        'inspections': [
          {'kind': 'HANDOVER', 'odometerKm': 12000, 'fuelLevel': 'FULL', 'createdAt': '2027-01-05T04:40:00.000Z'},
        ],
      },
    });

Future<_FakeRepo> _pumpScreen(WidgetTester tester, Widget screen, {_FakeRepo? repo}) async {
  final r = repo ?? _FakeRepo();
  tester.view.physicalSize = const Size(1080, 4000);
  tester.view.devicePixelRatio = 2.5;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [partnerFleetRepositoryProvider.overrideWithValue(r)],
      child: MaterialApp(home: screen),
    ),
  );
  await tester.pumpAndSettle();
  return r;
}

bool _enabled(WidgetTester tester, String key) => tester.widget<FilledButton>(find.byKey(Key(key))).onPressed != null;

void main() {
  testWidgets('handover: button waits for code, licence, odometer and fuel (no photos); sends them', (tester) async {
    final repo = await _pumpScreen(tester, BookingHandoverScreen(booking: _booking('CONFIRMED')));
    expect(find.textContaining('Photo'), findsNothing);
    expect(_enabled(tester, 'handover-submit'), isFalse);
    await tester.enterText(find.byKey(const Key('handover-otp')), '0427');
    await tester.enterText(find.byKey(const Key('handover-licence')), 'RJ14 2019 0012345');
    await tester.enterText(find.byKey(const Key('handover-odometer')), '12000');
    expect(_enabled(tester, 'handover-submit'), isFalse); // no fuel yet
    await tester.tap(find.byKey(const Key('fuel-FULL')));
    await tester.pump();
    expect(_enabled(tester, 'handover-submit'), isTrue);

    await tester.tap(find.byKey(const Key('handover-submit')));
    await tester.pumpAndSettle();
    expect(repo.handoverArgs, {
      'id': 'bk1',
      'otp': '0427',
      'licence': 'RJ14 2019 0012345',
      'odometer': 12000,
      'fuel': 'FULL',
      'deposit': 2000.0, // prefilled with the agreed deposit
    });
  });

  testWidgets('handover: a wrong code is shown on the code field, and the form stays open', (tester) async {
    final repo = _FakeRepo()
      ..handoverError = ApiException(
        statusCode: 422,
        message: 'That code is wrong. Ask the rider to open the booking in their app. 4 tries left.',
        errorCode: 'WRONG_OTP',
      );
    await _pumpScreen(tester, BookingHandoverScreen(booking: _booking('CONFIRMED')), repo: repo);
    await tester.enterText(find.byKey(const Key('handover-otp')), '1111');
    await tester.enterText(find.byKey(const Key('handover-licence')), 'RJ14 2019 0012345');
    await tester.enterText(find.byKey(const Key('handover-odometer')), '12000');
    await tester.tap(find.byKey(const Key('fuel-HALF')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('handover-submit')));
    await tester.pumpAndSettle();
    expect(find.textContaining('4 tries left'), findsOneWidget);
    expect(find.byType(BookingHandoverScreen), findsOneWidget);
  });

  testWidgets('return: shows how late and how far, one extra cost with a note, deposit follows it', (tester) async {
    // Due back 7 Jan 12:30 UTC; it is 2 h 15 min later.
    final repo = await _pumpScreen(
      tester,
      BookingReturnScreen(booking: _booking('ACTIVE'), now: () => DateTime.utc(2027, 1, 7, 14, 45)),
    );
    expect(find.textContaining('Photo'), findsNothing);
    expect(find.text('Late by 2 h 15 min'), findsOneWidget);
    expect(find.text('Odometer at handover: 12000 km'), findsOneWidget);
    expect(find.textContaining('₹100/hour late'), findsOneWidget);
    expect(find.textContaining('150 km/day'), findsOneWidget);
    expect(tester.widget<TextField>(find.byKey(const Key('return-deposit'))).controller!.text, '2000');

    // Odometer below handover is refused on the spot.
    await tester.enterText(find.byKey(const Key('return-odometer')), '11999');
    await tester.pump();
    expect(find.text('Lower than at handover (12000 km)'), findsOneWidget);

    await tester.enterText(find.byKey(const Key('return-odometer')), '12520');
    await tester.pump();
    expect(find.text('520 km driven of 450 km allowed'), findsOneWidget);
    await tester.tap(find.byKey(const Key('fuel-HALF')));
    await tester.pump();
    expect(_enabled(tester, 'return-submit'), isTrue); // no extra cost is fine

    await tester.enterText(find.byKey(const Key('return-extra')), '650');
    await tester.pump();
    expect(_enabled(tester, 'return-submit'), isFalse); // extra cost without a note
    expect(tester.widget<TextField>(find.byKey(const Key('return-deposit'))).controller!.text, '1350');
    await tester.enterText(find.byKey(const Key('return-extra-note')), '2 h late + 70 km extra');
    await tester.pump();
    expect(find.text('Final bill ₹3650'), findsOneWidget);
    expect(_enabled(tester, 'return-submit'), isTrue);

    await tester.tap(find.byKey(const Key('return-submit')));
    await tester.pumpAndSettle();
    expect(repo.returnArgs, {
      'odometer': 12520,
      'fuel': 'HALF',
      'extra': 650.0,
      'extraNote': '2 h late + 70 km extra',
      'deposit': 1350.0,
    });
  });

  testWidgets('return: on time, and a deposit the shop typed stays as typed', (tester) async {
    final repo = await _pumpScreen(
      tester,
      BookingReturnScreen(booking: _booking('ACTIVE'), now: () => DateTime.utc(2027, 1, 7, 12)),
    );
    expect(find.text('On time'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('return-odometer')), '12300');
    await tester.tap(find.byKey(const Key('fuel-FULL')));
    await tester.enterText(find.byKey(const Key('return-deposit')), '1500');
    await tester.enterText(find.byKey(const Key('return-extra')), '300');
    await tester.pump();
    await tester.enterText(find.byKey(const Key('return-extra-note')), 'Scratch on tank');
    await tester.pump();
    expect(tester.widget<TextField>(find.byKey(const Key('return-deposit'))).controller!.text, '1500');
    await tester.enterText(find.byKey(const Key('return-deposit')), '2500');
    await tester.pump();
    expect(find.text("Can't be more than ₹2000"), findsOneWidget);
    expect(_enabled(tester, 'return-submit'), isFalse);
    expect(repo.returnArgs, isNull);
  });

  testWidgets('the card opens the handover form instead of changing the status directly', (tester) async {
    final repo = _FakeRepo();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          partnerBookingsProvider.overrideWith((ref) async => [_booking('CONFIRMED')]),
          partnerFleetRepositoryProvider.overrideWithValue(repo),
        ],
        child: MaterialApp(home: PartnerBookingsScreen(now: () => DateTime(2027, 1, 4, 12))),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('partner-bookings-tab-upcoming')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('partner-booking-action-ACTIVE')));
    await tester.pumpAndSettle();
    expect(find.byType(BookingHandoverScreen), findsOneWidget);
    expect(repo.calls, isEmpty);
  });

  testWidgets('earnings: month total, unpaid and per bike', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          partnerEarningsProvider('2027-01').overrideWith(
            (ref) async => const PartnerEarnings(
              month: '2027-01',
              completedCount: 3,
              rentalTotal: 6000,
              chargesTotal: 550,
              total: 6550,
              unpaidTotal: 1000,
              byBike: [
                (bikeId: 'b1', bikeName: 'Classic 350', count: 2, total: 5550),
                (bikeId: 'b2', bikeName: 'Activa', count: 1, total: 1000),
              ],
            ),
          ),
        ],
        child: MaterialApp(home: PartnerEarningsScreen(now: () => DateTime(2027, 1, 20))),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('January 2027'), findsOneWidget);
    expect(find.text('₹6,550'), findsOneWidget);
    expect(find.text('3 completed rides'), findsOneWidget);
    expect(find.byKey(const Key('earnings-unpaid')), findsOneWidget);
    expect(find.text('Classic 350'), findsOneWidget);
    // This month: no going forward.
    expect(tester.widget<IconButton>(find.byKey(const Key('earnings-next'))).onPressed, isNull);
  });
}
