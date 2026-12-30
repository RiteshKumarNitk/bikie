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
import 'booking_handover_screen.dart';
import 'booking_return_screen.dart';

final _when = DateFormat('d MMM, h:mm a');

/// Bookings on the provider's own bikes. ADR-117: five tabs (New, Upcoming, On ride, Completed,
/// Cancelled); each card shows only the next correct step — Accept/Decline a request before its
/// 2-hour deadline, Hand over a confirmed bike (or cancel / mark no-show), Take back the bike — plus
/// recording that the rider paid at the shop. ADR-119: hand-over and take-back open forms (pickup
/// code, licence, odometer, fuel, one extra cost) instead of a bare status change. No photos (ADR-120).
class PartnerBookingsScreen extends ConsumerWidget {
  const PartnerBookingsScreen({super.key, this.now});

  /// Test hook; real use reads the clock.
  final DateTime Function()? now;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final bookingsAsync = ref.watch(partnerBookingsProvider);
    final tabs = PartnerBookingTab.values;
    final counts = {
      for (final t in tabs) t: bookingsAsync.valueOrNull?.where((b) => PartnerBookingTab.forStatus(b.status) == t).length ?? 0,
    };

    return DefaultTabController(
      length: tabs.length,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Bike bookings'),
          bottom: TabBar(
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            tabs: [
              for (final t in tabs)
                Tab(
                  key: Key('partner-bookings-tab-${t.name}'),
                  text: (t == PartnerBookingTab.newRequests || t == PartnerBookingTab.onRide) && counts[t]! > 0
                      ? '${t.label} (${counts[t]})'
                      : t.label,
                ),
            ],
          ),
        ),
        body: RefreshIndicator(
          onRefresh: () async => ref.invalidate(partnerBookingsProvider),
          child: AsyncValueView<List<PartnerBooking>>(
            value: bookingsAsync,
            onRetry: () => ref.invalidate(partnerBookingsProvider),
            data: (bookings) {
              List<PartnerBooking> inTab(PartnerBookingTab t) {
                final list = bookings.where((b) => PartnerBookingTab.forStatus(b.status) == t).toList();
                // Work to do soonest first; history newest first (the server's order).
                if (t == PartnerBookingTab.newRequests || t == PartnerBookingTab.upcoming || t == PartnerBookingTab.onRide) {
                  list.sort((a, b) => a.startDate.compareTo(b.startDate));
                }
                return list;
              }

              return TabBarView(
                children: [
                  for (final t in tabs) _BookingList(bookings: inTab(t), emptyTitle: _emptyTitle(t), now: now),
                ],
              );
            },
          ),
        ),
      ),
    );
  }

  static String _emptyTitle(PartnerBookingTab t) => switch (t) {
        PartnerBookingTab.newRequests => 'No new requests',
        PartnerBookingTab.upcoming => 'No upcoming pickups',
        PartnerBookingTab.onRide => 'No bikes out on a ride',
        PartnerBookingTab.completed => 'No completed rides yet',
        PartnerBookingTab.cancelled => 'No cancelled bookings',
      };
}

class _BookingList extends StatelessWidget {
  const _BookingList({required this.bookings, required this.emptyTitle, this.now});

  final List<PartnerBooking> bookings;
  final String emptyTitle;
  final DateTime Function()? now;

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
      itemBuilder: (_, i) => PartnerBookingCard(booking: bookings[i], now: now),
    );
  }
}

/// What the provider chose in the decline/cancel dialog.
class _CancelChoice {
  const _CancelChoice({required this.noShow, required this.note});
  final bool noShow;
  final String note;
}

class PartnerBookingCard extends ConsumerStatefulWidget {
  const PartnerBookingCard({super.key, required this.booking, this.now});

  final PartnerBooking booking;
  final DateTime Function()? now;

  @override
  ConsumerState<PartnerBookingCard> createState() => _PartnerBookingCardState();
}

