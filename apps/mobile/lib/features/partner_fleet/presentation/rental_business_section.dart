import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../domain/partner_fleet_providers.dart';
import '../../../core/router/guarded_navigation.dart';

/// Shown on the Service Provider Home only for providers whose service includes FLEET (rental).
/// Renders nothing for every other provider type, or if the feature lookup fails — the existing
/// SOS dashboard below it is unchanged either way.
class RentalBusinessSection extends ConsumerWidget {
  const RentalBusinessSection({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final features = ref.watch(partnerFeaturesProvider).valueOrNull;
    if (features == null || !features.fleet) return const SizedBox.shrink();

    final bikeCount = ref.watch(myFleetBikesProvider).valueOrNull?.length;
    final pendingCount =
        ref.watch(partnerBookingsProvider).valueOrNull?.where((b) => b.status == 'PENDING').length;

    Widget tile({
      required IconData icon,
      required String title,
      required String subtitle,
      required String route,
      bool isTab = false,
    }) {
      return Expanded(
        child: Card(
          child: InkWell(
            borderRadius: BorderRadius.circular(12),
            // Bookings is a bottom tab for rental providers (ADR-123): switch to it.
            onTap: () => isTab ? context.go(route) : context.pushGuarded(route),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(icon),
                  const SizedBox(height: 8),
                  Text(title, style: Theme.of(context).textTheme.titleSmall),
                  Text(subtitle, style: Theme.of(context).textTheme.bodySmall),
                ],
              ),
            ),
          ),
        ),
      );
    }

    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Rental business', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                tile(
                  icon: Icons.two_wheeler,
                  title: 'My bikes',
                  subtitle: bikeCount == null ? 'Add and edit your bikes' : '$bikeCount listed',
                  route: '/partner/fleet',
                ),
                const SizedBox(width: 12),
                tile(
                  icon: Icons.event_note,
                  title: 'Bookings',
                  subtitle: pendingCount == null || pendingCount == 0 ? 'Manage rentals' : '$pendingCount waiting for you',
                  route: '/partner/bookings',
                  isTab: true,
                ),
              ],
            ),
          ),
          // ADR-119 — this month's completed rentals.
          const SizedBox(height: 4),
          Card(
            child: ListTile(
              key: const Key('rental-earnings-tile'),
              leading: const Icon(Icons.account_balance_wallet_outlined),
              title: const Text('Earnings'),
              subtitle: const Text('Completed rentals by month'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => context.pushGuarded('/partner/earnings'),
            ),
          ),
        ],
      ),
    );
  }
}
