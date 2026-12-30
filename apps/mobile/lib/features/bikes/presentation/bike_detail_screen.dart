import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/async_value_view.dart';
import '../../auth/domain/auth_controller.dart';
import '../../auth/domain/auth_state.dart';
import '../../bookings/presentation/create_booking_sheet.dart';
import '../../reviews/domain/review_providers.dart';
import '../../wishlist/domain/wishlist_providers.dart';
import '../data/bike_models.dart';
import '../domain/bike_providers.dart';
import '../../../core/widgets/app_network_image.dart';
import '../../../core/widgets/app_toast.dart';
import '../../../core/router/guarded_navigation.dart';
import 'widgets/bike_icon.dart';

class BikeDetailScreen extends ConsumerWidget {
  const BikeDetailScreen({super.key, required this.slug});

  final String slug;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final detail = ref.watch(bikeDetailProvider(slug));

    return Scaffold(
      body: AsyncValueView(
        value: detail,
        onRetry: () => ref.invalidate(bikeDetailProvider(slug)),
        data: (bike) => _BikeDetailBody(bike: bike),
      ),
    );
  }
}

class _BikeDetailBody extends ConsumerWidget {
  const _BikeDetailBody({required this.bike});

  final BikeDetail bike;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isAuthenticated = ref.watch(authControllerProvider.select((s) => s.status)) == AuthStatus.authenticated;
    final reviews = ref.watch(bikeReviewsProvider(bike.slug));
    final wishlistAsync = ref.watch(wishlistProvider);
    final isWishlisted = ref.watch(wishlistProvider.notifier).isWishlisted(bike.id);

