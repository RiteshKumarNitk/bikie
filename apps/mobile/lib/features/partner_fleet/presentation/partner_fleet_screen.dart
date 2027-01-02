import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/router/guarded_navigation.dart';
import '../../../core/widgets/app_network_image.dart';
import '../../../core/widgets/app_toast.dart';
import '../../../core/widgets/async_value_view.dart';
import '../../../core/widgets/empty_state.dart';
import '../data/partner_fleet_models.dart';
import '../data/partner_fleet_repository.dart';
import '../domain/partner_fleet_providers.dart';

/// "My bikes" — a rental Service Provider's own listed bikes, with add / edit / delete, and
/// (ADR-116) each bike's listing status, pause/resume, blocked dates and papers.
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
            // ADR-123: Bookings is a bottom tab now — go to it rather than stacking a copy.
            onPressed: () => context.go('/partner/bookings'),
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
      if (!context.mounted) return;
      // A bike with bookings can't be deleted; pausing stops new bookings and keeps the history.
      if (e.errorCode == 'HAS_BOOKINGS' && bike.listingStatus == ListingStatus.live) {
        final pause = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('This bike has bookings'),
            content: const Text(
              'Bikes with bookings can\'t be deleted. Pause it instead: riders won\'t see it, and '
              'existing bookings stay as they are.',
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
              FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Pause bike')),
            ],
          ),
        );
        if (pause == true && context.mounted) await _setStatus(context, ref, ListingStatus.paused);
      } else {
        showAppToast(context, e.message, variant: AppToastVariant.error);
      }
    }
  }

  Future<void> _setStatus(BuildContext context, WidgetRef ref, ListingStatus status) async {
    try {
      await ref.read(partnerFleetRepositoryProvider).setListingStatus(bike.id, status);
      ref.invalidate(myFleetBikesProvider);
      if (!context.mounted) return;
      final message = switch (status) {
        ListingStatus.paused => 'Bike paused. Riders won\'t see it.',
        ListingStatus.live => bike.listingStatus == ListingStatus.draft ? 'Bike published' : 'Bike is live again',
        _ => 'Saved',
      };
      showAppToast(context, message, variant: AppToastVariant.success);
    } on ApiException catch (e) {
      if (!context.mounted) return;
      showAppToast(context, e.message, variant: AppToastVariant.error);
      // An incomplete draft: open the form at the review step's list of what's missing.
      if (e.errorCode == 'LISTING_INCOMPLETE') await _edit(context, ref);
    }
  }

  Future<void> _edit(BuildContext context, WidgetRef ref) async {
    final saved = await context.pushGuarded<bool>('/partner/fleet/${bike.id}/edit');
    if (saved == true) ref.invalidate(myFleetBikesProvider);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => _edit(context, ref),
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
                    Row(
                      children: [
                        Text('₹${bike.pricePerDay.toStringAsFixed(0)} / day', style: theme.textTheme.titleSmall),
                        const SizedBox(width: 8),
                        ListingStatusChip(bike: bike),
                      ],
                    ),
                    if (bike.listingStatus == ListingStatus.hidden && bike.hiddenReason != null) ...[
                      const SizedBox(height: 4),
                      Text(
                        bike.hiddenReason!,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.error),
                      ),
                    ] else if (bike.listingStatus == ListingStatus.live && bike.expiredDocuments.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        'Riders can\'t see it: a paper has expired. Update it in Papers.',
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.error),
                      ),
                    ],
                  ],
                ),
              ),
            ),
            PopupMenuButton<String>(
              key: Key('fleet-bike-menu-${bike.id}'),
              onSelected: (v) async {
                switch (v) {
                  case 'edit':
                    await _edit(context, ref);
                  case 'publish' || 'resume':
                    await _setStatus(context, ref, ListingStatus.live);
                  case 'pause':
                    await _setStatus(context, ref, ListingStatus.paused);
                  case 'blocks':
                    await context.pushGuarded<void>('/partner/fleet/${bike.id}/blocks', extra: bike.name);
                  case 'papers':
                    await context.pushGuarded<void>('/partner/fleet/${bike.id}/papers', extra: bike.name);
                    ref.invalidate(myFleetBikesProvider);
                  case 'delete':
                    await _delete(context, ref);
                }
              },
              itemBuilder: (_) => [
                const PopupMenuItem(value: 'edit', child: Text('Edit')),
                if (bike.listingStatus == ListingStatus.draft)
                  const PopupMenuItem(value: 'publish', child: Text('Publish')),
                if (bike.listingStatus == ListingStatus.live)
                  const PopupMenuItem(value: 'pause', child: Text('Pause')),
                if (bike.listingStatus == ListingStatus.paused)
                  const PopupMenuItem(value: 'resume', child: Text('Make live again')),
                const PopupMenuItem(value: 'blocks', child: Text('Block dates')),
                const PopupMenuItem(value: 'papers', child: Text('Papers')),
                const PopupMenuItem(value: 'delete', child: Text('Delete')),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// ADR-116 — where the bike stands for riders, at a glance.
class ListingStatusChip extends StatelessWidget {
  const ListingStatusChip({super.key, required this.bike});

  final FleetBikeSummary bike;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final (label, color) = switch (bike.listingStatus) {
      ListingStatus.hidden => ('Hidden by BIKIE', scheme.error),
      ListingStatus.paused => ('Paused', scheme.outline),
      ListingStatus.draft => ('Draft', scheme.outline),
      ListingStatus.live when bike.expiredDocuments.isNotEmpty => ('Paper expired', scheme.error),
      ListingStatus.live => ('Live', Colors.green.shade700),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(label, style: TextStyle(color: color, fontSize: 11, fontWeight: FontWeight.w600)),
    );
  }
}
