import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/router/guarded_navigation.dart';
import '../../../core/widgets/app_network_image.dart';
import '../../../core/widgets/app_toast.dart';
import '../../../core/widgets/async_value_view.dart';
import '../../../core/widgets/empty_state.dart';
import '../data/partner_fleet_models.dart';
import '../data/partner_fleet_repository.dart';
import '../domain/partner_fleet_providers.dart';

/// "My bikes" — a rental Service Provider's own listed bikes, with add / edit / delete.
class PartnerFleetScreen extends ConsumerWidget {
  const PartnerFleetScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final bikesAsync = ref.watch(myFleetBikesProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('My bikes'),
        actions: [
          IconButton(
            tooltip: 'Bookings',
            icon: const Icon(Icons.event_note_outlined),
            onPressed: () => context.pushGuarded('/partner/bookings'),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () async {
          final saved = await context.pushGuarded<bool>('/partner/fleet/new');
          if (saved == true) ref.invalidate(myFleetBikesProvider);
        },
        icon: const Icon(Icons.add),
        label: const Text('Add bike'),
      ),
      body: RefreshIndicator(
        onRefresh: () async => ref.invalidate(myFleetBikesProvider),
        child: AsyncValueView<List<FleetBikeSummary>>(
          value: bikesAsync,
          onRetry: () => ref.invalidate(myFleetBikesProvider),
          data: (bikes) => bikes.isEmpty
              ? ListView(
                  children: const [
                    SizedBox(height: 80),
                    EmptyState(
                      icon: Icons.two_wheeler_outlined,
                      title: 'No bikes listed yet',
                      message: 'Add your first bike so riders can find and book it.',
                    ),
                  ],
                )
              : ListView.separated(
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
                  itemCount: bikes.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 12),
                  itemBuilder: (context, i) => _FleetBikeCard(bike: bikes[i]),
                ),
        ),
      ),
    );
  }
}

class _FleetBikeCard extends ConsumerWidget {
  const _FleetBikeCard({required this.bike});

  final FleetBikeSummary bike;

  Future<void> _delete(BuildContext context, WidgetRef ref) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete this bike?'),
        content: Text('${bike.name} will be removed from BIKIE. This can\'t be undone.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Delete')),
        ],
      ),
    );
    if (confirmed != true || !context.mounted) return;
    try {
      await ref.read(partnerFleetRepositoryProvider).deleteBike(bike.id);
      ref.invalidate(myFleetBikesProvider);
      if (context.mounted) showAppToast(context, 'Bike deleted', variant: AppToastVariant.success);
    } on ApiException catch (e) {
      if (context.mounted) showAppToast(context, e.message, variant: AppToastVariant.error);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () async {
          final saved = await context.pushGuarded<bool>('/partner/fleet/${bike.id}/edit');
          if (saved == true) ref.invalidate(myFleetBikesProvider);
        },
        child: Row(
          children: [
            AppNetworkImage(bike.imageUrl, width: 110, height: 96, fallbackIcon: Icons.two_wheeler),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(bike.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: theme.textTheme.titleSmall),
                    const SizedBox(height: 2),
                    Text(
                      [bike.brand, bike.categoryName, bike.city].where((s) => s.isNotEmpty).join(' · '),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodySmall,
                    ),
                    const SizedBox(height: 6),
                    Text('₹${bike.pricePerDay.toStringAsFixed(0)} / day', style: theme.textTheme.titleSmall),
                  ],
                ),
              ),
            ),
            PopupMenuButton<String>(
              onSelected: (v) async {
                if (v == 'edit') {
                  final saved = await context.pushGuarded<bool>('/partner/fleet/${bike.id}/edit');
                  if (saved == true) ref.invalidate(myFleetBikesProvider);
                } else if (v == 'delete') {
                  await _delete(context, ref);
                }
              },
              itemBuilder: (_) => const [
                PopupMenuItem(value: 'edit', child: Text('Edit')),
                PopupMenuItem(value: 'delete', child: Text('Delete')),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
