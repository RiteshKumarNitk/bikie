// ADR-117 — the provider's five booking tabs and the next correct step on each card.
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/partner_fleet/data/partner_fleet_models.dart';
import 'package:mobile/features/partner_fleet/data/partner_fleet_repository.dart';
import 'package:mobile/features/partner_fleet/domain/partner_fleet_providers.dart';
import 'package:mobile/features/partner_fleet/presentation/partner_bookings_screen.dart';

class _FakeRepo extends PartnerFleetRepository {
  _FakeRepo() : super(Dio());

  final calls = <String>[];

  @override
  Future<void> updateBookingStatus(String bookingId, String status, {bool noShow = false, String? note}) async =>
      calls.add('$bookingId:$status:noShow=$noShow:note=${note ?? ''}');

  @override
  Future<void> markPaid(String bookingId) async => calls.add('$bookingId:paid');
}

final _now = DateTime(2027, 1, 5, 12);

PartnerBooking _b(String id, String status, {DateTime? start, DateTime? end, String? acceptBy}) => PartnerBooking.fromJson({
      'id': id,
      'status': status,
      'startDate': (start ?? DateTime(2027, 1, 6, 10)).toUtc().toIso8601String(),
      'endDate': (end ?? DateTime(2027, 1, 8, 10)).toUtc().toIso8601String(),
      'totalPrice': 2000,
      'pickupCity': 'Jaipur',
      'bike': {'name': 'Wego $id', 'imageUrl': ''},
      'renter': {'name': 'Asha'},
      if (acceptBy != null) 'acceptBy': acceptBy,
    });

Future<_FakeRepo> _pump(WidgetTester tester, List<PartnerBooking> bookings) async {
  final repo = _FakeRepo();
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        partnerBookingsProvider.overrideWith((ref) async => bookings),
        partnerFleetRepositoryProvider.overrideWithValue(repo),
      ],
      child: MaterialApp(home: PartnerBookingsScreen(now: () => _now)),
    ),
  );
  await tester.pumpAndSettle();
  return repo;
}

void main() {
  final bookings = [
    _b('new', 'PENDING', acceptBy: DateTime(2027, 1, 5, 12, 20).toUtc().toIso8601String()),
    _b('up', 'CONFIRMED', start: DateTime(2027, 1, 5, 10)),
    _b('ride', 'ACTIVE', start: DateTime(2027, 1, 3, 10), end: DateTime(2027, 1, 5, 9)),
    _b('done', 'COMPLETED'),
    _b('gone', 'CANCELLED'),
  ];

  testWidgets('five tabs, with counts on the ones that need action', (tester) async {
    await _pump(tester, bookings);
    expect(find.text('New (1)'), findsOneWidget);
    expect(find.text('Upcoming'), findsOneWidget);
    expect(find.text('On ride (1)'), findsOneWidget);
    expect(find.text('Completed'), findsOneWidget);
    expect(find.text('Cancelled'), findsOneWidget);

    // New: accept deadline (under 30 minutes left) and Accept / Decline only.
    expect(find.text('Wego new'), findsOneWidget);
    expect(find.byKey(const Key('partner-booking-accept-by')), findsOneWidget);
    expect(find.byKey(const Key('partner-booking-action-CONFIRMED')), findsOneWidget);
    expect(find.byKey(const Key('partner-booking-action-ACTIVE')), findsNothing);
  });

  testWidgets('decline sends the optional note to the rider', (tester) async {
    final repo = await _pump(tester, bookings);
    await tester.tap(find.byKey(const Key('partner-booking-action-CANCELLED')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('partner-booking-no-show')), findsNothing);
    await tester.enterText(find.byKey(const Key('partner-booking-note')), 'Bike in service');
    await tester.tap(find.byKey(const Key('partner-booking-cancel-confirm')));
    await tester.pumpAndSettle();
    expect(repo.calls, ['new:CANCELLED:noShow=false:note=Bike in service']);
  });

  testWidgets('upcoming after pickup time offers no-show; paid can be recorded', (tester) async {
    final repo = await _pump(tester, bookings);
    await tester.tap(find.byKey(const Key('partner-bookings-tab-upcoming')));
    await tester.pumpAndSettle();
    expect(find.text('Wego up'), findsOneWidget);
    expect(find.byKey(const Key('partner-booking-action-ACTIVE')), findsOneWidget);

    await tester.tap(find.byKey(const Key('partner-booking-mark-paid')));
    await tester.pumpAndSettle();
    expect(repo.calls, ['up:paid']);

    await tester.tap(find.byKey(const Key('partner-booking-action-CANCELLED')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('partner-booking-no-show')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('partner-booking-cancel-confirm')));
    await tester.pumpAndSettle();
    expect(repo.calls.last, 'up:CANCELLED:noShow=true:note=');
  });

  testWidgets('on ride past the return time shows overdue and only Take back bike', (tester) async {
    await _pump(tester, bookings);
    await tester.tap(find.byKey(const Key('partner-bookings-tab-onRide')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('partner-booking-overdue')), findsOneWidget);
    expect(find.byKey(const Key('partner-booking-action-COMPLETED')), findsOneWidget);
    expect(find.byKey(const Key('partner-booking-action-CANCELLED')), findsNothing);
  });
}
