import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/router/guarded_navigation.dart';
import '../../../core/widgets/app_network_image.dart';
import '../../../core/widgets/app_toast.dart';
import '../../../core/widgets/async_value_view.dart';
import '../../../core/widgets/empty_state.dart';
import '../../reviews/presentation/create_review_sheet.dart';
import '../../partner_fleet/data/partner_fleet_models.dart' show renterCanCancel;
import '../data/booking_model.dart';
import '../data/booking_repository.dart';
import '../domain/booking_providers.dart';

/// ADR-117 — the status and cancel reason in the rider's words.
String riderBookingStatusLabel(String status) => switch (status) {
      'PENDING' => 'Waiting for the shop',
      'CONFIRMED' => 'Confirmed',
      'ACTIVE' => 'On ride',
      'COMPLETED' => 'Completed',
      'CANCELLED' => 'Cancelled',
      _ => status,
    };

String? cancelReasonLabel(String? reason) => switch (reason) {
      'RIDER_CANCELLED' => 'You cancelled',
      'OWNER_DECLINED' => 'The shop declined',
      'OWNER_CANCELLED' => 'The shop cancelled',
      'NO_SHOW' => 'Marked as no-show',
      'TIMEOUT' => "The shop didn't respond in time",
      _ => null,
    };

final _when = DateFormat('d MMM, h:mm a');

const _statusColors = {
  'PENDING': Colors.amber,
  'CONFIRMED': Colors.lightBlue,
  'ACTIVE': Colors.green,
  'COMPLETED': Colors.grey,
  'CANCELLED': Colors.redAccent,
};

class BookingsScreen extends ConsumerWidget {
  const BookingsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final bookings = ref.watch(myBookingsProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('My Bookings')),
      body: AsyncValueView(
        value: bookings,
        onRetry: () => ref.invalidate(myBookingsProvider),
        data: (list) {
          if (list.isEmpty) {
            return EmptyState(
              icon: Icons.event_note_outlined,
              title: 'No bookings yet',
              message: 'Browse bikes and book your first ride.',
              actionLabel: 'Browse bikes',
              onAction: () => context.go('/bikes'),
            );
          }
          return RefreshIndicator(
            onRefresh: () async => ref.invalidate(myBookingsProvider),
            child: ListView.separated(
              padding: const EdgeInsets.all(16),
              itemCount: list.length,
              separatorBuilder: (_, __) => const SizedBox(height: 12),
              itemBuilder: (context, index) => _BookingCard(booking: list[index]),
            ),
          );
        },
      ),
    );
  }
}

class _BookingCard extends ConsumerWidget {
  const _BookingCard({required this.booking});

  final BookingModel booking;

  Future<void> _cancel(BuildContext context, WidgetRef ref) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Cancel this booking?'),
        content: Text('Your booking for ${booking.bike.name} will be cancelled.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep booking')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Cancel booking')),
        ],
      ),
    );
    if (confirmed != true || !context.mounted) return;
    try {
      await ref.read(bookingRepositoryProvider).cancel(booking.id);
      if (context.mounted) showAppToast(context, 'Booking cancelled', variant: AppToastVariant.success);
    } on ApiException catch (e) {
      if (context.mounted) showAppToast(context, e.message, variant: AppToastVariant.error);
    } finally {
      ref.invalidate(myBookingsProvider);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final canReview = booking.status == 'COMPLETED' && !booking.hasReview;
    return Card(
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: AppNetworkImage(booking.bike.imageUrl, width: 72, height: 72, fallbackIcon: Icons.two_wheeler),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(booking.bike.name, style: Theme.of(context).textTheme.titleMedium),
                  const SizedBox(height: 4),
                  Text(
                    '${_when.format(DateTime.parse(booking.startDate).toLocal())} → ${_when.format(DateTime.parse(booking.endDate).toLocal())}',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                  Text(booking.pickupCity, style: Theme.of(context).textTheme.bodySmall),
                  if (booking.status == 'PENDING' && booking.acceptBy != null)
                    Text(
                      'The shop has until ${_when.format(DateTime.parse(booking.acceptBy!).toLocal())} to accept.',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  if (booking.status == 'CANCELLED' && cancelReasonLabel(booking.cancelReason) != null)
                    Text(
                      booking.cancelNote == null
                          ? cancelReasonLabel(booking.cancelReason)!
                          : '${cancelReasonLabel(booking.cancelReason)}: "${booking.cancelNote}"',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  if (booking.status == 'CONFIRMED' && booking.pickupOtp != null) ...[
                    const SizedBox(height: 6),
                    BookingPickupCodeBlock(code: booking.pickupOtp!),
                  ],
                  if (booking.status == 'ACTIVE') ...[
                    const SizedBox(height: 6),
                    BookingOnRideBlock(endDate: booking.endDate),
                  ],
                  if (booking.status == 'COMPLETED' && booking.finalAmount != null) ...[
                    const SizedBox(height: 6),
                    BookingBillBlock(booking: booking),
                  ],
                  if (booking.shop != null) ...[
                    const SizedBox(height: 6),
                    BookingShopBlock(shop: booking.shop!),
                  ],
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      // Flexible so a long label or a large system font size can't push the price off the card.
                      Flexible(
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                          decoration: BoxDecoration(
                            color: (_statusColors[booking.status] ?? Colors.grey).withValues(alpha: 0.15),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text(
                            riderBookingStatusLabel(booking.status),
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              color: _statusColors[booking.status] ?? Colors.grey,
                              fontWeight: FontWeight.bold,
                              fontSize: 11,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      const Spacer(),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text(
                            '₹${(booking.finalAmount ?? booking.totalPrice).toStringAsFixed(0)}',
                            style: Theme.of(context).textTheme.titleSmall,
                          ),
                          if (booking.status != 'COMPLETED' && (booking.securityDeposit ?? 0) > 0)
                            Text(
                              '+ ₹${booking.securityDeposit!.toStringAsFixed(0)} deposit',
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                        ],
                      ),
                    ],
                  ),
                  if (renterCanCancel(booking.status)) ...[
                    const SizedBox(height: 8),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: TextButton(
                        onPressed: () => _cancel(context, ref),
                        child: const Text('Cancel booking'),
                      ),
                    ),
                  ],
                  if (canReview) ...[
                    const SizedBox(height: 8),
                    OutlinedButton(
                      onPressed: () => showCreateReviewSheet(context, booking),
                      child: const Text('Leave a review'),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// ADR-119 — the code the rider tells the shop at pickup. The shop can't hand the bike over without it.
class BookingPickupCodeBlock extends StatelessWidget {
  const BookingPickupCodeBlock({super.key, required this.code});

  final String code;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      key: const Key('booking-pickup-otp'),
      width: double.infinity,
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        color: theme.colorScheme.primary.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Pickup code', style: theme.textTheme.labelMedium),
          Text(
            code,
            style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold, letterSpacing: 8),
          ),
          Text(
            'Tell the shop this code only when you get the bike.',
            style: theme.textTheme.bodySmall,
          ),
        ],
      ),
    );
  }
}

/// ADR-119 — during the ride: when it's due back, and SOS one tap away.
class BookingOnRideBlock extends StatelessWidget {
  const BookingOnRideBlock({super.key, required this.endDate});

  final String endDate;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      key: const Key('booking-on-ride'),
      width: double.infinity,
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        color: Colors.green.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Return by ${_when.format(DateTime.parse(endDate).toLocal())}',
            style: theme.textTheme.labelLarge,
          ),
          Text(
            'Late returns may be charged by the hour.',
            style: theme.textTheme.bodySmall,
          ),
          TextButton.icon(
            key: const Key('booking-ride-sos'),
            onPressed: () => context.pushGuarded('/sos'),
            style: TextButton.styleFrom(foregroundColor: theme.colorScheme.error),
            icon: const Icon(Icons.sos_outlined, size: 18),
            label: const Text('SOS'),
          ),
        ],
      ),
    );
  }
}

