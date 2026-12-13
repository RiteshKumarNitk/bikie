import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../../core/widgets/async_value_view.dart';
import '../../../core/widgets/empty_state.dart';
import '../data/bike_models.dart';
import '../domain/bike_providers.dart';
import 'widgets/bike_card.dart';

class BikesListScreen extends ConsumerWidget {
  const BikesListScreen({super.key});

  void _setParams(WidgetRef ref, BikeSearchParams params) {
    ref.read(bikeSearchParamsProvider.notifier).state = params;
  }

  Future<void> _pickCity(BuildContext context, WidgetRef ref, BikeSearchParams params) async {
    final picked = await showModalBottomSheet<_CityChoice>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (context) => _CityPickerSheet(selected: params.city),
    );
    if (picked == null) return;
    await ref.read(appPreferencesProvider).setBikesCity(picked.city);
    _setParams(ref, params.copyWith(city: picked.city, clearCity: picked.city == null, page: 1));
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final result = ref.watch(bikeListProvider);
    final params = ref.watch(bikeSearchParamsProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Bikes')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
            child: TextField(
              decoration: const InputDecoration(
                prefixIcon: Icon(Icons.search),
                hintText: 'Search by city or destination',
              ),
              onSubmitted: (value) => _setParams(ref, params.copyWith(location: value, page: 1)),
            ),
          ),
          SizedBox(
            height: 40,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 16),
              children: [
                ActionChip(
                  avatar: const Icon(Icons.location_on_outlined, size: 18),
                  label: Text(params.city ?? 'All cities'),
                  onPressed: () => _pickCity(context, ref, params),
                ),
                const SizedBox(width: 8),
                _SortChip(
                  label: 'Rating',
                  selected: params.sort == 'rating',
                  onSelected: () => _setParams(ref, params.copyWith(sort: 'rating', page: 1)),
                ),
                const SizedBox(width: 8),
                _SortChip(
                  label: 'Price: low to high',
                  selected: params.sort == 'price_asc',
                  onSelected: () => _setParams(ref, params.copyWith(sort: 'price_asc', page: 1)),
                ),
                const SizedBox(width: 8),
                _SortChip(
                  label: 'Price: high to low',
                  selected: params.sort == 'price_desc',
                  onSelected: () => _setParams(ref, params.copyWith(sort: 'price_desc', page: 1)),
                ),
                const SizedBox(width: 8),
                _SortChip(
                  label: 'Instant booking',
                  selected: params.instantBooking == true,
                  onSelected: () => _setParams(
                    ref,
                    BikeSearchParams(
                      location: params.location,
                      city: params.city,
                      category: params.category,
                      sort: params.sort,
                      instantBooking: params.instantBooking == true ? null : true,
                      page: 1,
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 8),
          Expanded(
            child: AsyncValueView(
              value: result,
              onRetry: () => ref.invalidate(bikeListProvider),
              data: (data) {
                if (data.bikes.isEmpty) {
                  return EmptyState(
                    icon: Icons.two_wheeler_outlined,
                    title: params.city == null ? 'No bikes found' : 'No bikes in ${params.city} yet',
                    message: params.city == null
                        ? 'Try adjusting your search or filters.'
                        : 'Try another city, or pick "All cities".',
                  );
                }
                final notifier = ref.read(bikeListProvider.notifier);
                return RefreshIndicator(
                  onRefresh: () async {
                    ref.invalidate(bikeCitiesProvider);
                    ref.invalidate(bikeListProvider);
                    await ref.read(bikeListProvider.future);
                  },
                  child: NotificationListener<ScrollNotification>(
                    onNotification: (n) {
                      if (n.metrics.extentAfter < 600) notifier.loadMore();
                      return false;
                    },
                    child: CustomScrollView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      slivers: [
                        SliverPadding(
                          padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
                          sliver: SliverGrid(
                            gridDelegate: bikeCardGridDelegate(context),
                            delegate: SliverChildBuilderDelegate(
                              (context, index) => BikeCard(bike: data.bikes[index]),
                              childCount: data.bikes.length,
                            ),
                          ),
                        ),
                        SliverToBoxAdapter(child: _ListFooter(state: data, onLoadMore: notifier.loadMore)),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

/// Below the grid: a spinner while the next page loads, a "Load more" button if scrolling
/// didn't trigger it (or it failed), and a count once everything is shown.
class _ListFooter extends StatelessWidget {
  const _ListFooter({required this.state, required this.onLoadMore});

  final BikeListState state;
  final VoidCallback onLoadMore;

  @override
  Widget build(BuildContext context) {
    final Widget child;
    if (state.isLoadingMore) {
      child = const CircularProgressIndicator();
    } else if (state.hasMore) {
      child = TextButton(
        onPressed: onLoadMore,
        child: Text(state.loadMoreFailed ? "Couldn't load more. Try again" : 'Load more bikes'),
      );
    } else {
      child = Text(
        state.total == 1 ? '1 bike' : '${state.total} bikes',
        style: Theme.of(context).textTheme.bodySmall,
      );
    }
    return Padding(padding: const EdgeInsets.fromLTRB(16, 8, 16, 24), child: Center(child: child));
  }
}

/// The picker's answer. A wrapper so "All cities" (null) is different from "closed the sheet".
class _CityChoice {
  const _CityChoice(this.city);
  final String? city;
}

class _CityPickerSheet extends ConsumerWidget {
  const _CityPickerSheet({required this.selected});

  final String? selected;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final cities = ref.watch(bikeCitiesProvider);
    bool isSelected(String? city) => (selected?.toLowerCase()) == (city?.toLowerCase());

    return SafeArea(
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.7),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
              child: Text('Choose your city', style: Theme.of(context).textTheme.titleMedium),
            ),
            ListTile(
              leading: const Icon(Icons.public),
              title: const Text('All cities'),
              trailing: isSelected(null) ? const Icon(Icons.check) : null,
              onTap: () => Navigator.of(context).pop(const _CityChoice(null)),
            ),
            Flexible(
              child: AsyncValueView(
                value: cities,
                onRetry: () => ref.invalidate(bikeCitiesProvider),
                data: (list) => ListView(
                  shrinkWrap: true,
                  children: [
                    for (final c in list)
                      ListTile(
                        leading: const Icon(Icons.location_city_outlined),
                        title: Text(c.city),
                        subtitle: Text(c.count == 1 ? '1 bike' : '${c.count} bikes'),
                        trailing: isSelected(c.city) ? const Icon(Icons.check) : null,
                        onTap: () => Navigator.of(context).pop(_CityChoice(c.city)),
                      ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SortChip extends StatelessWidget {
  const _SortChip({required this.label, required this.selected, required this.onSelected});

  final String label;
  final bool selected;
  final VoidCallback onSelected;

  @override
  Widget build(BuildContext context) {
    return ChoiceChip(label: Text(label), selected: selected, onSelected: (_) => onSelected());
  }
}
