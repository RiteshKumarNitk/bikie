import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/widgets/app_toast.dart';
import '../../bikes/data/bike_models.dart';
import '../data/booking_model.dart';
import '../data/booking_quote.dart';
import '../data/booking_repository.dart';
import '../domain/booking_calculator.dart';
import '../domain/booking_providers.dart';

/// Returns the created booking once the sheet closes after a successful submit, or `null` if the
/// Rider dismissed it without booking. The caller — not the sheet itself — handles post-close
/// navigation/toast, using its own long-lived context: popping the sheet and then immediately
/// pushing a new route from the sheet's own (about-to-be-disposed) context raced Flutter's
/// Navigator and crashed with `'!keyReservation.contains(key)': is not true`.
///
/// [initialPickup]/[initialReturn] prefill the dates the rider already searched with (ADR-117).
Future<BookingModel?> showCreateBookingSheet(
  BuildContext context,
  BikeDetail bike, {
  DateTime? initialPickup,
  DateTime? initialReturn,
}) {
  return showModalBottomSheet<BookingModel>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    // Scrolls instead of overflowing on short screens, landscape, or with the keyboard open.
    builder: (context) => ScaffoldMessenger(
      // The sheet lives in the root Navigator's overlay, above the page's own Scaffold — a
      // SnackBar raised via that outer ScaffoldMessenger renders behind the sheet and is
      // invisible while it's open (e.g. "This bike is already booked for the selected dates"
      // on submit failure looked like a silent no-op). This local Scaffold/ScaffoldMessenger
      // pair puts the SnackBar in the same overlay layer as the sheet, so it's actually seen.
      child: Builder(
        builder: (context) => Scaffold(
          backgroundColor: Colors.transparent,
          body: SingleChildScrollView(
            child: CreateBookingSheet(bike: bike, initialPickup: initialPickup, initialReturn: initialReturn),
          ),
        ),
      ),
    ),
  );
}

/// ADR-117 — pick pickup and return dates and times (days the bike is fully taken are greyed
/// out), see the server's own price (rent + refundable deposit, paid at the shop), tick the
/// licence box, and book. "Confirm" stays disabled while anything is wrong, with the reason shown.
class CreateBookingSheet extends ConsumerStatefulWidget {
  const CreateBookingSheet({super.key, required this.bike, this.initialPickup, this.initialReturn, this.now});

  final BikeDetail bike;
  final DateTime? initialPickup;
  final DateTime? initialReturn;

  /// Test hook; real use reads the clock.
  final DateTime Function()? now;

  @override
  ConsumerState<CreateBookingSheet> createState() => _CreateBookingSheetState();
}

class _CreateBookingSheetState extends ConsumerState<CreateBookingSheet> {
  static final _dayFmt = DateFormat('EEE d MMM');
  static final _dayTimeFmt = DateFormat('d MMM, h:mm a');

  DateTimeRange? _days;
  TimeOfDay _pickupTime = const TimeOfDay(hour: 10, minute: 0);
  TimeOfDay _returnTime = const TimeOfDay(hour: 10, minute: 0);
  bool _licence = false;
  final _cityController = TextEditingController();
  bool _isSubmitting = false;

  BookingQuote? _quote;
  bool _quoteLoading = false;
  String? _quoteError;
  int _quoteSeq = 0;

  DateTime _now() => widget.now?.call() ?? DateTime.now();

  @override
  void initState() {
    super.initState();
    _cityController.text = widget.bike.city;
    final p = widget.initialPickup;
    final r = widget.initialReturn;
    if (p != null && r != null && r.isAfter(p)) {
      _days = DateTimeRange(start: dayStart(p), end: dayStart(r));
      _pickupTime = TimeOfDay.fromDateTime(p);
      _returnTime = TimeOfDay.fromDateTime(r);
      WidgetsBinding.instance.addPostFrameCallback((_) => _refreshQuote());
    }
  }

  @override
  void dispose() {
    _cityController.dispose();
    super.dispose();
  }

  DateTime? get _start => _days == null ? null : _at(_days!.start, _pickupTime);
  DateTime? get _end => _days == null ? null : _at(_days!.end, _returnTime);

  static DateTime _at(DateTime day, TimeOfDay t) => DateTime(day.year, day.month, day.day, t.hour, t.minute);

