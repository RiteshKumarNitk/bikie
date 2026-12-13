import 'dart:async';

import 'package:mobile/core/location/location_fix.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:geolocator/geolocator.dart';

Position _pos(double lat, double lng) => Position(
      latitude: lat,
      longitude: lng,
      timestamp: DateTime(2026, 12, 13),
      accuracy: 5,
      altitude: 0,
      altitudeAccuracy: 0,
      heading: 0,
      headingAccuracy: 0,
      speed: 0,
      speedAccuracy: 0,
    );

class _FakeGeolocator extends GeolocatorPlatform {
  bool servicesOn = true;
  LocationPermission permission = LocationPermission.whileInUse;
  LocationPermission afterRequest = LocationPermission.whileInUse;
  Object? currentError;
  Position? current;
  Position? lastKnown;
  int requestCalls = 0;

  @override
  Future<bool> isLocationServiceEnabled() async => servicesOn;

  @override
  Future<LocationPermission> checkPermission() async => permission;

  @override
  Future<LocationPermission> requestPermission() async {
    requestCalls++;
    permission = afterRequest;
    return afterRequest;
  }

  @override
  Future<Position> getCurrentPosition({LocationSettings? locationSettings}) async {
    if (currentError != null) throw currentError!;
    return current!;
  }

  @override
  Future<Position?> getLastKnownPosition({bool forceLocationManager = false}) async => lastKnown;
}

void main() {
  late _FakeGeolocator fake;

  setUp(() {
    fake = _FakeGeolocator();
    GeolocatorPlatform.instance = fake;
  });

  test('returns the fresh fix when everything is allowed', () async {
    fake.current = _pos(26.9, 75.8);
    final result = await getLocationFix();
    expect(result.ok, isTrue);
    expect(result.position!.latitude, 26.9);
  });

  test('reports servicesOff without asking for permission', () async {
    fake.servicesOn = false;
    final result = await getLocationFix();
    expect(result.failure, LocationFailure.servicesOff);
    expect(result.failure!.needsSettings, isTrue);
    expect(fake.requestCalls, 0);
  });

  test('asks once when undetermined, then reports denied if dismissed', () async {
    fake.permission = LocationPermission.denied;
    fake.afterRequest = LocationPermission.denied;
    final result = await getLocationFix();
    expect(fake.requestCalls, 1);
    expect(result.failure, LocationFailure.denied);
    expect(result.failure!.needsSettings, isFalse);
  });

  test('deniedForever (iOS after one "Don\'t Allow") is blocked and points to Settings', () async {
    fake.permission = LocationPermission.deniedForever;
    final result = await getLocationFix();
    expect(fake.requestCalls, 0);
    expect(result.failure, LocationFailure.blocked);
    expect(result.failure!.needsSettings, isTrue);
  });

  test('falls back to the last known position on timeout', () async {
    fake.currentError = TimeoutException('no fix');
    fake.lastKnown = _pos(1, 2);
    final result = await getLocationFix();
    expect(result.position!.longitude, 2);
  });

  test('reports timeout when there is no fix at all', () async {
    fake.currentError = TimeoutException('no fix');
    final result = await getLocationFix();
    expect(result.failure, LocationFailure.timeout);
  });

  test('never throws on unexpected platform errors', () async {
    fake.currentError = StateError('boom');
    final result = await getLocationFix();
    expect(result.failure, LocationFailure.unavailable);
  });
}
