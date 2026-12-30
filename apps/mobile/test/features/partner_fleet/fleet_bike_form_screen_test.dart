import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/network/api_exception.dart';
import 'package:mobile/core/widgets/app_network_image.dart';
import 'package:mobile/features/bikes/data/category_model.dart';
import 'package:mobile/features/bikes/domain/bike_providers.dart';
import 'package:mobile/features/partner_fleet/data/partner_fleet_models.dart';
import 'package:mobile/features/partner_fleet/data/partner_fleet_repository.dart';
import 'package:mobile/features/partner_fleet/domain/partner_fleet_providers.dart';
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
const _commuter = CategoryModel(id: 'c2', slug: 'commuter', name: 'Commuter', type: 'COMMUTER', imageUrl: '');

const _models = [
  BikeModelOption(id: 'bm-activa', brand: 'Honda', name: 'Activa 6G', category: 'SCOOTER', engineCc: 110, fuelType: 'PETROL', transmission: 'GEARLESS'),
  BikeModelOption(
    id: 'bm-shine',
    brand: 'Honda',
    name: 'Shine 125',
    category: 'COMMUTER',
    engineCc: 125,
    fuelType: 'PETROL',
    transmission: 'GEARED',
    imageUrl: 'https://res.cloudinary.com/demo/image/upload/shine.jpg',
  ),
  BikeModelOption(id: 'bm-wego', brand: 'TVS', name: 'Wego', category: 'SCOOTER', engineCc: 110, fuelType: 'PETROL', transmission: 'GEARLESS'),
];

