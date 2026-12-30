import 'dart:async';
import 'dart:io' show Platform;

import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';

/// Why a one-shot location fix could not be read. Each value maps to one user-facing message and,
/// where the user can fix it themselves, an "Open Settings" action.
enum LocationFailure {
  /// Location Services are switched off for the whole device.
  servicesOff,

  /// The user dismissed the permission dialog; it can still be shown again.
  denied,

  /// Permission is permanently denied. On iOS a single "Don't Allow" already lands here, and the
  /// system dialog never appears again, so only the Settings app can turn it back on.
  blocked,

  /// Permission is fine, but no fix arrived in time (indoors, weak GPS) and no recent fix exists.
  timeout,

  /// Any other platform error.
  unavailable,
}

extension LocationFailureX on LocationFailure {
  /// Whether the Settings app is the only way out, so the UI should offer an "Open Settings" action.
  bool get needsSettings => this == LocationFailure.blocked || this == LocationFailure.servicesOff;

  String get message => switch (this) {
        LocationFailure.servicesOff => 'Location Services are turned off. Turn them on in Settings to continue.',
        LocationFailure.denied => 'Location permission is required. Please allow location access.',
        LocationFailure.blocked => 'Location access is turned off for BIKIE. Allow it in Settings to continue.',
        LocationFailure.timeout => "Couldn't get a GPS fix. Move to an open area and try again.",
        LocationFailure.unavailable => "Couldn't get your location. Please try again.",
      };
}

/// Result of [getLocationFix]: exactly one of [position] or [failure] is set.
class LocationFixResult {
  const LocationFixResult.success(Position this.position) : failure = null;
  const LocationFixResult.failed(LocationFailure this.failure) : position = null;

  final Position? position;
  final LocationFailure? failure;

  bool get ok => position != null;
}

/// How long to wait for a fresh fix before falling back to the last known position.
const locationFixTimeout = Duration(seconds: 15);

/// The app's single one-shot location path: services check, permission check/request, a fresh fix
/// with a time limit, then the last known position as a fallback. Never throws.
///
/// On Android the permission is asked even while Location Services are off (ADR-112): Android
/// can show that dialog either way, and returning early skipped it entirely — so a Service
/// Provider whose GPS was off on first launch was never asked. Services-off is still the failure
/// reported. iOS keeps the old order: it shows no app prompt while Location Services are off.
Future<LocationFixResult> getLocationFix({bool requestPermission = true}) async {
  try {
    final servicesOn = await Geolocator.isLocationServiceEnabled();
    if (!servicesOn && !Platform.isAndroid) {
      return const LocationFixResult.failed(LocationFailure.servicesOff);
    }

    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied && requestPermission) {
      permission = await Geolocator.requestPermission();
    }
    if (!servicesOn) {
      return const LocationFixResult.failed(LocationFailure.servicesOff);
    }
    if (permission == LocationPermission.deniedForever) {
      return const LocationFixResult.failed(LocationFailure.blocked);
    }
    if (permission == LocationPermission.denied || permission == LocationPermission.unableToDetermine) {
      return const LocationFixResult.failed(LocationFailure.denied);
    }

    try {
      final position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: locationFixTimeout),
      );
      return LocationFixResult.success(position);
    } on TimeoutException {
      final last = await Geolocator.getLastKnownPosition();
      if (last != null) return LocationFixResult.success(last);
      return const LocationFixResult.failed(LocationFailure.timeout);
    }
  } on LocationServiceDisabledException {
    return const LocationFixResult.failed(LocationFailure.servicesOff);
  } on PermissionDeniedException {
    return const LocationFixResult.failed(LocationFailure.blocked);
  } catch (_) {
    return const LocationFixResult.failed(LocationFailure.unavailable);
  }
}

/// Re-checks services/permission state *without* requesting permission or fetching a position —
/// for classifying why a [getLocationFix] call already returned a null/failed result, so the UI
/// can show the real reason on an explicit retry tap. Never throws, mirrors [getLocationFix]'s
/// own "any other platform error → unavailable" contract.
Future<LocationFailure> classifyLocationFailure() async {
  try {
    if (!await Geolocator.isLocationServiceEnabled()) return LocationFailure.servicesOff;
    final permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.deniedForever) return LocationFailure.blocked;
    if (permission == LocationPermission.denied || permission == LocationPermission.unableToDetermine) {
      return LocationFailure.denied;
    }
    return LocationFailure.timeout;
  } catch (_) {
    return LocationFailure.unavailable;
  }
}

/// Opens the right Settings screen for [failure]. iOS has no public deep link to the device-wide
/// Location Services switch, so there both cases open BIKIE's own page in the Settings app.
Future<void> openLocationSettingsFor(LocationFailure failure) async {
  if (failure == LocationFailure.servicesOff) {
    await Geolocator.openLocationSettings();
  } else {
    await Geolocator.openAppSettings();
  }
}

/// Shows [failure]'s message as a SnackBar, with an "Open Settings" action when Settings is the
/// only way to fix it.
void showLocationFailure(BuildContext context, LocationFailure failure) {
  ScaffoldMessenger.of(context).showSnackBar(
    SnackBar(
      content: Text(failure.message),
      // Auto-closes like every other toast (a SnackBar with an action would otherwise stay up
      // until tapped); a little longer so there's time to reach "Open Settings".
      duration: const Duration(seconds: 6),
      persist: false,
      action: failure.needsSettings
          ? SnackBarAction(label: 'Open Settings', onPressed: () => openLocationSettingsFor(failure))
          : null,
    ),
  );
}
