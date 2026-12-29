// ADR-117 — the booking sheet: server price, licence tick, and a clash with an existing booking
// keeps "Confirm" disabled with the reason on screen.
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bikes/data/bike_models.dart';
import 'package:mobile/features/bookings/data/booking_quote.dart';
import 'package:mobile/features/bookings/data/booking_repository.dart';
import 'package:mobile/features/bookings/domain/booking_providers.dart';
import 'package:mobile/features/bookings/presentation/create_booking_sheet.dart';

class _FakeBookingRepository extends BookingRepository {
  _FakeBookingRepository(this.result) : super(Dio());

  final BookingQuote result;
  final quoteCalls = <(DateTime, DateTime)>[];

  @override
  Future<BookingQuote> quote({required String bikeId, required DateTime startDate, required DateTime endDate}) async {
    quoteCalls.add((startDate, endDate));
    return result;
  }
}

BookingQuote _quote({bool available = true, String? reason}) => BookingQuote.fromJson({
      'available': available,
      'unavailableReason': reason,
      'rentalDays': 3,
      'dailyRate': 1000,
      'rentalTotal': 3000,
      'securityDeposit': 2000,
      'deliveryCharge': 150,
      'payableAtPickup': 5000,
      'minRentalDays': 1,
      'maxRentalDays': null,
      'instantBooking': false,
      'cancellationRule': 'Pay at the shop at pickup.',
    });

final _bike = BikeDetail.fromJson({
  'id': 'b1',
  'slug': 'wego',
  'name': 'Wego',
  'brand': 'TVS',
  'category': {'name': 'Scooter', 'slug': 'scooter'},
  'pricePerDay': 1000,
  'city': 'Jaipur',
  'imageUrl': 'https://x/1.jpg',
  'ratingAvg': 0,
  'ratingCount': 0,
  'instantBooking': false,
  'gallery': <String>[],
  'securityDeposit': 2000,
  'hasAbs': false,
  'helmetIncluded': true,
  'deliveryAvailable': true,
});

Future<_FakeBookingRepository> _pump(WidgetTester tester, {required BookingQuote quote, List<BusyRange> busy = const []}) async {
  final repo = _FakeBookingRepository(quote);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        bookingRepositoryProvider.overrideWithValue(repo),
        bikeAvailabilityProvider('wego').overrideWith((ref) async => busy),
      ],
      child: MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: CreateBookingSheet(
              bike: _bike,
              initialPickup: DateTime(2027, 1, 5, 10),
              initialReturn: DateTime(2027, 1, 7, 18),
              now: () => DateTime(2027, 1, 4, 12),
            ),
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return repo;
}

bool _confirmEnabled(WidgetTester tester) =>
    tester.widget<ElevatedButton>(find.byKey(const Key('booking-confirm'))).onPressed != null;

void main() {
  testWidgets('shows the server price and needs the licence tick before Confirm', (tester) async {
    final repo = await _pump(tester, quote: _quote());
    expect(repo.quoteCalls.single, (DateTime(2027, 1, 5, 10), DateTime(2027, 1, 7, 18)));
    expect(find.byKey(const Key('booking-price')), findsOneWidget);
    expect(find.text('Pay at the shop at pickup'), findsOneWidget);
    expect(find.text('₹5000'), findsOneWidget);
    expect(find.textContaining('Delivery available for ₹150'), findsOneWidget);
    expect(_confirmEnabled(tester), isFalse);

    await tester.ensureVisible(find.byKey(const Key('booking-licence')));
    await tester.tap(find.byKey(const Key('booking-licence')));
    await tester.pump();
    expect(_confirmEnabled(tester), isTrue);
    expect(find.text('Request booking'), findsOneWidget);
  });

  testWidgets('a clash with an existing booking shows when it is taken and keeps Confirm off', (tester) async {
    await _pump(
      tester,
      quote: _quote(),
      busy: [BusyRange(DateTime(2027, 1, 6, 9), DateTime(2027, 1, 8, 9))],
    );
    expect(find.byKey(const Key('booking-problem')), findsOneWidget);
    expect(find.textContaining('Already booked from 6 Jan'), findsOneWidget);
    expect(find.byKey(const Key('booking-price')), findsNothing);

    await tester.ensureVisible(find.byKey(const Key('booking-licence')));
    await tester.tap(find.byKey(const Key('booking-licence')));
    await tester.pump();
    expect(_confirmEnabled(tester), isFalse);
  });

  testWidgets("the server's own refusal is shown in plain words", (tester) async {
    await _pump(tester, quote: _quote(available: false, reason: 'BIKE_UNAVAILABLE'));
    expect(find.textContaining('already booked for part of that time'), findsOneWidget);
    await tester.ensureVisible(find.byKey(const Key('booking-licence')));
    await tester.tap(find.byKey(const Key('booking-licence')));
    await tester.pump();
    expect(_confirmEnabled(tester), isFalse);
  });
}