FleetBikeInput _bike({
  ListingStatus status = ListingStatus.draft,
  String? modelId,
  String? registrationNumber,
}) =>
    FleetBikeInput(
      modelId: modelId,
      name: 'Wego',
      brand: 'TVS',
      categoryId: 'c1',
      city: 'Jaipur',
      pricePerDay: 650,
      imageUrl: 'https://x/main.jpg',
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
        categoriesProvider.overrideWith((ref) async => [_category, _commuter]),
        bikeModelsProvider.overrideWith((ref) async => _models),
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
    // ADR-120: photos are never asked for.
    expect(find.byKey(const Key('fleet-form-missing-Registration number')), findsOneWidget);
    expect(find.textContaining('photo'), findsNothing);

    await tester.tap(find.byKey(const Key('fleet-form-submit')));
    await tester.pumpAndSettle();
    expect(repo.calls, isEmpty);
    expect(find.textContaining('save it as a draft'), findsOneWidget);
  });

  testWidgets('Save draft sends DRAFT; a complete draft publishes with LIVE', (tester) async {
    final repo = _FakeFleetRepository(bike: _bike(modelId: 'bm-wego', registrationNumber: 'RJ14AB1234'));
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
    expect(repo.calls.last.$2.modelId, 'bm-wego');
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

  testWidgets('a new bike: pick company then model; the model fills make, name and specs, no photo asked',
      (tester) async {
    final repo = _FakeFleetRepository();
    await _pump(tester, repo);
    expect(find.text('Add a bike'), findsOneWidget);
    expect(find.textContaining('photo'), findsNothing);

    await tester.tap(find.byKey(const Key('fleet-form-brand')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Honda').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('fleet-form-model-Honda')));
    await tester.pumpAndSettle();
    // Only Honda's models are offered.
    expect(find.text('Wego'), findsNothing);
    await tester.tap(find.text('Activa 6G').last);
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('fleet-form-model-text')), findsNothing);
    // Activa 6G has no common photo yet: riders will see the scooter icon.
    expect(find.text('Riders see this icon on your listing.'), findsOneWidget);

    await tester.enterText(find.widgetWithText(TextFormField, 'City *'), 'Jaipur');
    await tester.enterText(find.widgetWithText(TextFormField, 'Price per day (₹) *'), '400');
    await tester.tap(find.byKey(const Key('fleet-form-next')));
    await tester.pumpAndSettle();
    expect(find.text('Step 2 of 4: Details'), findsOneWidget);
    expect(find.text('Petrol'), findsOneWidget);
    expect(find.text('Gearless (scooter)'), findsOneWidget);

    await tester.tap(find.byKey(const Key('fleet-form-save-draft')));
    await tester.pumpAndSettle();
    final sent = repo.calls.single;
    expect(sent.$1, 'create');
    expect(sent.$3, ListingStatus.draft);
    expect(sent.$2.modelId, 'bm-activa');
    expect(sent.$2.engineCc, 110);
    expect(sent.$2.toJson().containsKey('imageUrl'), isFalse);
  });

  testWidgets("a model with a common photo previews it; the owner still uploads nothing", (tester) async {
    final repo = _FakeFleetRepository();
    await _pump(tester, repo);
    await tester.tap(find.byKey(const Key('fleet-form-brand')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Honda').last);
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('fleet-form-model-photo')), findsNothing);
    await tester.tap(find.byKey(const Key('fleet-form-model-Honda')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Shine 125').last);
    await tester.pumpAndSettle();

    expect(find.text('Riders see this photo on your listing.'), findsOneWidget);
    final preview = tester.widget<AppNetworkImage>(
      find.descendant(of: find.byKey(const Key('fleet-form-model-photo')), matching: find.byType(AppNetworkImage)),
    );
    expect(preview.url, 'https://res.cloudinary.com/demo/image/upload/shine.jpg');

    await tester.enterText(find.widgetWithText(TextFormField, 'City *'), 'Jaipur');
    await tester.enterText(find.widgetWithText(TextFormField, 'Price per day (₹) *'), '400');
    await tester.tap(find.byKey(const Key('fleet-form-next')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('fleet-form-save-draft')));
    await tester.pumpAndSettle();
    expect(repo.calls.single.$2.toJson().containsKey('imageUrl'), isFalse);
  });

  testWidgets('"Other" lets the owner type the company, model and category', (tester) async {
    final repo = _FakeFleetRepository();
    await _pump(tester, repo);
    await tester.tap(find.byKey(const Key('fleet-form-brand')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Other (not in the list)').last);
    await tester.pumpAndSettle();

    // Nothing typed yet: the step refuses to move on.
    await tester.tap(find.byKey(const Key('fleet-form-next')));
    await tester.pumpAndSettle();
    expect(find.text('Step 1 of 4: Bike'), findsOneWidget);

    await tester.enterText(find.byKey(const Key('fleet-form-brand-text')), 'Kinetic');
    await tester.enterText(find.byKey(const Key('fleet-form-model-text')), 'Luna');
    await tester.tap(find.byKey(const Key('fleet-form-category')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Commuter').last);
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextFormField, 'City *'), 'Jaipur');
    await tester.enterText(find.widgetWithText(TextFormField, 'Price per day (₹) *'), '300');
    await tester.tap(find.byKey(const Key('fleet-form-save-draft')));
    await tester.pumpAndSettle();
    final sent = repo.calls.single.$2;
    expect(sent.modelId, isNull);
    expect(sent.toJson(), containsPair('brand', 'Kinetic'));
    expect(sent.toJson(), containsPair('name', 'Luna'));
    expect(sent.toJson(), containsPair('categoryId', 'c2'));
  });

  testWidgets('a company from the list with a model that is not: the model name is typed in', (tester) async {
    final repo = _FakeFleetRepository();
    await _pump(tester, repo);
    await tester.tap(find.byKey(const Key('fleet-form-brand')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('TVS').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('fleet-form-model-TVS')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Other (not in the list)').last);
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('fleet-form-brand-text')), findsNothing);
    await tester.enterText(find.byKey(const Key('fleet-form-model-text')), 'Scooty Zest');
    await tester.tap(find.byKey(const Key('fleet-form-category')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Scooter').last);
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextFormField, 'City *'), 'Jaipur');
    await tester.enterText(find.widgetWithText(TextFormField, 'Price per day (₹) *'), '300');
    await tester.tap(find.byKey(const Key('fleet-form-save-draft')));
    await tester.pumpAndSettle();
    final json = repo.calls.single.$2.toJson();
    expect(json['modelId'], isNull);
    expect(json['brand'], 'TVS');
    expect(json['name'], 'Scooty Zest');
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
