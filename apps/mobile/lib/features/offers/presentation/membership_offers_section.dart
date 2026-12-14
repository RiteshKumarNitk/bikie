import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_toast.dart';
import '../data/offer_repository.dart';

/// ADR-103 — shown on the Rider and Service Provider membership screens while the user has no
/// active membership: the one free trial / launch offer they can claim (if any) and a
/// "Have a code?" box for promo and campaign codes. Free offers never ask for a card or UPI
/// mandate, and nothing is charged when they end. The server validates everything; the app only
/// sends the offer id or the typed code.
class MembershipOffersSection extends ConsumerStatefulWidget {
  const MembershipOffersSection({super.key, required this.onClaimed});

  /// Called after a successful claim so the screen can refresh its active-membership state.
  final VoidCallback onClaimed;

  @override
  ConsumerState<MembershipOffersSection> createState() => _MembershipOffersSectionState();
}

class _MembershipOffersSectionState extends ConsumerState<MembershipOffersSection> {
  final _codeController = TextEditingController();
  bool _showCode = false;
  bool _busy = false;

  @override
  void dispose() {
    _codeController.dispose();
    super.dispose();
  }

  Future<void> _run(Future<ClaimedOffer> Function() action) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final claimed = await action();
      ref.invalidate(availableOfferProvider);
      widget.onClaimed();
      if (mounted) {
        final until = DateFormat('d MMM yyyy').format(claimed.endDate.toLocal());
        showAppToast(context, 'Free membership active until $until', variant: AppToastVariant.success);
        _codeController.clear();
        setState(() => _showCode = false);
      }
    } on ApiException catch (e) {
      if (mounted) showAppToast(context, e.message, variant: AppToastVariant.error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final offer = ref.watch(availableOfferProvider).valueOrNull;
    final theme = Theme.of(context);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (offer != null) ...[
          const SizedBox(height: 16),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(Icons.card_giftcard, color: AppTheme.accentTextOf(context)),
                      const SizedBox(width: 8),
                      Expanded(child: Text(offer.name, style: theme.textTheme.titleMedium)),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Text(
                    '${offer.durationLabel} free membership. No card or UPI needed. '
                    'You will not be charged when it ends.',
                    style: theme.textTheme.bodyMedium,
                  ),
                  if (offer.description != null && offer.description!.isNotEmpty) ...[
                    const SizedBox(height: 6),
                    Text(offer.description!, style: theme.textTheme.bodySmall),
                  ],
                  if (offer.spotsLeft != null) ...[
                    const SizedBox(height: 6),
                    Text('${offer.spotsLeft} spots left', style: theme.textTheme.bodySmall),
                  ],
                  const SizedBox(height: 12),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: _busy ? null : () => _run(() => ref.read(offerRepositoryProvider).claim(offer.id)),
                      child: Text(offer.isTrial ? 'Start free trial' : 'Claim ${offer.durationLabel} free'),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
        const SizedBox(height: 8),
        if (!_showCode)
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: () => setState(() => _showCode = true),
              icon: const Icon(Icons.confirmation_number_outlined),
              label: const Text('Have a code?'),
            ),
          )
        else
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _codeController,
                    textCapitalization: TextCapitalization.characters,
                    autocorrect: false,
                    maxLength: 32,
                    decoration: const InputDecoration(labelText: 'Promo or campaign code', counterText: ''),
                    onSubmitted: (_) => _redeem(),
                  ),
                ),
                const SizedBox(width: 12),
                FilledButton(onPressed: _busy ? null : _redeem, child: const Text('Apply')),
              ],
            ),
          ),
      ],
    );
  }

  void _redeem() {
    final code = _codeController.text.trim();
    if (code.length < 3) {
      showAppToast(context, 'Please enter a valid code.', variant: AppToastVariant.error);
      return;
    }
    _run(() => ref.read(offerRepositoryProvider).redeemCode(code));
  }
}