  /// What's wrong with the chosen window before even asking the server, or null.
  String? _localProblem(List<BusyRange> busy) {
    final start = _start;
    final end = _end;
    if (start == null || end == null) return null;
    if (start.isBefore(_now())) return 'That pickup time has passed. Pick a later time.';
    if (!end.isAfter(start)) return 'Return must be after pickup.';
    final clash = firstClash(start, end, busy);
    if (clash != null) {
      return 'Already booked from ${_dayTimeFmt.format(clash.start)} to ${_dayTimeFmt.format(clash.end)}. Pick other times.';
    }
    return null;
  }

  Future<void> _refreshQuote() async {
    final start = _start;
    final end = _end;
    final seq = ++_quoteSeq;
    if (start == null || end == null || !end.isAfter(start)) {
      setState(() {
        _quote = null;
        _quoteLoading = false;
        _quoteError = null;
      });
      return;
    }
    setState(() {
      _quoteLoading = true;
      _quoteError = null;
    });
    try {
      final quote = await ref.read(bookingRepositoryProvider).quote(
            bikeId: widget.bike.id,
            startDate: start,
            endDate: end,
          );
      if (!mounted || seq != _quoteSeq) return;
      setState(() {
        _quote = quote;
        _quoteLoading = false;
      });
    } on ApiException catch (e) {
      if (!mounted || seq != _quoteSeq) return;
      setState(() {
        _quote = null;
        _quoteLoading = false;
        _quoteError = e.message;
      });
    }
  }

  Future<void> _pickDays(List<BusyRange> busy) async {
    final today = dayStart(_now());
    final blocked = fullyBusyDays(busy, today, days: 370);
    final initial = _days != null &&
            isSelectableBookingDay(_days!.start, null, blocked) &&
            isSelectableBookingDay(_days!.end, _days!.start, blocked) &&
            !_days!.start.isBefore(today)
        ? _days
        : null;
    final range = await showDateRangePicker(
      context: context,
      firstDate: today,
      lastDate: today.add(const Duration(days: 365)),
      initialDateRange: initial,
      helpText: 'Pickup and return days',
      selectableDayPredicate: (day, start, end) =>
          isSelectableBookingDay(day, end == null ? start : null, blocked),
    );
    if (range == null || !mounted) return;
    setState(() => _days = range);
    await _refreshQuote();
  }

  Future<void> _pickTime({required bool pickup}) async {
    final picked = await showTimePicker(
      context: context,
      initialTime: pickup ? _pickupTime : _returnTime,
      helpText: pickup ? 'Pickup time' : 'Return time',
    );
    if (picked == null || !mounted) return;
    setState(() => pickup ? _pickupTime = picked : _returnTime = picked);
    await _refreshQuote();
  }

