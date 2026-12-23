import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/domain/auth_controller.dart';
import '../../features/auth/domain/role_provider.dart';
import '../../features/nearby_riders/domain/nearby_riders_providers.dart';
import '../../features/nearby_riders/domain/rider_findability_service.dart';
import '../../features/nearby_riders/domain/rider_location_permission.dart';
import '../location/location_fix.dart';
import '../providers.dart';
import 'app_toast.dart';
import 'notification_permission_prompt.dart';

/// Explains Be Findable once, right after signup, with an explicit "Enable" button — mirrors
/// `showNotificationPermissionPrompt` (ADR-107: this used to be sold as a membership perk inside
/// the banner's own locked state; now that the feature itself has no membership gate, a Rider who
/// never taps the Home banner's switch would otherwise never learn it exists).
///
/// Completes with `true` only when the Rider tapped Enable — that path has already shown the
/// system location dialog, so the gate below must not ask a second time.
Future<bool?> showBeFindablePrompt(BuildContext context) {
  return showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => const SingleChildScrollView(child: _BeFindableSheet()),
  );
}

class _BeFindableSheet extends ConsumerStatefulWidget {
  const _BeFindableSheet();

  @override
  ConsumerState<_BeFindableSheet> createState() => _BeFindableSheetState();
}

class _BeFindableSheetState extends ConsumerState<_BeFindableSheet> {
  bool _busy = false;

  Future<void> _enable() async {
    setState(() => _busy = true);
    final permission = await ref.read(riderFindabilityServiceProvider).enable();
    ref.invalidate(sharingEnabledProvider);
    ref.invalidate(riderLocationPermissionStateProvider);
    if (!mounted) return;
    Navigator.of(context).pop(true);
    if (permission == RiderLocationPermissionState.granted) {
      showAppToast(context, "You're findable now", variant: AppToastVariant.success);
      return;
    }
    showLocationFailure(
      context,
      permission == RiderLocationPermissionState.blocked ? LocationFailure.blocked : LocationFailure.denied,
    );
  }

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;

    return Padding(
      padding: const EdgeInsets.fromLTRB(24, 24, 24, 16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Icon(Icons.my_location, size: 44, color: Theme.of(context).colorScheme.primary),
          const SizedBox(height: 12),
          Text('Turn on Be Findable', textAlign: TextAlign.center, style: textTheme.titleLarge),
          const SizedBox(height: 8),
          Text(
            "Share your live location so nearby riders can alert you — and you can alert them — the "
            "moment someone sends an SOS. You can turn this off anytime from the Home tab.",
            textAlign: TextAlign.center,
            style: textTheme.bodyMedium,
          ),
          const SizedBox(height: 20),
          ElevatedButton(
            onPressed: _busy ? null : _enable,
            child: _busy
                ? const SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : const Text('Enable'),
          ),
          const SizedBox(height: 4),
          TextButton(
            onPressed: _busy ? null : () => Navigator.of(context).pop(),
            child: const Text('Not now'),
          ),
        ],
      ),
    );
  }
}

/// Lives in the signed-in app shell, Rider-only. Waits for the notification prompt to close
/// first (`waitForNotificationPrompt`), then does two things, in this order:
///
/// 1. Offers the Be Findable explainer at most once per install (a flat persisted flag, not a
///    re-prompt interval like the notification gate), and never if sharing is already on — e.g.
///    restored from a previous install, or the Rider already used the Home banner's switch.
/// 2. Then asks for the location permission itself, once per app launch, while Android/iOS still
///    allow the dialog (ADR-112). Before this, a Rider who tapped "Not now", or whose account
///    already had Be Findable on (a reinstall, a new phone), was never asked at all — and SOS
///    sending needs a GPS fix (ADR-110). This never turns sharing on; it only asks for the
///    permission. Skipped when the Rider tapped Enable, which already showed the dialog. The OS
///    bounds how often this can appear: after a second denial Android stops showing it, and iOS
///    after the first.
///
/// A Service Provider is asked by their Home screen instead (`partnerLocationBootstrapProvider`)
/// — asking here as well would race that request.
class BeFindablePromptGate extends ConsumerStatefulWidget {
  const BeFindablePromptGate({super.key, required this.child});

  final Widget child;

  @override
  ConsumerState<BeFindablePromptGate> createState() => _BeFindablePromptGateState();
}

/// Once per app process — rebuilding the gate (navigation, re-login) must not re-offer within the
/// same run even before the persisted flag write below would have landed.
bool _offeredThisLaunch = false;

/// Once per app process, for the same reason — the location dialog is asked at most once a launch.
bool _locationAskedThisLaunch = false;

@visibleForTesting
void resetBeFindablePromptForTest() {
  _offeredThisLaunch = false;
  _locationAskedThisLaunch = false;
}

class _BeFindablePromptGateState extends ConsumerState<BeFindablePromptGate> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _maybeOffer());
  }

  Future<void> _maybeOffer() async {
    if (!mounted) return;
    final accountType = ref.read(authControllerProvider).user?.accountType;
    if (isServiceProviderAccountType(accountType)) return;

    // One prompt at a time: the notification sheet (ADR-113) goes first.
    await waitForNotificationPrompt();
    if (!mounted) return;

    final tappedEnable = await _maybeOfferSheet();
    if (tappedEnable || !mounted) return;
    await _askLocationPermissionOnce();
  }

  /// Returns `true` only when the Rider tapped Enable in the sheet.
  Future<bool> _maybeOfferSheet() async {
    if (_offeredThisLaunch) return false;

    final prefs = ref.read(appPreferencesProvider);
    if (prefs.hasShownBeFindablePrompt) return false;

    // Best-effort — a slow/failed read must never block or indefinitely postpone the explainer;
    // worst case it's offered once to someone who's already sharing, which is harmless (and they
    // can just dismiss it).
    bool alreadySharing = false;
    try {
      alreadySharing = await ref.read(sharingEnabledProvider.future).timeout(const Duration(seconds: 5));
    } catch (_) {
      alreadySharing = false;
    }
    if (!mounted) return false;
    if (alreadySharing) {
      await prefs.setHasShownBeFindablePrompt();
      return false;
    }

    _offeredThisLaunch = true;
    await prefs.setHasShownBeFindablePrompt();
    if (!mounted) return false;
    return await showBeFindablePrompt(context) ?? false;
  }

  Future<void> _askLocationPermissionOnce() async {
    if (_locationAskedThisLaunch) return;
    _locationAskedThisLaunch = true;

    final permission = ref.read(riderLocationPermissionServiceProvider);
    if (await permission.check() != RiderLocationPermissionState.canRequest || !mounted) return;
    final result = await permission.request();
    if (!mounted) return;

    ref.invalidate(riderLocationPermissionStateProvider);
    // Be Findable may already be on for this account (a reinstall, a new phone) with the
    // permission as the only thing missing — resume sharing now rather than on the next resume.
    if (result == RiderLocationPermissionState.granted) {
      await ref.read(riderFindabilityServiceProvider).restore();
    }
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
