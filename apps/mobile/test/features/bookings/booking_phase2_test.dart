// ADR-117 — booking calendar rules, the quote and the extra booking fields.
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_model.dart';
import 'package:mobile/features/bookings/data/booking_quote.dart';
import 'package:mobile/features/bookings/domain/booking_calculator.dart';

void main() {
  // Rider booked 5 Jan 10:00 → 7 Jan 18:00; owner blocked all of 10 Jan.
  final busy = [
    BusyRange(DateTime(2027, 1, 5, 10), DateTime(2027, 1, 7, 18)),
    BusyRange(DateTime(2027, 1, 10), DateTime(2027, 1, 11)),
  ];

  group('booking calendar', () {
    test('a day is greyed out only when it is taken from midnight to midnight', () {
      expect(isDayFullyBusy(DateTime(2027, 1, 5), busy), isFalse); // from 10:00 only
      expect(isDayFullyBusy(DateTime(2027, 1, 6), busy), isTrue);
      expect(isDayFullyBusy(DateTime(2027, 1, 7), busy), isFalse); // free after 18:00
      expect(isDayFullyBusy(DateTime(2027, 1, 10), busy), isTrue);
      expect(fullyBusyDays(busy, DateTime(2027, 1, 1), days: 15), {DateTime(2027, 1, 6), DateTime(2027, 1, 10)});
    });

    test('a return day cannot jump over a fully-taken day', () {
      final blocked = {DateTime(2027, 1, 6), DateTime(2027, 1, 10)};
      expect(isSelectableBookingDay(DateTime(2027, 1, 6), null, blocked), isFalse);
      expect(isSelectableBookingDay(DateTime(2027, 1, 8), DateTime(2027, 1, 7), blocked), isTrue);
      expect(isSelectableBookingDay(DateTime(2027, 1, 9), DateTime(2027, 1, 7), blocked), isTrue);
      expect(isSelectableBookingDay(DateTime(2027, 1, 12), DateTime(2027, 1, 7), blocked), isFalse);
      // Days before the picked pickup day are a new selection, not a span.
      expect(isSelectableBookingDay(DateTime(2027, 1, 3), DateTime(2027, 1, 7), blocked), isTrue);
    });

    test('exact times are checked against the busy ranges (5-7 Jan booked)', () {
      expect(firstClash(DateTime(2027, 1, 7, 9), DateTime(2027, 1, 8, 9), busy), same(busy.first));
      expect(firstClash(DateTime(2027, 1, 7, 18), DateTime(2027, 1, 8, 9), busy), isNull); // touching is fine
      expect(firstClash(DateTime(2027, 1, 3, 9), DateTime(2027, 1, 5, 10), busy), isNull);
      expect(firstClash(DateTime(2027, 1, 3, 9), DateTime(2027, 1, 5, 11), busy), same(busy.first));
    });
  });

  group('BookingQuote', () {
    test('reads the server price and explains why dates do not work', () {
      final q = BookingQuote.fromJson({
        'available': false,
        'unavailableReason': 'RENTAL_DAYS_OUT_OF_RANGE',
        'rentalDays': 1,
        'dailyRate': 650,
        'rentalTotal': 650,
        'securityDeposit': '2000.00',
        'deliveryCharge': null,
        'payableAtPickup': 2650,
        'minRentalDays': 2,
        'maxRentalDays': 7,
        'instantBooking': false,
        'cancellationRule': 'Pay at the shop.',
      });
      expect(q.securityDeposit, 2000);
      expect(q.payableAtPickup, 2650);
      expect(q.unavailableMessage, 'This bike can be booked for 2 to 7 days.');
      expect(
        BookingQuote.fromJson({'available': false, 'unavailableReason': 'BIKE_UNAVAILABLE'}).unavailableMessage,
        contains('already booked'),
      );
    });
  });

  group('BookingModel', () {
    final base = {
      'id': 'bk1',
      'status': 'CONFIRMED',
      'startDate': '2027-01-05T04:30:00.000Z',
      'endDate': '2027-01-07T12:30:00.000Z',
      'totalPrice': 3000,
      'pickupCity': 'Jaipur',
      'createdAt': '2027-01-04T06:30:00.000Z',
      'bike': {'slug': 'wego', 'name': 'Wego', 'imageUrl': 'https://x/1.jpg', 'brand': 'TVS'},
      'hasReview': false,
    };

    test('older servers without the new fields still parse', () {
      final b = BookingModel.fromJson(base);
      expect(b.shop, isNull);
      expect(b.paymentStatus, 'UNPAID');
      expect(b.acceptBy, isNull);
    });

    test('reads the shop, deposit and cancel details', () {
      final b = BookingModel.fromJson({
        ...base,
        'securityDeposit': 2000,
        'rentalDays': 3,
        'cancelReason': null,
        'paymentStatus': 'PAID',
        'shop': {'name': 'Pink City Rentals', 'address': 'MI Road', 'city': 'Jaipur', 'phone': '+919000000002', 'latitude': 26.9, 'longitude': 75.8},
      });
      expect(b.shop?.name, 'Pink City Rentals');
      expect(b.shop?.phone, '+919000000002');
      expect(b.securityDeposit, 2000);
      expect(b.paymentStatus, 'PAID');
    });
  });
}