    final scrollView = CustomScrollView(
      slivers: [
        SliverAppBar(
          expandedHeight: 260,
          pinned: true,
          flexibleSpace: FlexibleSpaceBar(
            background: AppNetworkImage(bike.imageUrl, fit: BoxFit.cover, fallbackIcon: bikeIconFor(bike.category.slug)),
          ),
          actions: [
            IconButton(
              icon: Icon(isWishlisted ? Icons.favorite : Icons.favorite_border),
              onPressed: wishlistAsync.isLoading
                  ? null
                  : () {
                      if (!isAuthenticated) {
                        context.pushGuarded('/login');
                        return;
                      }
                      ref.read(wishlistProvider.notifier).toggle(bike.id);
                    },
            ),
          ],
        ),
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(bike.name, style: Theme.of(context).textTheme.headlineSmall),
                const SizedBox(height: 4),
                Text('${bike.brand} · ${bike.city}', style: Theme.of(context).textTheme.bodyMedium),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Icon(Icons.star, size: 18, color: AppTheme.accentTextOf(context)),
                    const SizedBox(width: 4),
                    Expanded(
                      child: Text(
                        '${bike.ratingAvg} (${bike.ratingCount} reviews)',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      '₹${bike.pricePerDay.toStringAsFixed(0)}/day',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                  ],
                ),
                const Divider(height: 32),
                if (bike.description != null) ...[
                  Text(bike.description!, style: Theme.of(context).textTheme.bodyMedium),
                  const SizedBox(height: 20),
                ],
                Wrap(
                  spacing: 12,
                  runSpacing: 12,
                  children: [
                    if (bike.modelYear != null) _SpecChip(label: '${bike.modelYear} model'),
                    if (_fuelLabels[bike.fuelType] != null) _SpecChip(label: _fuelLabels[bike.fuelType]!),
                    if (_gearLabels[bike.transmission] != null) _SpecChip(label: _gearLabels[bike.transmission]!),
                    if (bike.engineCc != null) _SpecChip(label: '${bike.engineCc} cc'),
                    if (bike.mileageKmpl != null) _SpecChip(label: '${bike.mileageKmpl} km/l'),
                    if (bike.hasAbs) const _SpecChip(label: 'ABS'),
                    if (bike.helmetIncluded)
                      _SpecChip(
                        label: (bike.helmetCount ?? 0) > 1 ? '${bike.helmetCount} helmets included' : 'Helmet included',
                      ),
                    if (bike.deliveryAvailable) const _SpecChip(label: 'Delivery available'),
                  ],
                ),
                const Divider(height: 32),
                RentalRulesSection(bike: bike),
                Text('Reviews', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 12),
                reviews.when(
                  data: (list) => list.isEmpty
                      ? const Text('No reviews yet.')
                      : Column(
                          children: list
                              .map(
                                (r) => Padding(
                                  padding: const EdgeInsets.only(bottom: 12),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          // Flexible: a long reviewer name used to push the rating
                                          // off-screen.
                                          Flexible(
                                            child: Text(
                                              r.author.name,
                                              style: Theme.of(context).textTheme.titleSmall,
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                            ),
                                          ),
                                          const SizedBox(width: 8),
                                          Icon(Icons.star, size: 14, color: AppTheme.accentTextOf(context)),
                                          Text('${r.rating}'),
                                        ],
                                      ),
                                      Text(r.comment),
                                    ],
                                  ),
                                ),
                              )
                              .toList(),
                        ),
                  loading: () => const Center(child: CircularProgressIndicator()),
                  error: (_, __) => const Text('Could not load reviews.'),
                ),
                const SizedBox(height: 80),
              ],
            ),
          ),
        ),
      ],
    );

    return Stack(
      children: [
        scrollView,
        Positioned(
          left: 0,
          right: 0,
          bottom: 0,
          child: SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: ElevatedButton(
                onPressed: () async {
                  if (!isAuthenticated) {
                    context.pushGuarded('/login');
                    return;
                  }
                  // ADR-117: start from the dates the rider searched with, if any.
                  final search = ref.read(bikeSearchParamsProvider);
                  final booking = await showCreateBookingSheet(
                    context,
                    bike,
                    initialPickup: search.pickupAt,
                    initialReturn: search.returnAt,
                  );
                  if (booking != null && context.mounted) {
                    // '/bookings' is a ShellRoute tab (see AppShell's NavigationBar, which
                    // switches tabs with `context.go`, never `push`) — this screen lives outside
                    // the shell, so pushing it stacked a second page with the same route key on
                    // top of the one already live inside the shell and crashed with
                    // `'!keyReservation.contains(key)': is not true`. `go` switches to it instead.
                    context.go('/bookings');
                    showAppToast(
                      context,
                      booking.status == 'CONFIRMED'
                          ? 'Booking confirmed. The shop address is in your booking.'
                          : 'Request sent. The shop has 2 hours to accept.',
                      variant: AppToastVariant.success,
                    );
                  }
                },
                child: Text(bike.instantBooking ? 'Book instantly' : 'Request to book'),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

const _fuelLabels = {'PETROL': 'Petrol', 'ELECTRIC': 'Electric', 'DIESEL': 'Diesel', 'CNG': 'CNG'};
const _gearLabels = {'GEARED': 'Geared', 'GEARLESS': 'Gearless'};

String _rupees(num v) => '₹${v.toStringAsFixed(v == v.roundToDouble() ? 0 : 2)}';

/// ADR-116 — the owner's rental rules, so riders know them before they book: deposit, rental
/// length, km limit and extra-km rate, late return and delivery charges. Rules the owner didn't
/// set aren't shown.
class RentalRulesSection extends StatelessWidget {
  const RentalRulesSection({super.key, required this.bike});

  final BikeDetail bike;

  @override
  Widget build(BuildContext context) {
    final days = bike.maxRentalDays == null
        ? (bike.minRentalDays > 1 ? 'At least ${bike.minRentalDays} days' : null)
        : (bike.minRentalDays == bike.maxRentalDays
            ? '${bike.minRentalDays} day${bike.minRentalDays == 1 ? '' : 's'} only'
            : '${bike.minRentalDays} to ${bike.maxRentalDays} days');
    final rules = <(IconData, String, String)>[
      (Icons.account_balance_wallet_outlined, 'Security deposit', '${_rupees(bike.securityDeposit)}, refundable'),
      if (days != null) (Icons.date_range_outlined, 'Rental length', days),
      if (bike.kmLimitPerDay != null)
        (
          Icons.speed_outlined,
          'Km limit',
          '${bike.kmLimitPerDay} km/day'
              '${bike.extraKmRate != null ? ', then ${_rupees(bike.extraKmRate!)}/km' : ''}',
        )
      else
        (Icons.speed_outlined, 'Km limit', 'Unlimited'),
      if (bike.lateChargePerHour != null)
        (Icons.schedule_outlined, 'Late return', '${_rupees(bike.lateChargePerHour!)}/hour'),
      if (bike.deliveryAvailable)
        (
          Icons.local_shipping_outlined,
          'Delivery',
          bike.deliveryCharge == null || bike.deliveryCharge == 0 ? 'Free' : _rupees(bike.deliveryCharge!),
        ),
    ];
    final theme = Theme.of(context);
    return Column(
      key: const Key('bike-rental-rules'),
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Rental rules', style: theme.textTheme.titleMedium),
        const SizedBox(height: 8),
        for (final (icon, label, value) in rules)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Row(
              children: [
                Icon(icon, size: 18, color: theme.colorScheme.outline),
                const SizedBox(width: 10),
                Expanded(child: Text(label)),
                Flexible(child: Text(value, textAlign: TextAlign.end, style: theme.textTheme.titleSmall)),
              ],
            ),
          ),
        const Divider(height: 32),
      ],
    );
  }
}

class _SpecChip extends StatelessWidget {
  const _SpecChip({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    return Chip(label: Text(label));
  }
}
