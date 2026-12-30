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
import '../../auth/domain/user_display.dart';
import '../data/profile_repository.dart';
import '../../../core/router/guarded_navigation.dart';

export '../../auth/domain/user_display.dart' show displayableEmail, hasRealName;

/// The registered mobile number in a readable form: `+919876543210` → `+91 98765 43210`.
/// Anything that isn't a 10-digit Indian mobile is shown as stored.
String formatProfilePhone(String phone) {
  final digits = phone.replaceAll(RegExp(r'[^0-9]'), '');
  final national = digits.length == 12 && digits.startsWith('91') ? digits.substring(2) : digits;
  if (national.length == 10) return '+91 ${national.substring(0, 5)} ${national.substring(5)}';
  return phone.trim();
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
    // The login number (Better Auth phone plugin). `user.phone` is a separate, optional contact
    // column that the session never carries, which is why the old field here was always blank.
    final registeredPhone = user.phoneNumber?.trim();
    final hasRegisteredPhone = registeredPhone != null && registeredPhone.isNotEmpty;

    return Scaffold(
      appBar: AppBar(title: const Text('Profile')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
        children: [
          _ProfileHeader(isPartner: isPartnerMode),
          if (!hasRegisteredPhone) ...[
            const SizedBox(height: 16),
            _PhoneField(initialPhone: user.phone),
          ],
          const _SectionHeader('Account'),
          if (isPartnerMode) const _PartnerProfileSection() else const _RiderProfileSection(),
          _ProfileTile(
            icon: Icons.receipt_long_outlined,
            label: 'Payment history',
            onTap: () => context.pushGuarded('/billing'),
          ),
          _SectionHeader(isPartnerMode ? 'More' : 'Explore'),
          if (!isPartnerMode) ...[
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
          ],
          _ProfileTile(icon: Icons.chat_bubble_outline, label: 'Messages', onTap: () => context.pushGuarded('/messages')),
          _ProfileTile(icon: Icons.card_giftcard, label: 'Referrals', onTap: () => context.pushGuarded('/referrals')),
          const _SectionHeader('Notifications'),
          _ProfileTile(
            icon: Icons.notifications_none,
            label: 'Notifications',
            badgeCount: unreadNotifications,
            onTap: () => context.pushGuarded('/notifications'),
          ),
          const _PushNotificationsTile(),
          const _SectionHeader('Help & legal'),
          _ProfileTile(
            icon: Icons.support_agent_outlined,
            label: 'Customer Support',
            subtitle: 'Request an account type change',
            onTap: () => context.pushGuarded('/account-type-request'),
          ),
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

/// Photo, name, registered mobile number and email, with one "Edit profile" action — Rider
/// Details for a Rider, the Business Profile form for a Service Provider.
class _ProfileHeader extends ConsumerWidget {
  const _ProfileHeader({required this.isPartner});

  final bool isPartner;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    if (user == null) return const SizedBox.shrink();
    final theme = Theme.of(context);
    final name = hasRealName(user.name) ? user.name.trim() : null;
    final image = user.image?.trim();
    final phone = user.phoneNumber?.trim();
    final email = displayableEmail(user.email);

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            CircleAvatar(
              radius: 40,
              // `foregroundImage` sits over the initial, so a photo that fails to load still
              // leaves the initial/icon visible instead of an empty circle.
              foregroundImage: image != null && image.isNotEmpty ? NetworkImage(image) : null,
              child: name != null
                  ? Text(name[0].toUpperCase(), style: const TextStyle(fontSize: 30))
                  : const Icon(Icons.person, size: 40),
            ),
            const SizedBox(height: 12),
            Text(
              name ?? 'Add your name',
              textAlign: TextAlign.center,
              style: theme.textTheme.titleLarge,
            ),
            if (phone != null && phone.isNotEmpty) ...[
              const SizedBox(height: 4),
              // Wrap, not Row: on a 320px phone with large text the number has to be able to move
              // to its own line instead of overflowing.
              Wrap(
                alignment: WrapAlignment.center,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 4,
                children: [
                  Icon(Icons.phone_iphone, size: 16, color: theme.hintColor),
                  Text(formatProfilePhone(phone), style: theme.textTheme.bodyMedium),
                  Icon(Icons.verified, size: 16, color: theme.colorScheme.primary),
                ],
              ),
            ],
            if (email != null) ...[
              const SizedBox(height: 2),
              Text(
                email,
                textAlign: TextAlign.center,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodySmall,
              ),
            ],
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: () => isPartner ? openBusinessProfile(context, ref) : context.pushGuarded('/onboarding'),
              icon: const Icon(Icons.edit_outlined, size: 18),
              label: Text(name == null ? 'Complete your profile' : 'Edit profile'),
            ),
          ],
        ),
      ),
    );
  }
}

class _SectionHeader extends StatelessWidget {
  const _SectionHeader(this.title);

  final String title;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 20, 4, 4),
      child: Text(
        title.toUpperCase(),
        style: Theme.of(context).textTheme.labelMedium?.copyWith(
              color: Theme.of(context).hintColor,
              fontWeight: FontWeight.w700,
              letterSpacing: 0.8,
            ),
      ),
    );
  }
}

/// Opens the Service Provider's business-details form, pre-filled. With no Partner row yet
/// (freshly approved Account Type Change Request, or abandoned signup onboarding), the
/// capability-gated `/api/partner/profile` would 403, so it goes straight to the empty form.
Future<void> openBusinessProfile(BuildContext context, WidgetRef ref) async {
  final partnerStatus = ref.read(authControllerProvider).user?.partnerStatus;
  if (partnerStatus == null) {
    await context.pushGuarded('/partner-onboarding');
    ref.invalidate(partnerProfileSummaryProvider);
    return;
  }
  try {
    final profile = await ref.read(partnerProfileRepositoryProvider).getProfile();
    if (!context.mounted) return;
    await context.pushGuarded('/partner-onboarding', extra: profile);
    ref.invalidate(partnerProfileSummaryProvider);
  } on ApiException catch (e) {
    if (context.mounted) showAppToast(context, e.message, variant: AppToastVariant.error);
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

/// The Rider's account tiles: profile details and membership.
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
          icon: Icons.workspace_premium_outlined,
          label: 'Membership',
          onTap: () => context.pushGuarded('/membership'),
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
    setState(() => _loading = true);
    try {
      await openBusinessProfile(context, ref);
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
            decoration: const InputDecoration(
              labelText: 'Contact number',
              helperText: 'No mobile number is linked to this account yet',
            ),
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