class _PartnerBookingCardState extends ConsumerState<PartnerBookingCard> {
  bool _busy = false;

  DateTime _now() => widget.now?.call() ?? DateTime.now();

  Future<void> _run(Future<void> Function() call, String done) async {
    setState(() => _busy = true);
    try {
      await call();
      ref.invalidate(partnerBookingsProvider);
      if (mounted) showAppToast(context, done, variant: AppToastVariant.success);
    } on ApiException catch (e) {
      ref.invalidate(partnerBookingsProvider);
      if (mounted) showAppToast(context, e.message, variant: AppToastVariant.error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _apply(BookingAction action) async {
    final repo = ref.read(partnerFleetRepositoryProvider);
    final b = widget.booking;
    if (action.targetStatus == 'CANCELLED') {
      final choice = await _askCancel(decline: b.status == 'PENDING', noShowAllowed: canMarkNoShow(b, _now()));
      if (choice == null) return;
      await _run(
        () => repo.updateBookingStatus(b.id, 'CANCELLED', noShow: choice.noShow, note: choice.note),
        b.status == 'PENDING' ? 'Request declined' : (choice.noShow ? 'Marked as no-show' : 'Booking cancelled'),
      );
      return;
    }
    if (action.targetStatus == 'ACTIVE' || action.targetStatus == 'COMPLETED') {
      final handover = action.targetStatus == 'ACTIVE';
      final done = await Navigator.of(context).push<bool>(
        MaterialPageRoute(
          builder: (_) => handover
              ? BookingHandoverScreen(booking: b)
              : BookingReturnScreen(booking: b, now: widget.now),
        ),
      );
      if (done != true) return;
      ref.invalidate(partnerBookingsProvider);
      if (mounted) {
        showAppToast(
          context,
          handover ? 'Bike handed over. The rider has been told the return time.' : 'Return saved. The rider has their bill.',
          variant: AppToastVariant.success,
        );
      }
      return;
    }
    final done = switch (action.targetStatus) {
      'CONFIRMED' => 'Booking accepted. The rider can now see your address, phone and pickup code.',
      _ => 'Booking updated',
    };
    await _run(() => repo.updateBookingStatus(b.id, action.targetStatus), done);
  }

  Future<_CancelChoice?> _askCancel({required bool decline, required bool noShowAllowed}) {
    // Plain text captured on change: a controller disposed when the dialog closes would still be
    // read by the TextField during the closing animation.
    var note = '';
    var noShow = false;
    return showDialog<_CancelChoice>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: Text(decline ? 'Decline this request?' : 'Cancel this booking?'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(decline ? 'The rider will be told you can\'t give them the bike.' : 'The rider will see this booking as cancelled.'),
                if (noShowAllowed) ...[
                  const SizedBox(height: 8),
                  CheckboxListTile(
                    key: const Key('partner-booking-no-show'),
                    value: noShow,
                    onChanged: (v) => setLocal(() => noShow = v ?? false),
                    contentPadding: EdgeInsets.zero,
                    controlAffinity: ListTileControlAffinity.leading,
                    title: const Text("The rider didn't turn up (no-show)"),
                  ),
                ],
                const SizedBox(height: 8),
                TextField(
                  key: const Key('partner-booking-note'),
                  onChanged: (v) => note = v,
                  maxLength: 200,
                  decoration: const InputDecoration(labelText: 'Note for the rider (optional)'),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Go back')),
            TextButton(
              key: const Key('partner-booking-cancel-confirm'),
              onPressed: () => Navigator.pop(ctx, _CancelChoice(noShow: noShow, note: note)),
              child: Text(decline ? 'Decline' : (noShow ? 'Mark no-show' : 'Cancel booking')),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final b = widget.booking;
    final theme = Theme.of(context);
    final now = _now();
    final dates = '${_when.format(b.startDate)} → ${_when.format(b.endDate)}';
    final actions = ownerActionsFor(b.status);
    final overdue = isReturnOverdue(b, now);
    final acceptBy = b.acceptBy;
    final acceptSoon = acceptBy != null && acceptBy.difference(now) < const Duration(minutes: 30);
    final cancelLabel = ownerCancelReasonLabel(b.cancelReason);

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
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
                      Text(b.renterName, style: theme.textTheme.bodySmall),
                      Text(dates, style: theme.textTheme.bodySmall),
                      Text(
                        '₹${b.totalPrice.toStringAsFixed(0)}'
                        '${(b.securityDeposit ?? 0) > 0 ? ' + ₹${b.securityDeposit!.toStringAsFixed(0)} deposit' : ''}'
                        ' · pay at shop',
                        style: theme.textTheme.bodySmall,
                      ),
                    ],
                  ),
                ),
                BookingStatusChip(status: b.status),
              ],
            ),
            if (b.status == 'PENDING' && acceptBy != null)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  acceptBy.isAfter(now)
                      ? 'Accept by ${_when.format(acceptBy)} or it is cancelled automatically'
                      : 'Accept time has passed',
                  key: const Key('partner-booking-accept-by'),
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: acceptSoon ? theme.colorScheme.error : null,
                    fontWeight: acceptSoon ? FontWeight.w600 : null,
                  ),
                ),
              ),
            if (overdue)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  'Return overdue since ${_when.format(b.endDate)}',
                  key: const Key('partner-booking-overdue'),
                  style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.error, fontWeight: FontWeight.w600),
                ),
              ),
            if (b.licenceNumber != null && (b.status == 'ACTIVE' || b.status == 'COMPLETED'))
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text('Licence ${b.licenceNumber}', style: theme.textTheme.bodySmall),
              ),
            if (b.status == 'COMPLETED' && b.finalAmount != null)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  'Final bill ₹${b.finalAmount!.toStringAsFixed(0)}'
                  '${(b.extraCharge ?? 0) > 0 ? ' (extra ₹${b.extraCharge!.toStringAsFixed(0)}${b.extraChargeNote == null ? '' : ': ${b.extraChargeNote}'})' : ''}'
                  '${b.depositReturned != null ? ' · deposit returned ₹${b.depositReturned!.toStringAsFixed(0)}' : ''}',
                  key: const Key('partner-booking-bill'),
                  style: theme.textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w600),
                ),
              ),
            if (b.status == 'CANCELLED' && cancelLabel != null)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  b.cancelNote == null ? cancelLabel : '$cancelLabel: "${b.cancelNote}"',
                  style: theme.textTheme.bodySmall,
                ),
              ),
            if (actions.isNotEmpty || canMarkPaid(b) || b.isPaid) ...[
              const SizedBox(height: 10),
              Wrap(
                alignment: WrapAlignment.end,
                spacing: 8,
                runSpacing: 4,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  if (b.isPaid)
                    Chip(
                      key: const Key('partner-booking-paid'),
                      avatar: const Icon(Icons.check_circle_outline, size: 16),
                      label: const Text('Paid at shop'),
                      visualDensity: VisualDensity.compact,
                    )
                  else if (canMarkPaid(b))
                    TextButton(
                      key: const Key('partner-booking-mark-paid'),
                      onPressed: _busy
                          ? null
                          : () => _run(() => ref.read(partnerFleetRepositoryProvider).markPaid(b.id), 'Marked as paid'),
                      child: const Text('Mark paid'),
                    ),
                  for (final a in actions)
                    a.destructive
                        ? OutlinedButton(
                            key: Key('partner-booking-action-${a.targetStatus}'),
                            onPressed: _busy ? null : () => _apply(a),
                            child: Text(a.label),
                          )
                        : FilledButton(
                            key: Key('partner-booking-action-${a.targetStatus}'),
                            onPressed: _busy || (b.status == 'PENDING' && acceptBy != null && !acceptBy.isAfter(now))
                                ? null
                                : () => _apply(a),
                            child: Text(a.label),
                          ),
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
      'PENDING' => ('New', Colors.orange),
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
