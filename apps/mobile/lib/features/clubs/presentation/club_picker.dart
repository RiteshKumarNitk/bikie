import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/widgets/app_toast.dart';
import '../data/club_repository.dart';

/// How many clubs are listed at once; a search narrows the rest.
const kClubPickerLimit = 8;

/// Shown under "Club member" in Rider Details: the riding clubs already on BIKIE, with search and
/// a Join button, so a Rider joins an existing club instead of only typing a name. Joining (or
/// tapping a club they're already in) hands the club's name back through [onClubSelected], which
/// fills the form's "Club name" field.
class ClubPicker extends ConsumerStatefulWidget {
  const ClubPicker({super.key, required this.selectedClubName, required this.onClubSelected, this.enabled = true});

  final String selectedClubName;
  final ValueChanged<String> onClubSelected;
  final bool enabled;

  @override
  ConsumerState<ClubPicker> createState() => _ClubPickerState();
}

class _ClubPickerState extends ConsumerState<ClubPicker> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _query = '';
  String? _joiningId;

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  void _onSearchChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () {
      if (mounted) setState(() => _query = value.trim());
    });
  }

  Future<void> _join(Club club) async {
    setState(() => _joiningId = club.id);
    try {
      final status = await ref.read(clubRepositoryProvider).join(club.id);
      ref.invalidate(myClubsProvider);
      if (!mounted) return;
      if (status == ClubMembershipStatus.member) {
        widget.onClubSelected(club.name);
        showAppToast(context, 'You joined ${club.name}', variant: AppToastVariant.success);
      } else {
        showAppToast(context, 'Request sent to ${club.name}', variant: AppToastVariant.info);
      }
    } on ApiException catch (e) {
      if (mounted) showAppToast(context, e.message, variant: AppToastVariant.error);
    } finally {
      if (mounted) setState(() => _joiningId = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final clubs = ref.watch(clubSearchProvider(_query));
    final mine = ref.watch(myClubsProvider).valueOrNull ?? const <String, ClubMembershipStatus>{};

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Clubs on BIKIE', style: theme.textTheme.labelLarge),
        const SizedBox(height: 8),
        TextField(
          controller: _search,
          enabled: widget.enabled,
          onChanged: _onSearchChanged,
          textInputAction: TextInputAction.search,
          decoration: const InputDecoration(
            isDense: true,
            prefixIcon: Icon(Icons.search),
            hintText: 'Search clubs by name or city',
          ),
        ),
        const SizedBox(height: 8),
        clubs.when(
          loading: () => const Padding(
            padding: EdgeInsets.all(12),
            child: Center(child: SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2))),
          ),
          error: (_, __) => TextButton.icon(
            onPressed: () => ref.invalidate(clubSearchProvider(_query)),
            icon: const Icon(Icons.refresh),
            label: const Text("Couldn't load clubs. Tap to retry."),
          ),
          data: (list) {
            if (list.isEmpty) {
              return Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Text(
                  _query.isEmpty
                      ? 'No clubs on BIKIE yet. Type your club’s name below.'
                      : 'No club matches “$_query”. Type your club’s name below.',
                  style: theme.textTheme.bodySmall,
                ),
              );
            }
            // Clubs the Rider is already in come first.
            final sorted = [...list]..sort((a, b) {
                final am = mine.containsKey(a.id) ? 0 : 1;
                final bm = mine.containsKey(b.id) ? 0 : 1;
                if (am != bm) return am - bm;
                return b.memberCount.compareTo(a.memberCount);
              });
            final shown = sorted.take(kClubPickerLimit).toList();
            return Column(
              children: [
                for (final club in shown)
                  _ClubTile(
                    club: club,
                    status: mine[club.id],
                    selected: widget.selectedClubName.trim().toLowerCase() == club.name.toLowerCase(),
                    joining: _joiningId == club.id,
                    enabled: widget.enabled && _joiningId == null,
                    onJoin: () => _join(club),
                    onSelect: () => widget.onClubSelected(club.name),
                  ),
                if (sorted.length > shown.length)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      'Showing ${shown.length} of ${sorted.length} clubs — search to find yours.',
                      style: theme.textTheme.bodySmall,
                    ),
                  ),
              ],
            );
          },
        ),
      ],
    );
  }
}

class _ClubTile extends StatelessWidget {
  const _ClubTile({
    required this.club,
    required this.status,
    required this.selected,
    required this.joining,
    required this.enabled,
    required this.onJoin,
    required this.onSelect,
  });

  final Club club;
  final ClubMembershipStatus? status;
  final bool selected;
  final bool joining;
  final bool enabled;
  final VoidCallback onJoin;
  final VoidCallback onSelect;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final details = [
      if (club.city != null && club.city!.isNotEmpty) club.city!,
      '${club.memberCount} ${club.memberCount == 1 ? 'member' : 'members'}',
    ].join(' · ');

    final Widget trailing;
    if (status == ClubMembershipStatus.member) {
      trailing = selected
          ? Icon(Icons.check_circle, color: theme.colorScheme.primary)
          : TextButton(onPressed: enabled ? onSelect : null, child: const Text('Select'));
    } else if (status == ClubMembershipStatus.requested) {
      trailing = Text('Requested', style: theme.textTheme.labelMedium?.copyWith(color: theme.hintColor));
    } else if (joining) {
      trailing = const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2));
    } else {
      trailing = FilledButton.tonal(onPressed: enabled ? onJoin : null, child: const Text('Join'));
    }

    return ListTile(
      contentPadding: EdgeInsets.zero,
      dense: true,
      leading: CircleAvatar(
        radius: 18,
        foregroundImage: club.imageUrl.isNotEmpty ? NetworkImage(club.imageUrl) : null,
        child: Text(club.name[0].toUpperCase()),
      ),
      title: Text(club.name, maxLines: 1, overflow: TextOverflow.ellipsis),
      subtitle: Text(details),
      trailing: trailing,
      onTap: status == ClubMembershipStatus.member && enabled ? onSelect : null,
    );
  }
}
