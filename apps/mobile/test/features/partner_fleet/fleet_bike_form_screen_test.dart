import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/network/api_exception.dart';
import 'package:mobile/features/bikes/data/category_model.dart';
import 'package:mobile/features/bikes/domain/bike_providers.dart';
import 'package:mobile/features/partner_fleet/data/partner_fleet_models.dart';
import 'package:mobile/features/partner_fleet/data/partner_fleet_repository.dart';
import 'package:mobile/features/partner_fleet/presentation/fleet_bike_form_screen.dart';

/// Records what the form sends; never touches the network.
class _FakeFleetRepository extends PartnerFleetRepository {
  _FakeFleetRepository({this.bike}) : super(Dio());

  final FleetBikeInput? bike;
  final calls = <(String, FleetBikeInput, ListingStatus?)>[];

  @override
  Future<FleetBikeInput> getBike(String id) async => bike!;

  @override
  Future<void> createBike(FleetBikeInput input, {ListingStatus? status}) async =>
      calls.add(('create', input, status));

  @override
  Future<void> updateBike(String id, FleetBikeInput input, {ListingStatus? status}) async =>
      calls.add(('update', input, status));
}

const _category = CategoryModel(id: 'c1', slug: 'scooter', name: 'Scooter', type: 'SCOOTER', imageUrl: 'x');

FleetBikeInput _bike({
  ListingStatus status = ListingStatus.draft,
  List<String> gallery = const [],
  String? registrationNumber,
}) =>
    FleetBikeInput(
      name: 'Wego',
      brand: 'TVS',
      categoryId: 'c1',
      city: 'Jaipur',
      pricePerDay: 650,
      imageUrl: 'https://x/main.jpg',
      gallery: gallery,
      listingStatus: status,
      registrationNumber: registrationNumber,
    );

Future<void> _pump(WidgetTester tester, _FakeFleetRepository repo, {String? bikeId}) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final router = GoRouter(
    initialLocation: '/start',
    routes: [
      GoRoute(
        path: '/start',
        builder: (context, _) => Scaffold(
          body: TextButton(onPressed: () => context.push('/form'), child: const Text('open')),
        ),
      ),
      GoRoute(path: '/form', builder: (_, __) => FleetBikeFormScreen(bikeId: bikeId)),
    ],
  );
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        partnerFleetRepositoryProvider.overrideWithValue(repo),
        categoriesProvider.overrideWith((ref) async => [_category]),
      ],
      child: MaterialApp.router(routerConfig: router),
    ),
  );
  await tester.tap(find.text('open'));
  await tester.pumpAndSettle();
}

Future<void> _goToReview(WidgetTester tester) async {
  for (var i = 0; i < 3; i++) {
    await tester.tap(find.byKey(const Key('fleet-form-next')));
    await tester.pumpAndSettle();
  }
}

void main() {
  testWidgets('a draft lists what is missing before it can be published, and Publish is refused locally',
      (tester) async {
    final repo = _FakeFleetRepository(bike: _bike());
    await _pump(tester, repo, bikeId: 'b1');
    expect(find.text('Finish your draft'), findsOneWidget);

    await _goToReview(tester);
    expect(find.text('Before you publish'), findsOneWidget);
    expect(find.byKey(const Key('fleet-form-missing-At least 4 photos (1 added)')), findsOneWidget);
    expect(find.byKey(const Key('fleet-form-missing-Registration number')), findsOneWidget);

    await tester.tap(find.byKey(const Key('fleet-form-submit')));
    await tester.pumpAndSettle();
    expect(repo.calls, isEmpty);
    expect(find.textContaining('save it as a draft'), findsOneWidget);
  });

  testWidgets('Save draft sends DRAFT; a complete draft publishes with LIVE', (tester) async {
    final repo = _FakeFleetRepository(
      bike: _bike(gallery: ['https://x/2.jpg', 'https://x/3.jpg', 'https://x/4.jpg'], registrationNumber: 'RJ14AB1234'),
    );
    await _pump(tester, repo, bikeId: 'b1');

    await tester.tap(find.byKey(const Key('fleet-form-save-draft')));
    await tester.pumpAndSettle();
    expect(repo.calls.single.$1, 'update');
    expect(repo.calls.single.$3, ListingStatus.draft);
    // Dismiss the "Draft saved" toast; it stays over the bottom buttons until dismissed.
    await tester.tap(find.text('Dismiss'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await _goToReview(tester);
    expect(find.text('Ready to publish'), findsOneWidget);
    await tester.tap(find.byKey(const Key('fleet-form-submit')));
    await tester.pumpAndSettle();
    expect(repo.calls.last.$3, ListingStatus.live);
    expect(repo.calls.last.$2.registrationNumber, 'RJ14AB1234');
  });

  testWidgets('editing a bike that is already live saves changes without touching its status', (tester) async {
    final repo = _FakeFleetRepository(bike: _bike(status: ListingStatus.live));
    await _pump(tester, repo, bikeId: 'b1');
    expect(find.text('Edit bike'), findsOneWidget);
    expect(find.byKey(const Key('fleet-form-save-draft')), findsNothing);

    await _goToReview(tester);
    expect(find.text('Save changes'), findsOneWidget);
    await tester.tap(find.byKey(const Key('fleet-form-submit')));
    await tester.pumpAndSettle();
    expect(repo.calls.single.$3, isNull);
  });

  testWidgets('the rental-length step refuses a maximum below the minimum', (tester) async {
    final repo = _FakeFleetRepository(bike: _bike(status: ListingStatus.live));
    await _pump(tester, repo, bikeId: 'b1');
    await tester.tap(find.byKey(const Key('fleet-form-next')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('fleet-form-next')));
    await tester.pumpAndSettle();

    await tester.enterText(find.widgetWithText(TextFormField, 'Minimum days'), '5');
    await tester.enterText(find.widgetWithText(TextFormField, 'Maximum days'), '2');
    await tester.tap(find.byKey(const Key('fleet-form-next')));
    await tester.pumpAndSettle();
    expect(find.text("Can't be less than the minimum"), findsOneWidget);
    expect(find.text('Step 3 of 4: Rules'), findsOneWidget);
  });

  test('ApiException keeps the server code for LISTING_INCOMPLETE', () {
    final e = ApiException.fromResponseData(422, {
      'error': 'LISTING_INCOMPLETE',
      'message': 'Add at least 4 photos before publishing.',
      'missing': ['photos'],
    });
    expect(e.errorCode, 'LISTING_INCOMPLETE');
    expect(e.message, 'Add at least 4 photos before publishing.');
  });
}
