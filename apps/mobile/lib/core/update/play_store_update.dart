import 'dart:async';
import 'dart:io' show Platform;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:in_app_update/in_app_update.dart';

/// What to do with the update Google Play reports for this install.
enum PlayUpdateAction {
  /// No update, or Play won't let this install update in-app right now.
  none,

  /// Download in the background while the app stays usable, then offer "Restart".
  flexible,

  /// Play's full-screen update flow, for an update published with high priority (4–5) or after
  /// the user has ignored it for [kForceUpdateAfterDays].
  immediate,

  /// A flexible update already finished downloading earlier — just offer "Restart".
  installDownloaded,
}

/// An update the user keeps putting off becomes a full-screen one after this many days.
const kForceUpdateAfterDays = 7;

/// Pure decision, so it can be unit-tested without Google Play. `priority` is the in-app update
/// priority set when the release is rolled out (0–5, via the Play Developer API).
PlayUpdateAction decidePlayUpdateAction({
  required UpdateAvailability availability,
  required InstallStatus installStatus,
  required bool immediateAllowed,
  required bool flexibleAllowed,
  required int priority,
  int? stalenessDays,
}) {
  if (installStatus == InstallStatus.downloaded) return PlayUpdateAction.installDownloaded;
  if (availability == UpdateAvailability.developerTriggeredUpdateInProgress) {
    // An immediate update the user left half-way: Play expects it to be resumed.
    return immediateAllowed ? PlayUpdateAction.immediate : PlayUpdateAction.none;
  }
  if (availability != UpdateAvailability.updateAvailable) return PlayUpdateAction.none;
  final urgent = priority >= 4 || (stalenessDays ?? 0) >= kForceUpdateAfterDays;
  if (urgent && immediateAllowed) return PlayUpdateAction.immediate;
  if (flexibleAllowed) return PlayUpdateAction.flexible;
  if (immediateAllowed) return PlayUpdateAction.immediate;
  return PlayUpdateAction.none;
}

/// Checks Google Play for a newer BIKIE release when the app starts and every time it comes back
/// to the foreground. Only does anything in a release build installed from Google Play: a
/// sideloaded APK, a debug build or iOS make Play's API fail or skip, and that's ignored. Renders
/// nothing itself; the "Restart" prompt is a SnackBar.
class PlayStoreUpdateChecker extends StatefulWidget {
  const PlayStoreUpdateChecker({super.key});

  @override
  State<PlayStoreUpdateChecker> createState() => _PlayStoreUpdateCheckerState();
}

class _PlayStoreUpdateCheckerState extends State<PlayStoreUpdateChecker> with WidgetsBindingObserver {
  StreamSubscription<InstallStatus>? _installSub;
  bool _checking = false;
  bool _flexibleStarted = false;
  bool _restartPromptShown = false;

  bool get _supported => kReleaseMode && !kIsWeb && Platform.isAndroid;

  @override
  void initState() {
    super.initState();
    if (!_supported) return;
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) => _check());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _installSub?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _check();
  }

  Future<void> _check() async {
    if (_checking) return;
    _checking = true;
    try {
      final info = await InAppUpdate.checkForUpdate();
      final action = decidePlayUpdateAction(
        availability: info.updateAvailability,
        installStatus: info.installStatus,
        immediateAllowed: info.immediateUpdateAllowed,
        flexibleAllowed: info.flexibleUpdateAllowed,
        priority: info.updatePriority,
        stalenessDays: info.clientVersionStalenessDays,
      );
      switch (action) {
        case PlayUpdateAction.none:
          break;
        case PlayUpdateAction.installDownloaded:
          _showRestartPrompt();
        case PlayUpdateAction.immediate:
          await InAppUpdate.performImmediateUpdate();
        case PlayUpdateAction.flexible:
          if (_flexibleStarted) break; // one consent dialog per app session
          _flexibleStarted = true;
          _installSub ??= InAppUpdate.installUpdateListener.listen((status) {
            if (status == InstallStatus.downloaded) _showRestartPrompt();
          });
          final result = await InAppUpdate.startFlexibleUpdate();
          if (result == AppUpdateResult.success) _showRestartPrompt();
      }
    } catch (e) {
      // Not installed from Google Play, Play Store missing/outdated, or offline — nothing to do.
      debugPrint('Play update check skipped: $e');
    } finally {
      _checking = false;
    }
  }

  void _showRestartPrompt() {
    if (!mounted || _restartPromptShown) return;
    final messenger = ScaffoldMessenger.maybeOf(context);
    if (messenger == null) return;
    _restartPromptShown = true;
    messenger.showSnackBar(
      SnackBar(
        content: const Text('A new version of BIKIE is ready.'),
        // Stays until the user acts on it: dismissing it by timeout would lose the update until
        // the next launch.
        persist: true,
        duration: const Duration(days: 1),
        action: SnackBarAction(
          label: 'Restart',
          onPressed: () async {
            try {
              await InAppUpdate.completeFlexibleUpdate();
            } catch (e) {
              debugPrint('Play update install failed: $e');
            }
          },
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => const SizedBox.shrink();
}
