import 'package:flutter/material.dart';

/// ADR-120 — providers upload no photos. A listing shows the photo the server sends (its own,
/// from before ADR-120, or its model's one common photo) and otherwise its category's icon.
/// Mirrors the web's `bikeIcon` in BikeImage.tsx.
IconData bikeIconFor(String? categorySlug) => switch (categorySlug) {
      'scooter' => Icons.moped,
      'electric' => Icons.electric_moped,
      _ => Icons.two_wheeler,
    };
