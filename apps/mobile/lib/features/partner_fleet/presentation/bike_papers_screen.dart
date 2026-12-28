import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/widgets/app_toast.dart';
import '../../../core/widgets/async_value_view.dart';
import '../data/partner_fleet_models.dart';
import '../data/partner_fleet_repository.dart';

/// ADR-116 — the papers uploaded for one bike.
final bikePapersProvider = FutureProvider.autoDispose.family<List<BikeDocument>, String>((ref, bikeId) {
  return ref.watch(partnerFleetRepositoryProvider).getDocuments(bikeId);
});

/// ADR-116 — RC, insurance, PUC and rental permit for one bike. Files are private: only the
/// owner and BIKIE admins can open them, through links that expire after a few minutes. Papers
/// aren't needed to publish, but once an uploaded insurance, PUC or permit expires, riders can't
/// see or book the bike until a new one is uploaded.
class BikePapersScreen extends ConsumerStatefulWidget {
  const BikePapersScreen({super.key, required this.bikeId, this.bikeName});

  final String bikeId;
  final String? bikeName;

  @override
  ConsumerState<BikePapersScreen> createState() => _BikePapersScreenState();
}

class _BikePapersScreenState extends ConsumerState<BikePapersScreen> {
  BikeDocumentType? _uploading;
  static final _day = DateFormat('d MMM yyyy');

  Future<void> _upload(BikeDocumentType type) async {
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.photo_camera_outlined),
              title: const Text('Take a photo'),
              onTap: () => Navigator.pop(ctx, ImageSource.camera),
            ),
            ListTile(
              leading: const Icon(Icons.photo_library_outlined),
              title: const Text('Choose from gallery'),
              onTap: () => Navigator.pop(ctx, ImageSource.gallery),
            ),
          ],
        ),
      ),
    );
    if (source == null || !mounted) return;
    final picked = await ImagePicker().pickImage(source: source, imageQuality: 85);
    if (picked == null || !mounted) return;

    DateTime? validTill;
    if (type.needsExpiry) {
      final today = DateUtils.dateOnly(DateTime.now());
      validTill = await showDatePicker(
        context: context,
        helpText: '${type.label}: valid till',
        initialDate: today.add(const Duration(days: 365)),
        firstDate: today.subtract(const Duration(days: 365)),
        lastDate: today.add(const Duration(days: 365 * 15)),
      );
      if (validTill == null || !mounted) return;
    }

    setState(() => _uploading = type);
    try {
      await ref
          .read(partnerFleetRepositoryProvider)
          .uploadDocument(widget.bikeId, type, File(picked.path), validTill: validTill);
      ref.invalidate(bikePapersProvider(widget.bikeId));
      if (mounted) showAppToast(context, '${type.label} saved', variant: AppToastVariant.success);
    } on ApiException catch (e) {
      if (mounted) showAppToast(context, e.message, variant: AppToastVariant.error);
    } finally {
      if (mounted) setState(() => _uploading = null);
    }
  }

  Future<void> _view(BikeDocument doc) async {
    final uri = Uri.tryParse(doc.viewUrl);
    if (uri == null || !await launchUrl(uri, mode: LaunchMode.externalApplication)) {
      if (mounted) showAppToast(context, "Couldn't open the file. Pull down to refresh and try again.");
    }
  }

  Future<void> _delete(BikeDocument doc) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Remove ${doc.type.label}?'),
        content: const Text('The file will be deleted from BIKIE.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Remove')),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    try {
      await ref.read(partnerFleetRepositoryProvider).deleteDocument(widget.bikeId, doc.type);
      ref.invalidate(bikePapersProvider(widget.bikeId));
    } on ApiException catch (e) {
      if (mounted) showAppToast(context, e.message, variant: AppToastVariant.error);
    }
  }

  @override
  Widget build(BuildContext context) {
    final papersAsync = ref.watch(bikePapersProvider(widget.bikeId));
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(widget.bikeName == null ? 'Papers' : 'Papers · ${widget.bikeName}')),
      body: RefreshIndicator(
        onRefresh: () async => ref.invalidate(bikePapersProvider(widget.bikeId)),
        child: AsyncValueView<List<BikeDocument>>(
          value: papersAsync,
          onRetry: () => ref.invalidate(bikePapersProvider(widget.bikeId)),
          data: (docs) => ListView(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
            children: [
              Text(
                'Only you and BIKIE can see these. If an insurance, PUC or permit you upload expires, '
                'riders can\'t see or book this bike until you upload a new one.',
                style: theme.textTheme.bodySmall,
              ),
              const SizedBox(height: 12),
              for (final type in BikeDocumentType.values)
                _PaperTile(
                  type: type,
                  doc: docs.where((d) => d.type == type).firstOrNull,
                  busy: _uploading == type,
                  formatDay: _day.format,
                  onUpload: _uploading == null ? () => _upload(type) : null,
                  onView: _view,
                  onDelete: _delete,
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PaperTile extends StatelessWidget {
  const _PaperTile({
    required this.type,
    required this.doc,
    required this.busy,
    required this.formatDay,
    required this.onUpload,
    required this.onView,
    required this.onDelete,
  });

  final BikeDocumentType type;
  final BikeDocument? doc;
  final bool busy;
  final String Function(DateTime) formatDay;
  final VoidCallback? onUpload;
  final ValueChanged<BikeDocument> onView;
  final ValueChanged<BikeDocument> onDelete;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final d = doc;
    final String status;
    final Color color;
    if (d == null) {
      status = 'Not added';
      color = scheme.outline;
    } else if (d.expired) {
      status = 'Expired on ${formatDay(d.validTill!)}. Riders can\'t book this bike.';
      color = scheme.error;
    } else if (d.validTill != null) {
      status = 'Valid till ${formatDay(d.validTill!)}';
      color = Colors.green.shade700;
    } else {
      status = 'Added';
      color = Colors.green.shade700;
    }
    return Card(
      key: Key('bike-paper-${type.wire}'),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 8, 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(type.label, style: Theme.of(context).textTheme.titleSmall),
            const SizedBox(height: 4),
            Text(status, style: TextStyle(color: color)),
            Row(
              children: [
                if (d != null) ...[
                  TextButton(onPressed: () => onView(d), child: const Text('View')),
                  TextButton(onPressed: () => onDelete(d), child: const Text('Remove')),
                ],
                const Spacer(),
                busy
                    ? const Padding(
                        padding: EdgeInsets.all(12),
                        child: SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)),
                      )
                    : TextButton.icon(
                        onPressed: onUpload,
                        icon: const Icon(Icons.upload_file_outlined),
                        label: Text(d == null ? 'Upload' : 'Replace'),
                      ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
