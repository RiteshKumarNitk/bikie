import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:package_info_plus/package_info_plus.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/push/notification_permission.dart';
import '../../../core/widgets/notification_permission_prompt.dart';
import '../../../core/widgets/app_toast.dart';
import '../../account/data/account_repository.dart';
import '../../auth/domain/auth_controller.dart';
import '../../auth/domain/role_provider.dart';
import '../../legal/domain/legal_providers.dart';
import '../../legal/presentation/legal_document_sheet.dart';
import '../../notifications/domain/notification_providers.dart';
import '../../onboarding/domain/rider_profile_providers.dart';
import '../../onboarding/data/partner_profile_repository.dart';
import '../data/profile_repository.dart';
import '../../../core/router/guarded_navigation.dart';

/// Phone-OTP accounts are created server-side with a placeholder `phone-<digits>@bikie.local`
/// email (`tempEmailForPhone` in `@bikie/auth`) that is never meant to be shown. Returns null for
/// that placeholder (or an empty email) so the Profile header hides it.
String? displayableEmail(String email) {
  final trimmed = email.trim();
  if (trimmed.isEmpty || trimmed.toLowerCase().endsWith('@bikie.local')) return null;
  return trimmed;
}

/// Phone-OTP accounts start with `name` set to the raw phone number until onboarding sets a real
/// one. True only for a name worth showing as the person's name.
bool hasRealName(String name) {
  final trimmed = name.trim();
  if (trimmed.isEmpty) return false;
  return !RegExp(r'^[+\d\s()-]+$').hasMatch(trimmed);
}

class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    final unreadNotifications = ref.watch(unreadNotificationCountProvider);

    if (user == null) return const SizedBox.shrink();

    // ADR-053 — server-authoritative, mutually exclusive: this account IS a Service Provider or
    // it isn't, no "mode" to resolve.
    final isPartnerMode = isServiceProviderAccountType(user.accountType);

    return Scaffold(
      appBar: AppBar(title: const Text('Profile')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Center(
            child: CircleAvatar(
              radius: 36,
              child: hasRealName(user.name)
                  ? Text(user.name.trim()[0].toUpperCase(), style: const TextStyle(fontSize: 28))
                  : const Icon(Icons.person, size: 36),
            ),
          ),
          const SizedBox(height: 12),
          Text(
            hasRealName(user.name) ? user.name.trim() : 'Add your name',
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.titleLarge,
          ),
          if (!hasRealName(user.name))
            Text(
              isPartnerMode ? 'Set it in Business Profile below' : 'Set it in Rider Details below',
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodySmall,
            ),
          if (displayableEmail(user.email) case final email?)
            Text(
              email,
              textAlign: TextAlign.center,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: Theme.of(context).textTheme.bodyMedium,
            ),
          const SizedBox(height: 24),
          _PhoneField(initialPhone: user.phone),
          const SizedBox(height: 24),
          _ProfileTile(
            icon: Icons.notifications_none,
            label: 'Notifications',
            badgeCount: unreadNotifications,
            onTap: () => context.pushGuarded('/notifications'),
          ),
          const _PushNotificationsTile(),
          if (isPartnerMode) ...const [_PartnerProfileSection()] else ...const [_RiderProfileSection()],
          _ProfileTile(icon: Icons.chat_bubble_outline, label: 'Messages', onTap: () => context.pushGuarded('/messages')),
          _ProfileTile(icon: Icons.card_giftcard, label: 'Referrals', onTap: () => context.pushGuarded('/referrals')),
          const _LegalDocumentsSection(),
          const SizedBox(height: 24),
          const _SignOutButton(),
          const SizedBox(height: 12),
          const _DeleteAccountButton(),
          const SizedBox(height: 16),
          const _AppVersionFooter(),
        ],
      ),
    );
  }
}

