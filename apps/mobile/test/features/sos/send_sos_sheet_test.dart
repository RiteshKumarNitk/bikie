import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:geolocator/geolocator.dart';
import 'package:mobile/features/sos/data/sos_model.dart';
import 'package:mobile/features/sos/data/sos_repository.dart';
import 'package:mobile/features/sos/presentation/send_sos_sheet.dart';
import 'package:mocktail/mocktail.dart';

class _MockSosRepository extends Mock implements SosRepository {}

class _FakeGeolocator extends GeolocatorPlatform {
  bool servicesOn = true;
  Position? current;

  @override
  Future<bool> isLocationServiceEnabled() async => servicesOn;

  @override
  Future<LocationPermission> checkPermission() async => LocationPermission.whileInUse;

  @override
  Future<Position> getCurrentPosition({LocationSettings? locationSettings}) async {
    final pos = current;
    if (pos == null) throw const LocationServiceDisabledException();
    return pos;
  }

  @override
  Future<Position?> getLastKnownPosition({bool forceLocationManager = false}) async => null;
}

Position _pos(double lat, double lng) => Position(
      latitude: lat,
      longitude: lng,
      timestamp: DateTime(2026, 12, 22),
      accuracy: 5,
      altitude: 0,
      altitudeAccuracy: 0,
      heading: 0,
      headingAccuracy: 0,
      speed: 0,
      speedAccuracy: 0,
    );

SOSCreateResult _result() => SOSCreateResult(
      alert: SOSAlert(
        id: 'alert-1',
        userId: 'user-1',
        userName: 'Rider One',
        type: 'BIKE_BREAKDOWN',
        city: 'Jaipur',
        status: 'ACTIVE',
        severity: 'ASSISTANCE',
        escalationTier: 'NEARBY_RIDERS_GENERAL',
        currentRadiusMeters: 5000,
        createdAt: '2026-12-22T00:00:00.000Z',
      ),
    );

void main() {
  late _MockSosRepository repository;
  late _FakeGeolocator fakeGeolocator;

  setUp(() {
    repository = _MockSosRepository();
    fakeGeolocator = _FakeGeolocator();
    GeolocatorPlatform.instance = fakeGeolocator;
  });

  Widget harness() => ProviderScope(
        overrides: [sosRepositoryProvider.overrideWithValue(repository)],
        child: const MaterialApp(home: Scaffold(body: SendSosSheet())),
      );

  testWidgets('Send stays disabled, and never fires, when GPS capture fails with only a city typed',
      (tester) async {
    fakeGeolocator.servicesOn = false; // getLocationFix() will fail -> _lat/_lng stay null

    await tester.pumpWidget(harness());
    await tester.tap(find.text('Red Alert — Emergency'));
    await tester.pumpAndSettle();

    await tester.enterText(find.widgetWithText(TextField, 'e.g. Goa, Manali'), 'Jaipur');
    await tester.pumpAndSettle();

    final sendButton = tester.widget<FilledButton>(find.byType(FilledButton));
    expect(sendButton.onPressed, isNull, reason: 'a city alone must never substitute for a real GPS fix');

    verifyNever(() => repository.create(
          type: any(named: 'type'),
          description: any(named: 'description'),
          latitude: any(named: 'latitude'),
          longitude: any(named: 'longitude'),
          city: any(named: 'city'),
        ));
  });

  testWidgets('Send becomes enabled and submits the real coordinates once a GPS fix is captured',
      (tester) async {
    fakeGeolocator.current = _pos(26.9, 75.8);
    when(() => repository.create(
          type: any(named: 'type'),
          description: any(named: 'description'),
          latitude: any(named: 'latitude'),
          longitude: any(named: 'longitude'),
          city: any(named: 'city'),
        )).thenAnswer((_) async => _result());

    await tester.pumpWidget(harness());
    await tester.tap(find.text('Red Alert — Emergency'));
    await tester.pumpAndSettle();

    final sendButton = tester.widget<FilledButton>(find.byType(FilledButton));
    expect(sendButton.onPressed, isNotNull);

    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();

    verify(() => repository.create(
          type: any(named: 'type'),
          description: any(named: 'description'),
          latitude: 26.9,
          longitude: 75.8,
          city: 'Unknown',
        )).called(1);
  });
}