  Future<void> _submit() async {
    final start = _start;
    final end = _end;
    if (start == null || end == null) return;
    if (_cityController.text.trim().isEmpty) {
      showAppToast(context, 'Pickup city is required', variant: AppToastVariant.warning);
      return;
    }
    setState(() => _isSubmitting = true);
    try {
      final booking = await ref.read(myBookingsProvider.notifier).create(
            bikeId: widget.bike.id,
            startDate: start,
            endDate: end,
            pickupCity: _cityController.text.trim(),
            licenceConfirmed: true,
          );
      if (mounted) Navigator.of(context).pop(booking);
    } on ApiException catch (e) {
      if (mounted) {
        showAppToast(context, e.message, variant: AppToastVariant.error);
        // Someone may have just taken these dates: reload the calendar and the price.
        ref.invalidate(bikeAvailabilityProvider(widget.bike.slug));
        await _refreshQuote();
      }
    } finally {
      if (mounted) setState(() => _isSubmitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    final theme = Theme.of(context);
    final availability = ref.watch(bikeAvailabilityProvider(widget.bike.slug));
    final busy = availability.valueOrNull ?? const <BusyRange>[];
    final localProblem = _localProblem(busy);
    final quote = _quote;
    final serverProblem = quote != null && !quote.available ? quote.unavailableMessage : null;
    final problem = localProblem ?? serverProblem ?? _quoteError;
    final canConfirm = _days != null &&
        problem == null &&
        quote != null &&
        quote.available &&
        !_quoteLoading &&
        _licence &&
        !_isSubmitting;

    return Padding(
      padding: EdgeInsets.only(
        left: 20,
        right: 20,
        top: 20,
        // viewInsets.bottom covers the keyboard; padding.bottom covers the device's own system
        // nav bar / gesture inset — without it, "Confirm booking" sits under the nav bar on
        // phones with a 3-button bar or certain OEM gesture bars.
        bottom: media.viewInsets.bottom + media.padding.bottom + 20,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Book ${widget.bike.name}',
            style: theme.textTheme.titleLarge,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
          ),
          const SizedBox(height: 4),
          Text(
            widget.bike.instantBooking
                ? 'Instant booking · Pay at the shop'
                : 'The shop confirms within 2 hours · Pay at the shop',
            style: theme.textTheme.bodySmall,
          ),
          const SizedBox(height: 16),
          OutlinedButton.icon(
            key: const Key('booking-pick-days'),
            onPressed: () => _pickDays(busy),
            icon: const Icon(Icons.calendar_today_outlined),
            label: Text(
              _days == null
                  ? 'Select pickup & return days'
                  : '${_dayFmt.format(_days!.start)} → ${_dayFmt.format(_days!.end)}',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
          if (availability.hasError)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(
                "Couldn't load booked dates. We'll still check them when you book.",
                style: theme.textTheme.bodySmall,
              ),
            )
          else if (busy.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text('Greyed-out days are already booked.', style: theme.textTheme.bodySmall),
            ),
          if (_days != null) ...[
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    key: const Key('booking-pickup-time'),
                    onPressed: () => _pickTime(pickup: true),
                    icon: const Icon(Icons.schedule, size: 18),
                    label: Text('Pickup ${_pickupTime.format(context)}', overflow: TextOverflow.ellipsis),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: OutlinedButton.icon(
                    key: const Key('booking-return-time'),
                    onPressed: () => _pickTime(pickup: false),
                    icon: const Icon(Icons.schedule, size: 18),
                    label: Text('Return ${_returnTime.format(context)}', overflow: TextOverflow.ellipsis),
                  ),
                ),
              ],
            ),
          ],
          const SizedBox(height: 16),
          TextField(
            controller: _cityController,
            decoration: const InputDecoration(labelText: 'Pickup city'),
          ),
          if (problem != null) ...[
            const SizedBox(height: 12),
            Text(
              problem,
              key: const Key('booking-problem'),
              style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.error),
            ),
          ],
          if (_quoteLoading) ...[
            const SizedBox(height: 16),
            const Center(child: SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2))),
          ] else if (quote != null && quote.available && localProblem == null) ...[
            const SizedBox(height: 16),
            _PriceBreakdown(quote: quote),
          ],
          const SizedBox(height: 8),
          CheckboxListTile(
            key: const Key('booking-licence'),
            value: _licence,
            onChanged: (v) => setState(() => _licence = v ?? false),
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            title: const Text('I have a valid driving licence for this bike and will show it at pickup.'),
          ),
          const SizedBox(height: 12),
          ElevatedButton(
            key: const Key('booking-confirm'),
            onPressed: canConfirm ? _submit : null,
            child: _isSubmitting
                ? const SizedBox(
                    height: 20,
                    width: 20,
                    child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                  )
                : Text(widget.bike.instantBooking ? 'Confirm booking' : 'Request booking'),
          ),
        ],
      ),
    );
  }
}

class _PriceBreakdown extends StatelessWidget {
  const _PriceBreakdown({required this.quote});

  final BookingQuote quote;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    String rupees(double v) => '₹${v.toStringAsFixed(v == v.roundToDouble() ? 0 : 2)}';
    Widget line(String label, String value, {bool bold = false}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 2),
          child: Row(
            children: [
              Expanded(child: Text(label, style: bold ? theme.textTheme.titleSmall : theme.textTheme.bodyMedium)),
              Text(value, style: bold ? theme.textTheme.titleMedium : theme.textTheme.bodyMedium),
            ],
          ),
        );
    return Column(
      key: const Key('booking-price'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        line('${rupees(quote.dailyRate)} × ${quote.rentalDays} day${quote.rentalDays == 1 ? '' : 's'}', rupees(quote.rentalTotal)),
        line('Security deposit (refundable)', rupees(quote.securityDeposit)),
        const Divider(),
        line('Pay at the shop at pickup', rupees(quote.payableAtPickup), bold: true),
        if (quote.deliveryCharge != null)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(
              'Delivery available for ${rupees(quote.deliveryCharge!)}: arrange it with the shop.',
              style: theme.textTheme.bodySmall,
            ),
          ),
        if (quote.cancellationRule.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(quote.cancellationRule, style: theme.textTheme.bodySmall),
          ),
      ],
    );
  }
}
