import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../data/bike_models.dart';
import '../data/bike_repository.dart';
import '../data/category_model.dart';

final featuredBikesProvider = FutureProvider.autoDispose<List<BikeSummary>>((ref) {
  return ref.watch(bikeRepositoryProvider).getFeatured();
});

final categoriesProvider = FutureProvider.autoDispose<List<CategoryModel>>((ref) {
  return ref.watch(bikeRepositoryProvider).getCategories();
});

/// Cities that have bikes listed, for the Bikes tab's city picker.
final bikeCitiesProvider = FutureProvider.autoDispose<List<BikeCity>>((ref) {
  return ref.watch(bikeRepositoryProvider).getCities();
});

/// Opens on the city the rider picked last time (saved on this device), or all cities.
final bikeSearchParamsProvider = StateProvider.autoDispose<BikeSearchParams>((ref) {
  return BikeSearchParams(city: ref.read(appPreferencesProvider).bikesCity);
});

/// The Bikes tab's list. Loads page 1 whenever the search changes, and [BikeListNotifier.loadMore]
/// appends the next page, so riders can reach every bike, not just the first page.
final bikeListProvider = AsyncNotifierProvider.autoDispose<BikeListNotifier, BikeListState>(BikeListNotifier.new);

class BikeListNotifier extends AutoDisposeAsyncNotifier<BikeListState> {
  @override
  Future<BikeListState> build() async {
    final params = ref.watch(bikeSearchParamsProvider);
    final result = await ref.read(bikeRepositoryProvider).search(params.copyWith(page: 1));
    return BikeListState(bikes: result.bikes, total: result.total, page: 1);
  }

  Future<void> loadMore() async {
    final current = state.valueOrNull;
    if (current == null || current.isLoadingMore || !current.hasMore) return;
    state = AsyncData(current.copyWith(isLoadingMore: true, loadMoreFailed: false));
    final params = ref.read(bikeSearchParamsProvider);
    try {
      final next = await ref.read(bikeRepositoryProvider).search(params.copyWith(page: current.page + 1));
      // The search may have changed while this page was loading; drop a stale page.
      if (ref.read(bikeSearchParamsProvider) != params) return;
      final seen = current.bikes.map((b) => b.id).toSet();
      state = AsyncData(
        current.copyWith(
          bikes: [...current.bikes, ...next.bikes.where((b) => !seen.contains(b.id))],
          total: next.total,
          page: current.page + 1,
          isLoadingMore: false,
        ),
      );
    } catch (_) {
      if (ref.read(bikeSearchParamsProvider) != params) return;
      state = AsyncData(current.copyWith(isLoadingMore: false, loadMoreFailed: true));
    }
  }
}

final bikeDetailProvider = FutureProvider.autoDispose.family<BikeDetail, String>((ref, slug) {
  return ref.watch(bikeRepositoryProvider).getBySlug(slug);
});
