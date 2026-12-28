import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/widgets/app_toast.dart';
import '../../../core/widgets/async_value_view.dart';
import '../../../core/widgets/empty_state.dart';
import '../data/partner_fleet_models.dart';
import '../data/partner_fleet_repository.dart';

/// ADR-116 — the dates a bike can't be booked because its owner blocked them.
final bikeBlocksProvider = FutureProvider.autoDispose.family<List<BikeBlock>, String>((ref, bikeId) {
  return ref.watch(partnerFleetRepositoryProvider).getBlocks(bikeId);
});

/// ADR-116 — block whole days on one bike (service, personal use, a booking taken elsewhere).
/// Riders can't book those days. Days already covered by a booking can't be blocked.
class BikeBlocksScreen extends ConsumerStatefulWidget {
  const BikeBlocksScreen({super.key, required this.bikeId, this.bikeName});

  final String bikeId;
  final String? bikeName;

  @override
  ConsumerState<BikeBlocksScreen> createState() => _BikeBlocksScreenState();
}

class _BikeBlocksScreenState extends ConsumerState<BikeBlocksScreen> {
  bool _saving = false;
  static final _day = DateFormat('d MMM yyyy');

  String _range(BikeBlock b) {
    final first = _day.format(b.startDate);
    final last = _day.format(b.lastDay);
    return first == last ? first : '$first – $last';
  }

  Future<void> _add() async {
    final today = DateUtils.dateOnly(DateTime.now());
    final range = await showDateRangePicker(
      context: context,
      firstDate: today,
      lastDate: today.add(const Duration(days: 365)),
      helpText: 'Block dates',
      saveText: 'Next',
    );
    if (range == null || !mounted) return;
    final reason = await _askReason();
    if (reason == null || !mounted) return;

    setState(() => _saving = true);
    try {
      await ref.read(partnerFleetRepositoryProvider).addBlock(
            widget.bikeId,
            firstDay: range.start,
            lastDay: range.end,
            reason: reason,
          );
      ref.invalidate(bikeBlocksProvider(widget.bikeId));
      if (mounted) showAppToast(context, 'Dates blocked', variant: AppToastVariant.success);
    } on ApiException catch (e) {
      if (mounted) showAppToast(context, e.message, variant: AppToastVariant.error);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  /// Empty string means "no reason"; null means the owner cancelled.
  Future<String?> _askReason() {
    final controller = TextEditingController();
    return showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Why? (optional)'),
        content: TextField(
          controller: controller,
          maxLength: 200,
          decoration: const InputDecoration(hintText: 'e.g. Servicing'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, controller.text), child: const Text('Block')),
        ],
      ),
    ).whenComplete(controller.dispose);
  }

  Future<void> _remove(BikeBlock block) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Open these dates again?'),
        content: Text('Riders will be able to book ${_range(block)}.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep blocked')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Open dates')),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    try {
      await ref.read(partnerFleetRepositoryProvider).removeBlock(widget.bikeId, block.id);
      ref.invalidate(bikeBlocksProvider(widget.bikeId));
    } on ApiException catch (e) {
      if (mounted) showAppToast(context, e.message, variant: AppToastVariant.error);
    }
  }

  @override
  Widget build(BuildContext context) {
    final blocksAsync = ref.watch(bikeBlocksProvider(widget.bikeId));
    return Scaffold(
      appBar: AppBar(title: Text(widget.bikeName == null ? 'Blocked dates' : 'Blocked dates · ${widget.bikeName}')),
      floatingActionButton: FloatingActionButton.extended(
        key: const Key('bike-blocks-add'),
        onPressed: _saving ? null : _add,
        icon: _saving
            ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
            : const Icon(Icons.event_busy_outlined),
        label: const Text('Block dates'),
      ),
      body: RefreshIndicator(
        onRefresh: () async => ref.invalidate(bikeBlocksProvider(widget.bikeId)),
        child: AsyncValueView<List<BikeBlock>>(
          value: blocksAsync,
          onRetry: () => ref.invalidate(bikeBlocksProvider(widget.bikeId)),
          data: (blocks) {
            final upcoming = blocks.where((b) => b.endDate.isAfter(DateTime.now())).toList();
            if (upcoming.isEmpty) {
              return ListView(
                children: const [
                  SizedBox(height: 80),
                  EmptyState(
                    icon: Icons.event_available_outlined,
                    title: 'No blocked dates',
                    message: 'Block days when the bike is being serviced or you need it yourself.',
                  ),
                ],
              );
            }
            return ListView.separated(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
              itemCount: upcoming.length,
              separatorBuilder: (_, __) => const Divider(height: 1),
              itemBuilder: (context, i) {
                final block = upcoming[i];
                return ListTile(
                  leading: const Icon(Icons.event_busy_outlined),
                  title: Text(_range(block)),
                  subtitle: block.reason == null || block.reason!.isEmpty ? null : Text(block.reason!),
                  trailing: IconButton(
                    tooltip: 'Open these dates',
                    icon: const Icon(Icons.delete_outline),
                    onPressed: () => _remove(block),
                  ),
                );
              },
            );
          },
        ),
      ),
    );
  }
}
