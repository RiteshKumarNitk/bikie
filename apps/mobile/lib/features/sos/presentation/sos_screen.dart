import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/location/location_fix.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/widgets/empty_state.dart';
import '../data/sos_model.dart';
import '../domain/sos_providers.dart';
import 'send_sos_sheet.dart';
import '../../../core/router/guarded_navigation.dart';

class SosScreen extends ConsumerWidget {
  const SosScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final alerts = ref.watch(activeSosAlertsProvider);
    final location = ref.watch(sosActiveAlertsLocationProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('SOS Emergency'),
        actions: [
          IconButton(
            icon: const Icon(Icons.my_location_outlined),
            tooltip: 'Share my location',
            onPressed: () => _shareLocation(context, ref),
          ),
          IconButton(
            icon: const Icon(Icons.near_me_outlined),
            tooltip: 'Nearby riders',
            onPressed: () => context.pushGuarded('/sos/nearby-riders'),
          ),
          IconButton(
            icon: const Icon(Icons.history_outlined),
            tooltip: 'SOS history',
            onPressed: () => context.pushGuarded('/sos/history'),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => showSendSosSheet(context),
        backgroundColor: Theme.of(context).colorScheme.error,
        icon: const Icon(Icons.sos),
        label: const Text('Send SOS'),
      ),
      body: alerts.when(
        data: (result) {
          final list = result.alerts;
          if (list.isEmpty && result.reason != null) {
            return EmptyState(
              icon: Icons.location_off_outlined,
              title: 'Nearby SOS alerts are off for you',
              message: _inactiveReasonText(result.reason!),
              actionLabel: result.reason == 'LOCATION_STALE' ? 'Share my location' : null,
              onAction: result.reason == 'LOCATION_STALE' ? () => _shareLocation(context, ref) : null,
            );
          }
          if (list.isEmpty) {
            return EmptyState(
              icon: Icons.shield_outlined,
              title: 'No active alerts',
              message: location == null
                  ? 'Share your location to see nearby alerts, or tap "Send SOS" if you need help.'
                  : 'All clear right now.',
            );
          }
          return RefreshIndicator(
            onRefresh: () async => ref.invalidate(activeSosAlertsProvider),
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
              itemCount: list.length,
              separatorBuilder: (_, __) => const SizedBox(height: 12),
              itemBuilder: (context, index) => _AlertCard(alert: list[index]),
            ),
          );
        },
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (error, _) {
          if (error is ApiException && error.errorCode == 'LOCATION_REQUIRED') {
            return EmptyState(
              icon: Icons.my_location_outlined,
              title: 'Share your location',
              message: "For everyone's privacy, SOS alerts are only shown to riders near you.",
              actionLabel: 'Share my location',
              onAction: () => _shareLocation(context, ref),
            );
          }
          return EmptyState(
            icon: Icons.error_outline,
            title: "Couldn't load SOS alerts",
            message: error is ApiException ? error.message : null,
            actionLabel: 'Retry',
            onAction: () => ref.invalidate(activeSosAlertsProvider),
          );
        },
      ),
    );
  }

  /// ADR-123: SOS alerts are shown only to active riders (Be findable on, SOS alerts on, a
  /// recent location) — the same riders who get paged.
  static String _inactiveReasonText(String reason) {
    switch (reason) {
      case 'SOS_ALERTS_OFF':
        return "SOS alerts are turned off in your settings, so nearby SOS alerts aren't shown.";
      case 'LOCATION_STALE':
        return 'Your saved location is out of date. Share your location again to see nearby SOS alerts.';
      default:
        return 'Turn on Be findable in settings to see SOS alerts from riders near you.';
    }
  }

  /// ADR-042: a one-shot GPS fix, same permission flow as sending an alert
  /// (`SendSosSheet._captureLocation`) — replaces the old "type your city" prompt, which
  /// silently hid otherwise-nearby alerts whenever sender and viewer typed their city
  /// differently.
  Future<void> _shareLocation(BuildContext context, WidgetRef ref) async {
    final fix = await getLocationFix();
    final position = fix.position;
    if (position == null) {
      if (context.mounted) showLocationFailure(context, fix.failure!);
      return;
    }
    ref.read(sosActiveAlertsLocationProvider.notifier).state =
        (latitude: position.latitude, longitude: position.longitude);
  }
}

class _AlertCard extends ConsumerWidget {
  const _AlertCard({required this.alert});

  final SOSAlert alert;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isEmergency = alert.severity == 'EMERGENCY';
    return Card(
      child: InkWell(
        onTap: () => context.pushGuarded('/sos/${alert.id}'),
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(Icons.warning_amber_rounded, color: Theme.of(context).colorScheme.error),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(alert.type.replaceAll('_', ' '), style: Theme.of(context).textTheme.titleMedium),
                  ),
                  Chip(
                    label: Text(isEmergency ? 'Emergency' : 'Assistance', style: const TextStyle(fontSize: 11)),
                    backgroundColor: isEmergency
                        ? Colors.red.withValues(alpha: 0.15)
                        : Colors.orange.withValues(alpha: 0.15),
                    padding: EdgeInsets.zero,
                    visualDensity: VisualDensity.compact,
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                '${alert.userName} · ${describeSosLocation(
                  formattedAddress: alert.formattedAddress,
                  placeName: alert.placeName,
                  area: alert.area,
                  city: alert.city,
                )}',
                style: Theme.of(context).textTheme.bodyMedium,
              ),
              if (alert.description != null) ...[
                const SizedBox(height: 4),
                Text(alert.description!),
              ],
              const SizedBox(height: 8),
              Text(
                [
                  alert.assignedHelperId != null
                      ? 'Helper assigned'
                      : sosSearchLabel(alert.escalationTier, alert.currentRadiusMeters),
                  if (alert.distanceMeters != null)
                    alert.distanceMeters! < 1000
                        ? '${alert.distanceMeters!.round()} m away'
                        : '${(alert.distanceMeters! / 1000).toStringAsFixed(1)} km away',
                ].join(' · '),
                style: Theme.of(context).textTheme.labelSmall,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
