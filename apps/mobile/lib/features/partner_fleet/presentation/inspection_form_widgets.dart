import 'package:flutter/material.dart';

import '../../bookings/data/booking_inspection.dart';

/// ADR-119 — shared pieces of the handover and return forms (no photos: ADR-120).

/// The five fuel-gauge positions as chips.
class FuelLevelPicker extends StatelessWidget {
  const FuelLevelPicker({super.key, required this.value, required this.onChanged});

  final String? value;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Fuel', style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 4),
        Wrap(
          spacing: 6,
          children: [
            for (final entry in fuelLevels.entries)
              ChoiceChip(
                key: Key('fuel-${entry.key}'),
                label: Text(entry.value),
                selected: value == entry.key,
                onSelected: (_) => onChanged(entry.key),
              ),
          ],
        ),
      ],
    );
  }
}
