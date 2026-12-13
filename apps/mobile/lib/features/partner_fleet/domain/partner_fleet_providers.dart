import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/partner_fleet_models.dart';
import '../data/partner_fleet_repository.dart';

/// Which operational features the signed-in provider has (RENTAL → fleet). Failing quietly to
/// "no features" keeps the existing SOS dashboard exactly as it was if this call errors.
final partnerFeaturesProvider = FutureProvider.autoDispose<PartnerFeatures>((ref) async {
  try {
    return await ref.watch(partnerFleetRepositoryProvider).getFeatures();
  } catch (_) {
    return const PartnerFeatures([]);
  }
});

final myFleetBikesProvider = FutureProvider.autoDispose<List<FleetBikeSummary>>((ref) {
  return ref.watch(partnerFleetRepositoryProvider).getMyBikes();
});

final partnerBookingsProvider = FutureProvider.autoDispose<List<PartnerBooking>>((ref) {
  return ref.watch(partnerFleetRepositoryProvider).getBookings();
});
