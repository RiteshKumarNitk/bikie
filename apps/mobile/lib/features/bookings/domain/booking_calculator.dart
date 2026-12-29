/// Pure date-range and pricing calculations for booking creation, extracted
/// out of `CreateBookingSheet` widget state so they're testable in isolation
/// (see `test/features/bookings/booking_calculator_test.dart`) without
/// spinning up the widget tree.
library;

import '../data/booking_quote.dart';

/// Number of rental days for a pickup/return date range.
///
/// Clamped to a minimum of 1 — a same-day pickup/return still bills for one
/// day — and capped defensively at 1000 to avoid runaway totals from a bad
/// date picker result.
int calculateBookingDays(DateTime start, DateTime end) {
  return end.difference(start).inDays.clamp(1, 1000);
}

/// Total price for a booking: `pricePerDay` × the clamped day count between
/// `start` and `end`.
num calculateBookingTotal({
  required DateTime start,
  required DateTime end,
  required num pricePerDay,
}) {
  return pricePerDay * calculateBookingDays(start, end);
}

// --- ADR-117: the booking calendar ---

/// Local midnight at the start of [d]'s calendar day.
DateTime dayStart(DateTime d) => DateTime(d.year, d.month, d.day);

/// True when the bike is taken for the whole of [day] (midnight to midnight) — such a day is
/// greyed out in the calendar. A day only partly taken stays pickable; the exact times are
/// checked with [firstClash] once the rider picks them.
bool isDayFullyBusy(DateTime day, List<BusyRange> busy) {
  final from = dayStart(day);
  final to = DateTime(from.year, from.month, from.day + 1);
  return busy.any((r) => !r.start.isAfter(from) && !r.end.isBefore(to));
}

/// Every fully-taken day from [from] for [days] days, for fast lookups while the calendar draws.
Set<DateTime> fullyBusyDays(List<BusyRange> busy, DateTime from, {int days = 400}) {
  final start = dayStart(from);
  return {
    for (var i = 0; i < days; i++)
      if (isDayFullyBusy(DateTime(start.year, start.month, start.day + i), busy)) DateTime(start.year, start.month, start.day + i),
  };
}

/// The first busy range overlapping `[start, end)`, or null when the window is free.
BusyRange? firstClash(DateTime start, DateTime end, List<BusyRange> busy) {
  for (final r in busy) {
    if (r.overlaps(start, end)) return r;
  }
  return null;
}

/// Calendar rule for the range picker: never a fully-taken day, and once a pickup day is chosen,
/// no return day past the next fully-taken day (a booking can't jump over someone else's).
bool isSelectableBookingDay(DateTime day, DateTime? pickedStart, Set<DateTime> blockedDays) {
  final d = dayStart(day);
  if (blockedDays.contains(d)) return false;
  if (pickedStart == null) return true;
  final s = dayStart(pickedStart);
  if (!d.isAfter(s)) return true;
  for (var x = DateTime(s.year, s.month, s.day + 1); x.isBefore(d); x = DateTime(x.year, x.month, x.day + 1)) {
    if (blockedDays.contains(x)) return false;
  }
  return true;
}
