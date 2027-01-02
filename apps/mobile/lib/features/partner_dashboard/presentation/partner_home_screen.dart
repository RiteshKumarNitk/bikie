import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../auth/domain/auth_controller.dart';
import '../../partner_fleet/domain/partner_fleet_providers.dart';
import '../../partner_fleet/presentation/rental_business_section.dart';
import '../../partner_membership/domain/partner_membership_providers.dart';
import '../../sos/data/sos_model.dart';
import '../data/partner_dashboard_model.dart';
import '../domain/partner_dashboard_providers.dart';
import '../../../core/router/guarded_navigation.dart';

/// Partner's dedicated Home — replaces the renter `HomeScreen` for `role == 'PARTNER'` (ADR-044).
/// A live stats + activity dashboard, not a marketplace browse screen: partners don't rent bikes.
///
/// ADR-056 — every stats/nearby/active provider here reads a `requirePartnerCapability`-gated
/// route, which also requires an active membership; a non-member previously just saw everything
/// silently blank (`error: (_, __) => const SizedBox.shrink()`) with no explanation why. The
/// `_ActivationCard` below (self-contained, reads `activePartnerMembershipProvider`) makes the
/// real reason visible without gating anything — mirrors web's `PartnerActivationCard`.
class PartnerHomeScreen extends ConsumerWidget {
  const PartnerHomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // Auto-captures GPS once, mirroring the web Partner SOS dashboard — there is no Rider-style
    // "Share my location" button anywhere in the Service Provider tab set to do this manually
    // (see partnerLocationBootstrapProvider's doc comment for the full root-cause story).
    ref.watch(partnerLocationBootstrapProvider);
    final me = ref.watch(authControllerProvider).user;
    final statsAsync = ref.watch(partnerSosDashboardProvider);
    final nearbyAsync = ref.watch(partnerNearbyRequestsProvider);
    final pendingAsync = ref.watch(partnerPendingOffersProvider);
    final activeAsync = ref.watch(partnerActiveSessionsProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('BIKIE Service Provider', style: TextStyle(fontWeight: FontWeight.bold)),
        actions: [
          // ADR-123: a rental provider's bottom menu has Bookings instead of Messages, so Messages
          // is one tap away here (and under Profile → Explore).
          if (ref.watch(partnerFeaturesProvider).valueOrNull?.fleet ?? false)
            IconButton(
              key: const Key('partner-home-messages'),
              tooltip: 'Messages',
              icon: const Icon(Icons.chat_outlined),
              onPressed: () => context.pushGuarded('/messages'),
            ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(partnerLocationBootstrapProvider);
          ref.invalidate(partnerSosDashboardProvider);
          ref.invalidate(partnerNearbyRequestsProvider);
          ref.invalidate(partnerPendingOffersProvider);
          ref.invalidate(partnerActiveSessionsProvider);
          ref.invalidate(activePartnerMembershipProvider);
          ref.invalidate(partnerFeaturesProvider);
          ref.invalidate(myFleetBikesProvider);
          ref.invalidate(partnerBookingsProvider);
        },
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
          children: [
            Text(
              me != null ? 'Hello, ${me.name}' : 'Hello',
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            const SizedBox(height: 16),
            const _ActivationCard(),
            const RentalBusinessSection(),
            statsAsync.when(
              data: (stats) => _StatsGrid(stats: stats),
              loading: () => const Center(child: Padding(padding: EdgeInsets.all(16), child: CircularProgressIndicator())),
              error: (_, __) => const SizedBox.shrink(),
            ),
            const SizedBox(height: 24),
            _SectionHeader(title: 'Nearby Requests', onSeeAll: () => context.pushGuarded('/partner/requests')),
            const SizedBox(height: 8),
            nearbyAsync.when(
              data: (requests) => requests.isEmpty
                  ? const Padding(
                      padding: EdgeInsets.symmetric(vertical: 8),
                      child: Text('No open requests near you right now.'),
                    )
                  : Column(
                      children: requests.take(3).map((r) => _NearbyRequestTile(request: r)).toList(),
                    ),
              loading: () => const LinearProgressIndicator(),
              error: (_, __) => const SizedBox.shrink(),
            ),
            const SizedBox(height: 24),
            _SectionHeader(title: 'Waiting for Confirmation', onSeeAll: () => context.pushGuarded('/partner/active')),
            const SizedBox(height: 8),
            pendingAsync.when(
              data: (offers) => offers.isEmpty
                  ? const SizedBox.shrink()
                  : Column(
                      children: offers.take(3).map((o) => _PendingOfferTile(offer: o)).toList(),
                    ),
              loading: () => const SizedBox.shrink(),
              error: (_, __) => const SizedBox.shrink(),
            ),
            const SizedBox(height: 24),
            _SectionHeader(title: 'Active Assistance', onSeeAll: () => context.pushGuarded('/partner/active')),
            const SizedBox(height: 8),
            activeAsync.when(
              data: (sessions) => sessions.isEmpty
                  ? const Padding(
                      padding: EdgeInsets.symmetric(vertical: 8),
                      child: Text("You're not assisting anyone right now."),
                    )
                  : Column(
                      children: sessions.take(3).map((s) => _ActiveSessionTile(session: s)).toList(),
                    ),
              loading: () => const LinearProgressIndicator(),
              error: (_, __) => const SizedBox.shrink(),
            ),
          ],
        ),
      ),
    );
  }
}

