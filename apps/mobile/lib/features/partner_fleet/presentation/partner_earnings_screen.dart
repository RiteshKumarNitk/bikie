import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/widgets/async_value_view.dart';
import '../data/partner_fleet_models.dart';
import '../domain/partner_fleet_providers.dart';

final _monthLabel = DateFormat('MMMM yyyy');

String _rupees(double v) => NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0).format(v);

/// ADR-119 — the provider's earnings: one month of completed rentals (rent + extra costs; deposits
/// are not earnings), what is still unpaid, and which bikes earned it.
class PartnerEarningsScreen extends ConsumerStatefulWidget {
  const PartnerEarningsScreen({super.key, this.now});

  /// Test hook; real use reads the clock.
  final DateTime Function()? now;

  @override
  ConsumerState<PartnerEarningsScreen> createState() => _PartnerEarningsScreenState();
}

class _PartnerEarningsScreenState extends ConsumerState<PartnerEarningsScreen> {
  late DateTime _month = DateTime((widget.now?.call() ?? DateTime.now()).year, (widget.now?.call() ?? DateTime.now()).month);

  bool get _isCurrentMonth {
    final now = widget.now?.call() ?? DateTime.now();
    return _month.year == now.year && _month.month == now.month;
  }

  void _shift(int months) => setState(() => _month = DateTime(_month.year, _month.month + months));

  @override
  Widget build(BuildContext context) {
    final month = apiMonth(_month);
    final earnings = ref.watch(partnerEarningsProvider(month));
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Earnings')),
      body: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              IconButton(
                key: const Key('earnings-prev'),
                onPressed: () => _shift(-1),
                icon: const Icon(Icons.chevron_left),
              ),
              Text(_monthLabel.format(_month), style: theme.textTheme.titleMedium),
              IconButton(
                key: const Key('earnings-next'),
                onPressed: _isCurrentMonth ? null : () => _shift(1),
                icon: const Icon(Icons.chevron_right),
              ),
            ],
          ),
          Expanded(
            child: AsyncValueView(
              value: earnings,
              onRetry: () => ref.invalidate(partnerEarningsProvider(month)),
              data: (e) => ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(_rupees(e.total), key: const Key('earnings-total'), style: theme.textTheme.headlineMedium),
                          Text(
                            '${e.completedCount} completed ${e.completedCount == 1 ? 'ride' : 'rides'}',
                            style: theme.textTheme.bodySmall,
                          ),
                          const SizedBox(height: 8),
                          Text('Rent ${_rupees(e.rentalTotal)} · Extra ${_rupees(e.chargesTotal)}', style: theme.textTheme.bodySmall),
                          if (e.unpaidTotal > 0)
                            Text(
                              '${_rupees(e.unpaidTotal)} not marked paid yet',
                              key: const Key('earnings-unpaid'),
                              style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.error),
                            ),
                          const SizedBox(height: 4),
                          Text('Deposits are not counted.', style: theme.textTheme.bodySmall),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                  if (e.byBike.isEmpty)
                    const Padding(
                      padding: EdgeInsets.all(24),
                      child: Center(child: Text('No completed rides this month.')),
                    )
                  else
                    for (final bike in e.byBike)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: const Icon(Icons.two_wheeler),
                        title: Text(bike.bikeName),
                        subtitle: Text('${bike.count} ${bike.count == 1 ? 'ride' : 'rides'}'),
                        trailing: Text(_rupees(bike.total), style: theme.textTheme.titleSmall),
                      ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
