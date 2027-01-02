import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../auth/domain/auth_controller.dart';
import '../data/partner_fleet_models.dart';
import '../data/partner_fleet_repository.dart';

/// Which operational features the signed-in provider has (RENTAL → fleet). Failing quietly to
/// "no features" keeps the existing SOS dashboard exactly as it was if this call errors.
final partnerFeaturesProvider = FutureProvider.autoDispose<PartnerFeatures>((ref) async {
  // The bottom menu keeps this alive for the whole session, so re-fetch when the signed-in
  // account changes instead of showing the previous account's features.
  final userId = ref.watch(authControllerProvider.select((s) => s.user?.id));
  if (userId == null) return const PartnerFeatures([]);
  try {
    return await ref.watch(partnerFleetRepositoryProvider).getFeatures();
  } catch (_) {
    return const PartnerFeatures([]);
  }
});

/// ADR-120 — the shared make + model list for the bike form.
final bikeModelsProvider = FutureProvider.autoDispose<List<BikeModelOption>>((ref) {
  return ref.watch(partnerFleetRepositoryProvider).getBikeModels();
});

final myFleetBikesProvider = FutureProvider.autoDispose<List<FleetBikeSummary>>((ref) {
  return ref.watch(partnerFleetRepositoryProvider).getMyBikes();
});

final partnerBookingsProvider = FutureProvider.autoDispose<List<PartnerBooking>>((ref) {
  ref.watch(authControllerProvider.select((s) => s.user?.id));
  return ref.watch(partnerFleetRepositoryProvider).getBookings();
});

/// How many booking requests wait for the provider's Accept/Decline — the badge on the rental
/// providers' Bookings tab. 0 while loading or on error, so the badge simply stays hidden.
final pendingPartnerBookingsCountProvider = Provider.autoDispose<int>((ref) {
  final bookings = ref.watch(partnerBookingsProvider).valueOrNull;
  return bookings?.where((b) => b.status == 'PENDING').length ?? 0;
});

/// ADR-119 — one month ("YYYY-MM") of the provider's completed rides.
final partnerEarningsProvider = FutureProvider.autoDispose.family<PartnerEarnings, String>((ref, month) {
  return ref.watch(partnerFleetRepositoryProvider).earnings(month);
});