/// So a build can be identified from inside the running app itself — `flutter --release`
/// installs and Play Store updates don't otherwise expose this anywhere the user can see.
/// `PackageInfo` reads it straight from the platform (App Info on Android), not `pubspec.yaml`
/// at runtime, so it always matches the actual installed build.
class _AppVersionFooter extends StatelessWidget {
  const _AppVersionFooter();

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<PackageInfo>(
      future: PackageInfo.fromPlatform(),
      builder: (context, snapshot) {
        final info = snapshot.data;
        final label = info == null ? '' : 'Version ${info.version} (build ${info.buildNumber})';
        return Center(
          child: Text(
            label,
            style: Theme.of(context).textTheme.bodySmall?.copyWith(color: Theme.of(context).colorScheme.outline),
          ),
        );
      },
    );
  }
}

/// Non-critical cleanup (push-token unregister) is fired-and-forgotten by
/// `AuthController.signOut()` itself, so the only await left on this button's critical path is
/// the sign-out call — this busy state is just feedback while that runs.
class _SignOutButton extends ConsumerStatefulWidget {
  const _SignOutButton();

  @override
  ConsumerState<_SignOutButton> createState() => _SignOutButtonState();
}

class _SignOutButtonState extends ConsumerState<_SignOutButton> {
  bool _busy = false;

  Future<void> _handleSignOut() async {
    setState(() => _busy = true);
    await ref.read(authControllerProvider.notifier).signOut();
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    return OutlinedButton.icon(
      onPressed: _busy ? null : _handleSignOut,
      icon: _busy
          ? const SizedBox(height: 16, width: 16, child: CircularProgressIndicator(strokeWidth: 2))
          : const Icon(Icons.logout),
      label: Text(_busy ? 'Signing out…' : 'Sign out'),
    );
  }
}

/// ADR-072 — "Delete Account" entry point (both account types). Blocked server-side
/// (`POST /api/user/delete-account`) while a Rider or Service Provider Razorpay Subscription is
/// still actively auto-renewing — the user must cancel auto-renewal first; their membership stays
/// usable until the already-paid period ends either way, this only blocks *deletion*. Once
/// allowed, deletion is real and irreversible: the account is hard-deleted if it has no history
/// other records depend on, or anonymized in place (PII stripped, banned) otherwise.
class _DeleteAccountButton extends ConsumerStatefulWidget {
  const _DeleteAccountButton();

  @override
  ConsumerState<_DeleteAccountButton> createState() => _DeleteAccountButtonState();
}

class _DeleteAccountButtonState extends ConsumerState<_DeleteAccountButton> {
  bool _busy = false;

