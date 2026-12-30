// ADR-119 (revised by ADR-120) — what the rider sees on a booking: the pickup code, the ride in progress,
// the bill with one extra cost. No photos.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_model.dart';
import 'package:mobile/features/bookings/domain/booking_providers.dart';
import 'package:mobile/features/bookings/presentation/bookings_screen.dart';

BookingModel _booking(String status, [Map<String, dynamic> extra = const {}]) => BookingModel.fromJson({
      'id': 'bk-$status',
      'status': status,
      'startDate': '2027-01-05T04:30:00.000Z',
      'endDate': '2027-01-07T12:30:00.000Z',
      'totalPrice': 3000,
      'pickupCity': 'Jaipur',
      'createdAt': '2027-01-01T04:30:00.000Z',
      'bike': {'slug': 'classic', 'name': 'Classic 350', 'imageUrl': 'https://x/1.jpg', 'brand': 'RE'},
      'hasReview': false,
      'securityDeposit': 2000,
      ...extra,
    });

class _FakeBookings extends MyBookingsNotifier {
  _FakeBookings(this.list);
  final List<BookingModel> list;

  @override
  Future<List<BookingModel>> build() async => list;
}

Future<void> _pump(WidgetTester tester, List<BookingModel> list) async {
  tester.view.physicalSize = const Size(1080, 5000);
  tester.view.devicePixelRatio = 2.5;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [myBookingsProvider.overrideWith(() => _FakeBookings(list))],
      child: const MaterialApp(home: BookingsScreen()),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('older server JSON without the new keys still parses', (tester) async {
    final b = _booking('COMPLETED');
    expect(b.pickupOtp, isNull);
    expect(b.extraCharge, isNull);
    expect(b.finalAmount, isNull);
  });

  testWidgets('confirmed: shows the pickup code; on ride: return time and SOS; completed: the bill', (tester) async {
    await _pump(tester, [
      _booking('CONFIRMED', {'pickupOtp': '0427'}),
      _booking('ACTIVE', {'handedOverAt': '2027-01-05T04:40:00.000Z'}),
      _booking('COMPLETED', {
        'handedOverAt': '2027-01-05T04:40:00.000Z',
        'returnedAt': '2027-01-07T14:00:00.000Z',
        'finalAmount': 3550,
        'depositCollected': 2000,
        'depositReturned': 1450,
        'extraCharge': 550,
        'extraChargeNote': '90 min late, 70 km extra',
      }),
    ]);

    expect(find.byKey(const Key('booking-pickup-otp')), findsOneWidget);
    expect(find.text('0427'), findsOneWidget);

    expect(find.byKey(const Key('booking-on-ride')), findsOneWidget);
    expect(find.byKey(const Key('booking-ride-sos')), findsOneWidget);

    expect(find.byKey(const Key('booking-bill')), findsOneWidget);
    expect(find.text('Extra (90 min late, 70 km extra)'), findsOneWidget);
    expect(find.text('₹550'), findsOneWidget);
    expect(find.text('Final bill'), findsOneWidget);
    expect(find.text('₹3550'), findsWidgets);
    expect(find.text('Deposit returned'), findsOneWidget);
    // No photos anywhere; review only after completion.
    expect(find.textContaining('photo'), findsNothing);
    expect(find.text('Leave a review'), findsOneWidget);
  });

  testWidgets('no code shown once the bike is handed over, even if the server sent one', (tester) async {
    await _pump(tester, [_booking('ACTIVE', {'pickupOtp': '0427'})]);
    expect(find.byKey(const Key('booking-pickup-otp')), findsNothing);
  });

  testWidgets('a bike with no photo shows an icon instead', (tester) async {
    await _pump(tester, [
      BookingModel.fromJson({
        ..._booking('CONFIRMED').toJson(),
        'bike': {'slug': 'activa', 'name': 'Activa 6G', 'imageUrl': '', 'brand': 'Honda'},
      }),
    ]);
    expect(find.byIcon(Icons.two_wheeler), findsOneWidget);
  });
}
