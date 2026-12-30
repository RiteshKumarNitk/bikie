import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/widgets/app_toast.dart';
import '../data/partner_fleet_models.dart';
import '../data/partner_fleet_repository.dart';
import 'inspection_form_widgets.dart';

final _when = DateFormat('d MMM, h:mm a');

String _rupees(double v) => '₹${v.toStringAsFixed(v == v.roundToDouble() ? 0 : 2)}';
String _field(double v) => v.toStringAsFixed(v == v.roundToDouble() ? 0 : 2);

/// "2 h 15 min", "45 min".
String _duration(Duration d) {
  final h = d.inHours;
  final m = d.inMinutes.remainder(60);
  if (h == 0) return '$m min';
  return m == 0 ? '$h h' : '$h h $m min';
}

/// ADR-119 (revised by ADR-120) — taking the bike back. No photos and no automatic charges: the
/// shop sees how late the bike is and how far it went against the rules the rider agreed to, and
/// enters one extra cost (with what it is for) if it wants to charge anything. The deposit
/// returned defaults to deposit held minus that cost. Pops `true` when done.
class BookingReturnScreen extends ConsumerStatefulWidget {
  const BookingReturnScreen({super.key, required this.booking, this.now});

  final PartnerBooking booking;

  /// Test hook; defaults to the device clock.
  final DateTime Function()? now;

  @override
  ConsumerState<BookingReturnScreen> createState() => _BookingReturnScreenState();
}

class _BookingReturnScreenState extends ConsumerState<BookingReturnScreen> {
  final _odometer = TextEditingController();
  final _extra = TextEditingController();
  final _extraNote = TextEditingController();
  late final TextEditingController _deposit = TextEditingController(text: _field(_depositHeld));
  final _note = TextEditingController();
  String? _fuel;
  bool _busy = false;
  bool _depositEdited = false;

  @override
  void dispose() {
    for (final c in [_odometer, _extra, _extraNote, _deposit, _note]) {
      c.dispose();
    }
    super.dispose();
  }

  PartnerBooking get _b => widget.booking;
  double get _depositHeld => _b.depositCollected ?? _b.securityDeposit ?? 0;
  double _amount(TextEditingController c) => double.tryParse(c.text) ?? 0;
  double get _extraCost => _amount(_extra);

  void _syncDeposit() {
    if (_depositEdited) return;
    final left = _depositHeld - _extraCost;
    _deposit.text = _field(left < 0 ? 0 : left);
  }

  String? get _odometerError {
    final km = int.tryParse(_odometer.text);
    final start = _b.handoverOdometerKm;
    if (km != null && start != null && km < start) return 'Lower than at handover ($start km)';
    return null;
  }

  /// How late the bike is right now, or null when it is on time.
  Duration? get _late {
    final late = (widget.now ?? DateTime.now)().difference(_b.endDate);
    return late.inMinutes > 0 ? late : null;
  }

  /// Km driven since handover, once the shop typed the odometer.
  int? get _driven {
    final km = int.tryParse(_odometer.text);
    final start = _b.handoverOdometerKm;
    return km == null || start == null || km < start ? null : km - start;
  }

  int? get _allowedKm {
    final limit = _b.kmLimitPerDay;
    final days = _b.rentalDays;
    return limit == null || days == null ? null : limit * days;
  }

  bool get _ready =>
      int.tryParse(_odometer.text) != null &&
      _odometerError == null &&
      _fuel != null &&
      (_extraCost == 0 || _extraNote.text.trim().isNotEmpty) &&
      double.tryParse(_deposit.text) != null &&
      _amount(_deposit) <= _depositHeld;

