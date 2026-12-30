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

/// ADR-119 — handing a confirmed bike to the rider. The rider reads out the 4-digit pickup code
/// from their app; the shop checks the original licence and records odometer, fuel and the deposit
/// taken. No photos (ADR-120). Pops `true` when the bike is handed over.
class BookingHandoverScreen extends ConsumerStatefulWidget {
  const BookingHandoverScreen({super.key, required this.booking});

  final PartnerBooking booking;

  @override
  ConsumerState<BookingHandoverScreen> createState() => _BookingHandoverScreenState();
}

class _BookingHandoverScreenState extends ConsumerState<BookingHandoverScreen> {
  final _otp = TextEditingController();
  final _licence = TextEditingController();
  final _odometer = TextEditingController();
  late final TextEditingController _deposit =
      TextEditingController(text: (widget.booking.securityDeposit ?? 0).toStringAsFixed(0));
  final _note = TextEditingController();
  String? _fuel;
  bool _busy = false;
  String? _otpError;

  @override
  void dispose() {
    _otp.dispose();
    _licence.dispose();
    _odometer.dispose();
    _deposit.dispose();
    _note.dispose();
    super.dispose();
  }

  bool get _ready =>
      RegExp(r'^\d{4}$').hasMatch(_otp.text) &&
      _licence.text.trim().length >= 5 &&
      int.tryParse(_odometer.text) != null &&
      double.tryParse(_deposit.text) != null &&
      _fuel != null;

  Future<void> _submit() async {
    setState(() {
      _busy = true;
      _otpError = null;
    });
    try {
      await ref.read(partnerFleetRepositoryProvider).handOver(
            widget.booking.id,
            otp: _otp.text,
            licenceNumber: _licence.text.trim(),
            odometerKm: int.parse(_odometer.text),
            fuelLevel: _fuel!,
            depositCollected: double.parse(_deposit.text),
            note: _note.text,
          );
      if (mounted) Navigator.of(context).pop(true);
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.errorCode == 'WRONG_OTP' || e.errorCode == 'OTP_LOCKED' || e.errorCode == 'OTP_NOT_READY') {
        setState(() => _otpError = e.message);
      } else {
        showAppToast(context, e.message, variant: AppToastVariant.error);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final b = widget.booking;
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Hand over bike')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text('${b.bikeName} · ${b.renterName}', style: theme.textTheme.titleMedium),
          Text('Return by ${_when.format(b.endDate)}', style: theme.textTheme.bodySmall),
          const SizedBox(height: 16),
          TextField(
            key: const Key('handover-otp'),
            controller: _otp,
            keyboardType: TextInputType.number,
            maxLength: 4,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            onChanged: (_) => setState(() => _otpError = null),
            decoration: InputDecoration(
              labelText: "Rider's pickup code",
              helperText: 'The rider sees it on their booking in the BIKIE app',
              errorText: _otpError,
              errorMaxLines: 3,
            ),
          ),
          const SizedBox(height: 8),
          TextField(
            key: const Key('handover-licence'),
            controller: _licence,
            textCapitalization: TextCapitalization.characters,
            maxLength: 20,
            onChanged: (_) => setState(() {}),
            decoration: const InputDecoration(
              labelText: 'Driving licence number',
              helperText: 'Check the original licence before handing over',
            ),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: TextField(
                  key: const Key('handover-odometer'),
                  controller: _odometer,
                  keyboardType: TextInputType.number,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  onChanged: (_) => setState(() {}),
                  decoration: const InputDecoration(labelText: 'Odometer (km)'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: TextField(
                  key: const Key('handover-deposit'),
                  controller: _deposit,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  onChanged: (_) => setState(() {}),
                  decoration: const InputDecoration(labelText: 'Deposit taken (₹)'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          FuelLevelPicker(value: _fuel, onChanged: (v) => setState(() => _fuel = v)),
          const SizedBox(height: 16),
          TextField(
            key: const Key('handover-note'),
            controller: _note,
            maxLength: 300,
            decoration: const InputDecoration(labelText: 'Note (scratches, accessories given…)'),
          ),
          const SizedBox(height: 16),
          FilledButton(
            key: const Key('handover-submit'),
            onPressed: _busy || !_ready ? null : _submit,
            child: _busy
                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : const Text('Hand over bike'),
          ),
        ],
      ),
    );
  }
}