/// Renders nothing while loading or once a membership is active — never a gate, matches web's
/// `PartnerActivationCard`. Stats/nearby/active stay visible underneath (all honestly zero/empty
/// for a brand-new account) so a non-member can still explore the dashboard shape.
class _ActivationCard extends ConsumerWidget {
  const _ActivationCard();

  static const _lockedFeatures = [
    'Receive & accept SOS assistance requests',
    'Become Available to nearby riders',
  ];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final active = ref.watch(activePartnerMembershipProvider);
    final hasActiveMembership = active.valueOrNull != null;
    if (active.isLoading || hasActiveMembership) return const SizedBox.shrink();

    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Card(
        color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.08),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Your Service Provider profile is ready.', style: Theme.of(context).textTheme.titleSmall),
              const SizedBox(height: 6),
              const Text(
                'Activate your ₹99/month membership to start receiving and responding to '
                'assistance requests.',
              ),
              const SizedBox(height: 10),
              ..._lockedFeatures.map(
                (f) => Padding(
                  padding: const EdgeInsets.only(bottom: 2),
                  child: Row(
                    children: [
                      const Text('🔒 ', style: TextStyle(fontSize: 12)),
                      Expanded(child: Text(f, style: Theme.of(context).textTheme.bodySmall)),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: () => context.pushGuarded('/partner-membership'),
                child: const Text('Subscribe — ₹99/month'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _StatsGrid extends StatelessWidget {
  const _StatsGrid({required this.stats});

  final PartnerSosStats stats;

  @override
  Widget build(BuildContext context) {
    // 2x2 rows that size to their content — a fixed-aspect grid clipped the labels on small
    // phones and at larger system font sizes.
    Widget pair(Widget a, Widget b) => IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [Expanded(child: a), const SizedBox(width: 12), Expanded(child: b)],
          ),
        );
    return Column(
      children: [
        pair(
          _StatCard(label: '🚨 Active Requests', value: '${stats.activeRequests}', accent: Colors.red),
          _StatCard(label: "Today's Assistance", value: '${stats.todayAssistanceCount}'),
        ),
        const SizedBox(height: 12),
        pair(
          _StatCard(label: 'Completed', value: '${stats.completedCount}'),
          _StatCard(
            label: 'Rating',
            value: stats.ratingCount > 0 ? '${stats.ratingAvg.toStringAsFixed(1)} ★' : '—',
          ),
        ),
      ],
    );
  }
}

class _StatCard extends StatelessWidget {
  const _StatCard({required this.label, required this.value, this.accent});

  final String label;
  final String value;
  final Color? accent;

  @override
  Widget build(BuildContext context) {
    final color = accent ?? Theme.of(context).colorScheme.primary;
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text(
                value,
                style: Theme.of(context).textTheme.headlineMedium?.copyWith(color: color, fontWeight: FontWeight.bold),
              ),
            ),
            Text(label, style: Theme.of(context).textTheme.labelMedium),
          ],
        ),
      ),
    );
  }
}

class _NearbyRequestTile extends StatelessWidget {
  const _NearbyRequestTile({required this.request});

  final PartnerNearbyRequest request;

  @override
  Widget build(BuildContext context) {
    final isHighPriority = request.severity == 'EMERGENCY';
    return Card(
      child: ListTile(
        leading: isHighPriority ? const Text('🔴', style: TextStyle(fontSize: 20)) : const Text('🟠', style: TextStyle(fontSize: 20)),
        title: Text(sosTypeLabels[request.type] ?? request.type),
        subtitle: Text('${_formatDistance(request.distanceMeters)} · ${request.city}'),
        trailing: FilledButton(
          onPressed: () => context.pushGuarded('/sos/${request.id}'),
          child: const Text('View'),
        ),
      ),
    );
  }
}

class _PendingOfferTile extends StatelessWidget {
  const _PendingOfferTile({required this.offer});

  final PartnerPendingOffer offer;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: ListTile(
        leading: const Icon(Icons.hourglass_top, color: Colors.orange),
        title: Text(sosTypeLabels[offer.alertType] ?? offer.alertType),
        subtitle: const Text('Waiting for rider to confirm'),
        trailing: OutlinedButton(
          onPressed: () => context.pushGuarded('/sos/${offer.alertId}'),
          child: const Text('Open'),
        ),
      ),
    );
  }
}

class _ActiveSessionTile extends StatelessWidget {
  const _ActiveSessionTile({required this.session});

  final PartnerActiveSession session;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: ListTile(
        leading: const Icon(Icons.sos, color: Colors.green),
        title: Text('${session.riderName} → ${sosTypeLabels[session.alertType] ?? session.alertType}'),
        subtitle: Text(session.etaMinutes != null ? 'ETA ~${session.etaMinutes} min' : session.status),
        trailing: OutlinedButton(
          onPressed: () => context.pushGuarded('/sos/${session.alertId}'),
          child: const Text('Open'),
        ),
      ),
    );
  }
}

String _formatDistance(num meters) =>
    meters < 1000 ? '${meters.round()} m away' : '${(meters / 1000).toStringAsFixed(1)} km away';

class _SectionHeader extends StatelessWidget {
  const _SectionHeader({required this.title, required this.onSeeAll});

  final String title;
  final VoidCallback onSeeAll;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(child: Text(title, style: Theme.of(context).textTheme.titleMedium)),
        TextButton(onPressed: onSeeAll, child: const Text('See all')),
      ],
    );
  }
}