  Future<void> _submit() async {
    setState(() => _busy = true);
    try {
      await ref.read(partnerFleetRepositoryProvider).returnBike(
            _b.id,
            odometerKm: int.parse(_odometer.text),
            fuelLevel: _fuel!,
            extraCharge: _extraCost > 0 ? _extraCost : null,
            extraChargeNote: _extraNote.text,
            depositReturned: double.tryParse(_deposit.text),
            note: _note.text,
          );
      if (mounted) Navigator.of(context).pop(true);
    } on ApiException catch (e) {
      if (mounted) showAppToast(context, e.message, variant: AppToastVariant.error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final late = _late;
    final driven = _driven;
    final allowed = _allowedKm;
    final rates = [
      if (_b.lateChargePerHour != null) '${_rupees(_b.lateChargePerHour!)}/hour late',
      if (_b.kmLimitPerDay != null) '${_b.kmLimitPerDay} km/day',
      if (_b.extraKmRate != null) '${_rupees(_b.extraKmRate!)}/km over the limit',
    ];
    final finalBill = _b.totalPrice + _extraCost;
    return Scaffold(
      appBar: AppBar(title: const Text('Take back bike')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text('${_b.bikeName} · ${_b.renterName}', style: theme.textTheme.titleMedium),
          Text('Due back ${_when.format(_b.endDate)}', style: theme.textTheme.bodySmall),
          Text(
            key: const Key('return-late'),
            late == null ? 'On time' : 'Late by ${_duration(late)}',
            style: theme.textTheme.bodySmall?.copyWith(color: late == null ? null : theme.colorScheme.error),
          ),
          if (_b.handoverOdometerKm != null)
            Text('Odometer at handover: ${_b.handoverOdometerKm} km', style: theme.textTheme.bodySmall),
          Text('Deposit held: ${_rupees(_depositHeld)}', style: theme.textTheme.bodySmall),
          const SizedBox(height: 16),
          TextField(
            key: const Key('return-odometer'),
            controller: _odometer,
            keyboardType: TextInputType.number,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(
              labelText: 'Odometer now (km)',
              errorText: _odometerError,
              helperText: driven == null ? null : '$driven km driven${allowed == null ? '' : ' of $allowed km allowed'}',
            ),
          ),
          const SizedBox(height: 16),
          FuelLevelPicker(value: _fuel, onChanged: (v) => setState(() => _fuel = v)),
          const SizedBox(height: 16),
          Text('Extra cost (optional)', style: theme.textTheme.titleSmall),
          if (rates.isNotEmpty)
            Text(
              key: const Key('return-rates'),
              'Agreed at booking: ${rates.join(' · ')}',
              style: theme.textTheme.bodySmall,
            ),
          TextField(
            key: const Key('return-extra'),
            controller: _extra,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9.]'))],
            onChanged: (_) => setState(_syncDeposit),
            decoration: const InputDecoration(
              labelText: 'Extra cost',
              prefixText: '₹',
              helperText: 'Late return, extra km, damage, fuel… leave empty if none',
              helperMaxLines: 2,
            ),
          ),
          if (_extraCost > 0)
            TextField(
              key: const Key('return-extra-note'),
              controller: _extraNote,
              maxLength: 300,
              onChanged: (_) => setState(() {}),
              decoration: const InputDecoration(labelText: 'What is the extra cost for?'),
            ),
          const SizedBox(height: 8),
          TextField(
            key: const Key('return-deposit'),
            controller: _deposit,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9.]'))],
            onChanged: (_) => setState(() => _depositEdited = true),
            decoration: InputDecoration(
              labelText: 'Deposit returned',
              prefixText: '₹',
              helperText: _amount(_deposit) > _depositHeld ? "Can't be more than ${_rupees(_depositHeld)}" : null,
            ),
          ),
          const SizedBox(height: 8),
          TextField(
            key: const Key('return-note'),
            controller: _note,
            maxLength: 300,
            decoration: const InputDecoration(labelText: 'Note (optional)'),
          ),
          const SizedBox(height: 8),
          Card(
            key: const Key('return-summary'),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Rent ${_rupees(_b.totalPrice)} + extra ${_rupees(_extraCost)}', style: theme.textTheme.bodySmall),
                  Text('Final bill ${_rupees(finalBill)}', style: theme.textTheme.titleSmall),
                  Text('Give back ${_rupees(_amount(_deposit))} of the deposit', style: theme.textTheme.bodySmall),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          FilledButton(
            key: const Key('return-submit'),
            onPressed: _busy || !_ready ? null : _submit,
            child: _busy
                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : const Text('Complete return'),
          ),
        ],
      ),
    );
  }
}
