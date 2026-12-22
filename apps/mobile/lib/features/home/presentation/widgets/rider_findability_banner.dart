import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/location/location_fix.dart';
import '../../../../core/network/api_exception.dart';
import '../../../nearby_riders/domain/nearby_riders_providers.dart';
import '../../../nearby_riders/domain/rider_findability_service.dart';
import '../../../nearby_riders/domain/rider_location_permission.dart';

/// The "🟢 FINDABLE / ⚫ NOT FINDABLE" toggle — Rider's exact counterpart to
/// `PartnerAvailabilityBanner`: same persistent-in-`AppShell` placement (every Rider tab, not just
/// Home), same row layout/switch/spinner. The two states `PartnerAvailabilityBanner` doesn't
/// have — "needs location permission" and the loading-before-first-fetch guard — are
/// Rider-specific (SOS discoverability depends on a live GPS fix in a way Service Provider
/// availability never did) and are folded into this same banner rather than a second, separate
/// toggle anywhere else.
///
/// ADR-107: Be Findable is no longer gated behind an active membership — it's available to any
/// signed-in Rider. ADR-108 later extended this to SOS participation itself: a Rider can now
/// view/respond to an SOS alert for free too — only *sending* one still requires membership.
class RiderFindabilityBanner extends ConsumerStatefulWidget {
  const RiderFindabilityBanner({super.key});

  @override
  ConsumerState<RiderFindabilityBanner> createState() => _RiderFindabilityBannerState();
}

class _RiderFindabilityBannerState extends ConsumerState<RiderFindabilityBanner> {
  bool _busy = false;

  Future<void> _toggle(bool value) async {
    setState(() => _busy = true);
    try {
      final service = ref.read(riderFindabilityServiceProvider);
      if (value) {
        final permission = await service.enable();
        if (mounted && permission != RiderLocationPermissionState.granted) {
          showLocationFailure(
            context,
            permission == RiderLocationPermissionState.blocked ? LocationFailure.blocked : LocationFailure.denied,
          );
        }
      } else {
        await service.disable();
      }
      ref.invalidate(sharingEnabledProvider);
      ref.invalidate(riderLocationPermissionStateProvider);
    } on ApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Persisted preference says on, but Android's/iOS's permission has since been revoked (e.g.
  /// turned off from Settings while the app wasn't running) — a persisted `true` must never be
  /// read as license to bypass that. Tapping here fixes the permission specifically; it never
  /// re-asks the Rider to turn the BIKIE setting back on, since it's already on.
  Future<void> _fixPermission() async {
    setState(() => _busy = true);
    try {
      final permissionService = ref.read(riderLocationPermissionServiceProvider);
      final current = await permissionService.check();
      if (current == RiderLocationPermissionState.blocked) {
        await permissionService.openSystemSettings();
      } else {
        await ref.read(riderFindabilityServiceProvider).enable();
      }
      ref.invalidate(riderLocationPermissionStateProvider);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final sharingAsync = ref.watch(sharingEnabledProvider);
    final enabled = sharingAsync.valueOrNull ?? false;
    // Never render a resolved on/off state from the loading/false default — mirrors
    // PartnerAvailabilityBanner's identical `availableAsync.isLoading` guard.
    final isLoading = sharingAsync.isLoading && !sharingAsync.hasValue;
    final permission = ref.watch(riderLocationPermissionStateProvider).valueOrNull;
    final needsPermission = enabled && permission != null && permission != RiderLocationPermissionState.granted;

    final Color color;
    if (needsPermission) {
      color = Theme.of(context).colorScheme.error;
    } else if (enabled) {
      color = const Color(0xFF22C55E);
    } else {
      color = Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.5);
    }

    return Material(
      color: color.withValues(alpha: 0.1),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        child: Row(
          children: [
            Container(width: 8, height: 8, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    isLoading
                        // needsPermission means the saved preference is on but the OS permission
                        // isn't — the Rider is NOT actually discoverable, so the label must say so
                        // even though the error color/"Fix" affordance below already hint at it.
                        ? 'CHECKING…'
                        : (needsPermission ? 'NOT FINDABLE' : (enabled ? 'FINDABLE' : 'NOT FINDABLE')),
                    style: Theme.of(context).textTheme.labelMedium?.copyWith(fontWeight: FontWeight.bold, color: color),
                  ),
                  Text(
                    isLoading
                        ? 'Checking your saved setting…'
                        : (needsPermission
                            ? 'Location permission is off — tap Fix to restore it.'
                            // Matches PartnerAvailabilityBanner's wording for its equivalent
                            // ON/OFF subtitle ("Receiving nearby assistance requests" / "You
                            // won't receive SOS requests") — same toggle, same phrasing.
                            : (enabled
                                ? 'Receiving nearby assistance requests'
                                : "You won't receive nearby SOS requests")),
                    style: Theme.of(context).textTheme.labelSmall,
                  ),
                ],
              ),
            ),
            if (_busy || isLoading)
              const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2))
            else if (needsPermission)
              TextButton(onPressed: _fixPermission, child: const Text('Fix'))
            else
              Switch(value: enabled, onChanged: _toggle),
          ],
        ),
      ),
    );
  }
}