  Future<void> _handleDelete() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Account'),
        content: const Text(
          'This permanently deletes your BIKIE account and cannot be undone. If you have history '
          'on the platform (bookings, reviews, organized rides), your data is anonymized instead '
          'of fully erased.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: TextButton.styleFrom(foregroundColor: Theme.of(ctx).colorScheme.error),
            child: const Text('Delete Account'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;

    setState(() => _busy = true);
    try {
      await ref.read(accountRepositoryProvider).deleteAccount();
      await ref.read(authControllerProvider.notifier).signOut();
    } on ApiException catch (e) {
      if (mounted) showAppToast(context, e.message, variant: AppToastVariant.error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final error = Theme.of(context).colorScheme.error;
    return OutlinedButton.icon(
      onPressed: _busy ? null : _handleDelete,
      style: OutlinedButton.styleFrom(foregroundColor: error, side: BorderSide(color: error)),
      icon: _busy
          ? const SizedBox(height: 16, width: 16, child: CircularProgressIndicator(strokeWidth: 2))
          : const Icon(Icons.delete_outline),
      label: Text(_busy ? 'Please wait…' : 'Delete Account'),
    );
  }
}

/// The Rider-specific tiles, shown whenever the account's `accountType` is RIDER.
class _RiderProfileSection extends ConsumerWidget {
  const _RiderProfileSection();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final needsCompletion = ref.watch(profileCompletionReminderProvider).valueOrNull ?? false;
    return Column(
      children: [
        _ProfileTile(
          icon: Icons.badge_outlined,
          label: 'Rider Details',
          subtitle: needsCompletion ? 'Finish your profile — it makes your SOS alerts far more useful' : null,
          onTap: () => context.pushGuarded('/onboarding'),
        ),
        _ProfileTile(
          icon: Icons.storefront_outlined,
          label: 'Service Providers',
          onTap: () => context.pushGuarded('/partners'),
        ),
        _ProfileTile(icon: Icons.favorite_border, label: 'Wishlist', onTap: () => context.pushGuarded('/wishlist')),
        _ProfileTile(
          icon: Icons.landscape_outlined,
          label: 'Destinations',
          onTap: () => context.pushGuarded('/destinations'),
        ),
        _ProfileTile(
          icon: Icons.workspace_premium_outlined,
          label: 'Membership',
          onTap: () => context.pushGuarded('/membership'),
        ),
        _ProfileTile(
          icon: Icons.support_agent_outlined,
          label: 'Customer Support',
          subtitle: 'Request an account type change',
          onTap: () => context.pushGuarded('/account-type-request'),
        ),
      ],
    );
  }
}

/// Mirrors the web's `/partner/settings` (`PartnerSettingsForm.tsx`) from the Profile tab: a
/// Business Profile tile (verification badge, opens the same business-details form onboarding
/// uses, pre-filled for editing) plus the Available/Offline toggle already surfaced persistently
/// in `PartnerAvailabilityBanner` above every partner screen — not duplicated here, just linked.
class _PartnerProfileSection extends ConsumerStatefulWidget {
  const _PartnerProfileSection();

  @override
  ConsumerState<_PartnerProfileSection> createState() => _PartnerProfileSectionState();
}

class _PartnerProfileSectionState extends ConsumerState<_PartnerProfileSection> {
  bool _loading = false;

  Future<void> _openBusinessProfile() async {
    // No Partner row yet (freshly-approved Account Type Change Request, or an abandoned signup
    // onboarding) — `getProfile()` hits the capability-gated `/api/partner/profile`, which 403s
    // with "requires an active Service Provider profile" for exactly this case. Skip the network
    // call entirely and go straight to the (empty) creation form instead of surfacing that error.
    final partnerStatus = ref.read(authControllerProvider).user?.partnerStatus;
    if (partnerStatus == null) {
      await context.pushGuarded('/partner-onboarding');
      ref.invalidate(partnerProfileSummaryProvider);
      return;
    }

    setState(() => _loading = true);
    try {
      final profile = await ref.read(partnerProfileRepositoryProvider).getProfile();
      if (mounted) {
        await context.pushGuarded('/partner-onboarding', extra: profile);
        ref.invalidate(partnerProfileSummaryProvider);
      }
    } on ApiException catch (e) {
      if (mounted) {
        showAppToast(context, e.message, variant: AppToastVariant.error);
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final profileAsync = ref.watch(partnerProfileSummaryProvider);

    return Column(
      children: [
        _ProfileTile(
          icon: Icons.storefront_outlined,
          label: 'Business Profile',
          subtitle: _loading
              ? 'Loading…'
              : profileAsync.when(
                  // FINAL PRODUCT MODEL — verification status is a separate, optional trust
                  // layer: only an APPROVED profile is "Verified", only a submitted one is
                  // "Verification pending"; everything else is plainly "Unverified" (and still
                  // fully operational).
                  data: (p) {
                    if (p == null) return null;
                    switch (p.verificationStatus) {
                      case 'APPROVED':
                        return '✓ Verified';
                      case 'PENDING_VERIFICATION':
                        return 'Verification pending';
                      default:
                        return 'Not yet verified — all features available';
                    }
                  },
                  loading: () => null,
                  error: (_, __) => null,
                ),
          onTap: _loading ? () {} : _openBusinessProfile,
        ),
        if (profileAsync.valueOrNull case final p? when p.ratingCount > 0)
          _ProfileTile(
            icon: Icons.star_outline,
            label: 'Service Reviews',
            subtitle: '⭐ ${p.ratingAvg.toStringAsFixed(1)} (${p.ratingCount})',
            onTap: () => context.pushGuarded('/partner/reviews'),
          ),
        _ProfileTile(
          icon: Icons.workspace_premium_outlined,
          label: 'Membership',
          onTap: () => context.pushGuarded('/partner-membership'),
        ),
        _ProfileTile(
          icon: Icons.support_agent_outlined,
          label: 'Customer Support',
          subtitle: 'Request an account type change',
          onTap: () => context.pushGuarded('/account-type-request'),
        ),
      ],
    );
  }
}

/// Push notification permission status + the way to fix it (Android). SOS alerts depend on this,
/// so it stays visible in Profile rather than only being offered once.
class _PushNotificationsTile extends ConsumerWidget {
  const _PushNotificationsTile();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(notificationPermissionProvider);
    if (state == null || state == NotificationPermissionState.unsupported) return const SizedBox.shrink();

    final granted = state == NotificationPermissionState.granted;
    return _ProfileTile(
      icon: granted ? Icons.notifications_active_outlined : Icons.notifications_off_outlined,
      label: 'Push notifications',
      subtitle: switch (state) {
        NotificationPermissionState.granted => 'On',
        NotificationPermissionState.canRequest => "Off — you won't get SOS alerts. Tap to turn on.",
        _ => "Off in phone settings — you won't get SOS alerts. Tap to fix.",
      },
      onTap: () => granted
          ? ref.read(notificationPermissionProvider.notifier).openSystemSettings()
          : showNotificationPermissionPrompt(context),
    );
  }
}

/// Play Store / App Store both expect the Privacy Policy (and terms) to be reachable from inside
/// the app, not only at signup. Shows each currently published legal document (same source as the
/// signup consent checkbox, `GET /api/legal/current`) in the same full-text sheet.
class _LegalDocumentsSection extends ConsumerWidget {
  const _LegalDocumentsSection();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final documents = ref.watch(currentLegalDocumentsProvider);
    return documents.when(
      data: (current) => Column(
        children: [
          for (final document in current.documents)
            _ProfileTile(
              icon: Icons.description_outlined,
              label: document.title,
              onTap: () => showLegalDocumentSheet(context, document),
            ),
        ],
      ),
      loading: () => const _ProfileTile(icon: Icons.description_outlined, label: 'Privacy Policy & Terms', onTap: _noop),
      error: (_, __) => _ProfileTile(
        icon: Icons.description_outlined,
        label: 'Privacy Policy & Terms',
        subtitle: "Couldn't load. Tap to retry.",
        onTap: () => ref.invalidate(currentLegalDocumentsProvider),
      ),
    );
  }
}

void _noop() {}

class _ProfileTile extends StatelessWidget {
  const _ProfileTile({required this.icon, required this.label, required this.onTap, this.badgeCount = 0, this.subtitle});

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final int badgeCount;
  final String? subtitle;

  @override
  Widget build(BuildContext context) {
    return ListTile(
      leading: Icon(icon),
      title: Text(label),
      subtitle: subtitle != null ? Text(subtitle!) : null,
      trailing: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (badgeCount > 0)
            Container(
              margin: const EdgeInsets.only(right: 6),
              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.primary,
                borderRadius: BorderRadius.circular(999),
              ),
              child: Text('$badgeCount', style: const TextStyle(fontSize: 11, color: Colors.white)),
            ),
          const Icon(Icons.chevron_right),
        ],
      ),
      onTap: onTap,
    );
  }
}

class _PhoneField extends ConsumerStatefulWidget {
  const _PhoneField({this.initialPhone});

  final String? initialPhone;

  @override
  ConsumerState<_PhoneField> createState() => _PhoneFieldState();
}

class _PhoneFieldState extends ConsumerState<_PhoneField> {
  late final _controller = TextEditingController(text: widget.initialPhone);
  bool _isSaving = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => _isSaving = true);
    try {
      await ref.read(profileRepositoryProvider).updatePhone(_controller.text.trim());
      if (mounted) {
        showAppToast(context, 'Profile updated successfully', variant: AppToastVariant.success);
      }
    } on ApiException catch (e) {
      if (mounted) {
        showAppToast(context, e.message, variant: AppToastVariant.error);
      }
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: TextField(
            controller: _controller,
            keyboardType: TextInputType.phone,
            decoration: const InputDecoration(labelText: 'Phone number'),
          ),
        ),
        const SizedBox(width: 8),
        IconButton(
          onPressed: _isSaving ? null : _save,
          icon: _isSaving
              ? const SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2))
              : const Icon(Icons.save_outlined),
        ),
      ],
    );
  }
}
