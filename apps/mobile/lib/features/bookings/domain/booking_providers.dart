import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/booking_model.dart';
import '../data/booking_quote.dart';
import '../data/booking_repository.dart';

/// ADR-117 — when a bike (by slug) is already taken, for the booking calendar.
final bikeAvailabilityProvider = FutureProvider.autoDispose.family<List<BusyRange>, String>((ref, slug) {
  return ref.watch(bookingRepositoryProvider).availability(slug);
});

final myBookingsProvider = AsyncNotifierProvider.autoDispose<MyBookingsNotifier, List<BookingModel>>(
  MyBookingsNotifier.new,
);

class MyBookingsNotifier extends AutoDisposeAsyncNotifier<List<BookingModel>> {
  @override
  Future<List<BookingModel>> build() {
    return ref.watch(bookingRepositoryProvider).getMine();
  }

  Future<BookingModel> create({
    required String bikeId,
    required DateTime startDate,
    required DateTime endDate,
    required String pickupCity,
    bool? licenceConfirmed,
  }) async {
    final booking = await ref.read(bookingRepositoryProvider).create(
          bikeId: bikeId,
          startDate: startDate,
          endDate: endDate,
          pickupCity: pickupCity,
          licenceConfirmed: licenceConfirmed,
        );
    ref.invalidateSelf();
    return booking;
  }
}
