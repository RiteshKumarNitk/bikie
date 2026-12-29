/// ADR-117 — the server's own price for a pickup → return window (`POST /api/bookings/quote`),
/// and when a bike is already taken (`GET /api/bikes/:slug/availability`). Hand-written
/// `fromJson`: small flat shapes, no codegen needed.
library;

double _toDouble(Object? v) => v is num ? v.toDouble() : double.tryParse('$v') ?? 0;
double? _toDoubleOrNull(Object? v) => v == null ? null : _toDouble(v);

class BookingQuote {
  const BookingQuote({
    required this.available,
    required this.unavailableReason,
    required this.rentalDays,
    required this.dailyRate,
    required this.rentalTotal,
    required this.securityDeposit,
    required this.deliveryCharge,
    required this.payableAtPickup,
    required this.minRentalDays,
    required this.maxRentalDays,
    required this.instantBooking,
    required this.cancellationRule,
  });

  final bool available;
  final String? unavailableReason;
  final int rentalDays;
  final double dailyRate;
  final double rentalTotal;
  final double securityDeposit;
  final double? deliveryCharge;
  final double payableAtPickup;
  final int minRentalDays;
  final int? maxRentalDays;
  final bool instantBooking;
  final String cancellationRule;

  factory BookingQuote.fromJson(Map<String, dynamic> json) => BookingQuote(
        available: json['available'] as bool? ?? false,
        unavailableReason: json['unavailableReason'] as String?,
        rentalDays: (json['rentalDays'] as num?)?.toInt() ?? 0,
        dailyRate: _toDouble(json['dailyRate']),
        rentalTotal: _toDouble(json['rentalTotal']),
        securityDeposit: _toDouble(json['securityDeposit']),
        deliveryCharge: _toDoubleOrNull(json['deliveryCharge']),
        payableAtPickup: _toDouble(json['payableAtPickup']),
        minRentalDays: (json['minRentalDays'] as num?)?.toInt() ?? 1,
        maxRentalDays: (json['maxRentalDays'] as num?)?.toInt(),
        instantBooking: json['instantBooking'] as bool? ?? true,
        cancellationRule: json['cancellationRule'] as String? ?? '',
      );

  /// Why the dates don't work, in the rider's words.
  String get unavailableMessage => switch (unavailableReason) {
        'BIKE_UNAVAILABLE' => 'This bike is already booked for part of that time. Try other dates.',
        'RENTAL_DAYS_OUT_OF_RANGE' => maxRentalDays == null
            ? 'This bike must be booked for at least $minRentalDays day${minRentalDays == 1 ? '' : 's'}.'
            : 'This bike can be booked for $minRentalDays to $maxRentalDays days.',
        'IN_THE_PAST' => "Pickup can't be in the past.",
        'TOO_FAR_AHEAD' => 'Bookings open up to a year ahead.',
        'OWN_BIKE' => "You can't book your own bike.",
        'INVALID_DATES' => 'Return must be after pickup.',
        _ => "These dates don't work for this bike.",
      };
}

/// A time the bike can't be booked: `[start, end)`.
class BusyRange {
  const BusyRange(this.start, this.end);

  final DateTime start;
  final DateTime end;

  factory BusyRange.fromJson(Map<String, dynamic> json) =>
      BusyRange(DateTime.parse(json['start'] as String).toLocal(), DateTime.parse(json['end'] as String).toLocal());

  bool overlaps(DateTime from, DateTime to) => start.isBefore(to) && end.isAfter(from);
}
