import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/widgets/app_network_image.dart';
import '../../../core/widgets/app_toast.dart';
import '../../../core/widgets/async_value_view.dart';
import '../../../core/widgets/empty_state.dart';
import '../data/partner_fleet_models.dart';
import '../data/partner_fleet_repository.dart';
import '../domain/partner_fleet_providers.dart';

/// Bookings on the provider's own bikes, with the owner actions the server allows from each
/// status (Confirm / Decline → Hand over → Mark returned).
class PartnerBookingsScreen extends ConsumerWidget {
  const PartnerBookingsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final bookingsAsync = ref.watch(partnerBookingsProvider);

    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Bike bookings'),
          bottom: const TabBar(tabs: [Tab(text: 'Upcoming & active'), Tab(text: 'Past')]),
        ),
        body: RefreshIndicator(
          onRefresh: () async => ref.invalidate(partnerBookingsProvider),
          child: AsyncValueView<List<PartnerBooking>>(
            value: bookingsAsync,
            onRetry: () => ref.invalidate(partnerBookingsProvider),
            data: (bookings) {
              final open = bookings.where((b) => ownerActionsFor(b.status).isNotEmpty).toList();
              final past = bookings.where((b) => ownerActionsFor(b.status).isEmpty).toList();
              return TabBarView(
                children: [
                  _BookingList(bookings: open, emptyTitle: 'No upcoming bookings'),
                  _BookingList(bookings: past, emptyTitle: 'No past bookings yet'),
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}

class _BookingList extends StatelessWidget {
  const _BookingList({required this.bookings, required this.emptyTitle});

  final List<PartnerBooking> bookings;
  final String emptyTitle;

  @override
  Widget build(BuildContext context) {
    if (bookings.isEmpty) {
      return ListView(
        children: [const SizedBox(height: 80), EmptyState(icon: Icons.event_available_outlined, title: emptyTitle)],
      );
    }
    return ListView.separated(
      padding: const EdgeInsets.all(16),
      itemCount: bookings.length,
      separatorBuilder: (_, __) => const SizedBox(height: 12),
      itemBuilder: (_, i) => PartnerBookingCard(booking: bookings[i]),
    );
  }
}

class PartnerBookingCard extends ConsumerStatefulWidget {
  const PartnerBookingCard({super.key, required this.booking});

  final PartnerBooking booking;

  @override
  ConsumerState<PartnerBookingCard> createState() => _PartnerBookingCardState();
}

class _PartnerBookingCardState extends ConsumerState<PartnerBookingCard> {
  bool _busy = false;

  Future<void> _apply(BookingAction action) async {
    if (action.destructive) {
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text('${action.label} this booking?'),
          content: const Text('The rider will see this booking as cancelled.'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Go back')),
            TextButton(onPressed: () => Navigator.pop(ctx, true), child: Text(action.label)),
          ],
        ),
      );
      if (ok != true) return;
    }
    setState(() => _busy = true);
    try {
      await ref.read(partnerFleetRepositoryProvider).updateBookingStatus(widget.booking.id, action.targetStatus);
      ref.invalidate(partnerBookingsProvider);
      if (mounted) showAppToast(context, 'Booking updated', variant: AppToastVariant.success);
    } on ApiException catch (e) {
      ref.invalidate(partnerBookingsProvider);
      if (mounted) showAppToast(context, e.message, variant: AppToastVariant.error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final b = widget.booking;
    final theme = Theme.of(context);
    final dates = '${DateFormat('d MMM').format(b.startDate)} – ${DateFormat('d MMM yyyy').format(b.endDate)}';
    final actions = ownerActionsFor(b.status);

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: AppNetworkImage(b.bikeImageUrl, width: 56, height: 56, fallbackIcon: Icons.two_wheeler),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(b.bikeName, maxLines: 1, overflow: TextOverflow.ellipsis, style: theme.textTheme.titleSmall),
                      Text('${b.renterName} · $dates', style: theme.textTheme.bodySmall),
                      Text('Pickup: ${b.pickupCity} · ₹${b.totalPrice.toStringAsFixed(0)}', style: theme.textTheme.bodySmall),
                    ],
                  ),
                ),
                BookingStatusChip(status: b.status),
              ],
            ),
            if (actions.isNotEmpty) ...[
              const SizedBox(height: 10),
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  for (final a in actions) ...[
                    const SizedBox(width: 8),
                    a.destructive
                        ? OutlinedButton(onPressed: _busy ? null : () => _apply(a), child: Text(a.label))
                        : FilledButton(onPressed: _busy ? null : () => _apply(a), child: Text(a.label)),
                  ],
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class BookingStatusChip extends StatelessWidget {
  const BookingStatusChip({super.key, required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final (label, color) = switch (status) {
      'PENDING' => ('Pending', Colors.orange),
      'CONFIRMED' => ('Confirmed', scheme.primary),
      'ACTIVE' => ('On ride', Colors.green),
      'COMPLETED' => ('Completed', scheme.outline),
      'CANCELLED' => ('Cancelled', scheme.error),
      _ => (status, scheme.outline),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(12)),
      child: Text(label, style: TextStyle(color: color, fontSize: 12, fontWeight: FontWeight.w600)),
    );
  }
}