/// ADR-119 — the final bill once the bike is back: rental, any extra cost, deposit returned.
class BookingBillBlock extends StatelessWidget {
  const BookingBillBlock({super.key, required this.booking});

  final BookingModel booking;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    String rupees(num n) => '₹${n.toStringAsFixed(n == n.roundToDouble() ? 0 : 2)}';
    Widget line(String label, String value, {bool bold = false}) => Row(
          children: [
            Expanded(child: Text(label, style: bold ? theme.textTheme.labelLarge : theme.textTheme.bodySmall)),
            Text(value, style: bold ? theme.textTheme.labelLarge : theme.textTheme.bodySmall),
          ],
        );
    return Container(
      key: const Key('booking-bill'),
      width: double.infinity,
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainerHighest.withValues(alpha: 0.5),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          line('Rental', rupees(booking.totalPrice)),
          if ((booking.extraCharge ?? 0) > 0)
            line(
              booking.extraChargeNote == null ? 'Extra' : 'Extra (${booking.extraChargeNote})',
              rupees(booking.extraCharge!),
            ),
          line('Final bill', rupees(booking.finalAmount!), bold: true),
          if (booking.depositReturned != null) line('Deposit returned', rupees(booking.depositReturned!)),
        ],
      ),
    );
  }
}

/// ADR-117 — where to pick the bike up, with Call and Directions. Only shown once the shop has
/// confirmed (the server sends `shop` for CONFIRMED and ACTIVE bookings only).
class BookingShopBlock extends StatelessWidget {
  const BookingShopBlock({super.key, required this.shop});

  final BookingShop shop;

  Future<void> _open(BuildContext context, Uri uri) async {
    final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!ok && context.mounted) showAppToast(context, "Couldn't open that on this phone", variant: AppToastVariant.error);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final address = [shop.address, shop.city].whereType<String>().where((s) => s.trim().isNotEmpty).join(', ');
    final hasPin = shop.latitude != null && shop.longitude != null;
    return Container(
      key: const Key('booking-shop'),
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        color: theme.colorScheme.primary.withValues(alpha: 0.06),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Pick up at ${shop.name}', style: theme.textTheme.labelLarge),
          if (address.isNotEmpty) Text(address, style: theme.textTheme.bodySmall),
          Wrap(
            spacing: 4,
            children: [
              if (shop.phone != null)
                TextButton.icon(
                  onPressed: () => _open(context, Uri(scheme: 'tel', path: shop.phone)),
                  icon: const Icon(Icons.call_outlined, size: 18),
                  label: const Text('Call shop'),
                ),
              TextButton.icon(
                onPressed: () => _open(
                  context,
                  Uri.https('www.google.com', '/maps/search/', {
                    'api': '1',
                    'query': hasPin ? '${shop.latitude},${shop.longitude}' : '${shop.name}, $address',
                  }),
                ),
                icon: const Icon(Icons.directions_outlined, size: 18),
                label: const Text('Directions'),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
