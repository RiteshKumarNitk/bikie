import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/home/presentation/widgets/rider_findability_banner.dart';
import 'package:mobile/features/nearby_riders/domain/nearby_riders_providers.dart';
import 'package:mobile/features/nearby_riders/domain/rider_findability_service.dart';
import 'package:mobile/features/nearby_riders/domain/rider_location_permission.dart';
import 'package:mocktail/mocktail.dart';

class _MockFindability extends Mock implements RiderFindabilityService {}

void main() {
  late _MockFindability findability;

  setUp(() {
    findability = _MockFindability();
  });

  Future<void> pumpBanner(
    WidgetTester tester, {
    required AsyncValue<bool> sharing,
    AsyncValue<RiderLocationPermissionState> permission = const AsyncValue.data(RiderLocationPermissionState.granted),
  }) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          riderFindabilityServiceProvider.overrideWithValue(findability),
          sharingEnabledProvider.overrideWith((ref) => Future.value(sharing.valueOrNull ?? false)),
          riderLocationPermissionStateProvider.overrideWith((ref) => Future.value(permission.valueOrNull)),
        ],
        child: const MaterialApp(home: Scaffold(body: RiderFindabilityBanner())),
      ),
    );
  }

  // ADR-107: Be Findable has no membership gate, so there's no locked state left to test here —
  // any signed-in Rider sees the Switch straight away.
  testWidgets('sharing on shows FINDABLE with a Switch', (tester) async {
    await pumpBanner(tester, sharing: const AsyncValue.data(true));
    await tester.pump();
    await tester.pump();

    expect(find.text('FINDABLE'), findsOneWidget);
    final switchWidget = tester.widget<Switch>(find.byType(Switch));
    expect(switchWidget.value, isTrue);
  });

  testWidgets('sharing off shows NOT FINDABLE with a Switch', (tester) async {
    await pumpBanner(tester, sharing: const AsyncValue.data(false));
    await tester.pump();
    await tester.pump();

    expect(find.text('NOT FINDABLE'), findsOneWidget);
    final switchWidget = tester.widget<Switch>(find.byType(Switch));
    expect(switchWidget.value, isFalse);
  });

  // Preference persisted on but OS permission since revoked: the Rider is NOT actually
  // discoverable, so the bold label must say so too, not just the error color/"Fix" button.
  testWidgets('sharing on but permission denied shows NOT FINDABLE with a Fix button', (tester) async {
    await pumpBanner(
      tester,
      sharing: const AsyncValue.data(true),
      permission: const AsyncValue.data(RiderLocationPermissionState.canRequest),
    );
    await tester.pump();
    await tester.pump();

    expect(find.text('NOT FINDABLE'), findsOneWidget);
    expect(find.text('FINDABLE'), findsNothing);
    expect(find.text('Fix'), findsOneWidget);
    expect(find.byType(Switch), findsNothing);
  });
}
