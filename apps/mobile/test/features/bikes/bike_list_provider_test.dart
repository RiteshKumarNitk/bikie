import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/providers.dart';
import 'package:mobile/core/storage/app_preferences.dart';
import 'package:mobile/features/bikes/data/bike_models.dart';
import 'package:mobile/features/bikes/data/bike_repository.dart';
import 'package:mobile/features/bikes/domain/bike_providers.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// 30 bikes, served 12 per page like the server, and records every query it got.
class _FakeBikeRepository extends BikeRepository {
  _FakeBikeRepository() : super(Dio());

  final queries = <Map<String, dynamic>>[];

  @override
  Future<BikeSearchResult> search(BikeSearchParams params) async {
    queries.add(params.toQuery());
    const total = 30;
    final start = (params.page - 1) * params.pageSize;
    final end = (start + params.pageSize).clamp(0, total);
    final bikes = [
      for (var i = start; i < end; i++)
        BikeSummary.fromJson({
          'id': 'bike-$i',
          'slug': 'bike-$i',
          'name': 'Bike $i',
          'brand': 'Royal Enfield',
          'category': {'name': 'Cruiser', 'slug': 'cruiser'},
          'pricePerDay': 1000,
          'city': 'Jaipur',
          'imageUrl': '',
          'ratingAvg': 0,
          'ratingCount': 0,
          'instantBooking': false,
        }),
    ];
    return BikeSearchResult(bikes: bikes, total: total, page: params.page, pageSize: params.pageSize);
  }
}

Future<(ProviderContainer, _FakeBikeRepository)> _container({Map<String, Object> prefs = const {}}) async {
  SharedPreferences.setMockInitialValues(prefs);
  final repo = _FakeBikeRepository();
  final container = ProviderContainer(
    overrides: [
      appPreferencesProvider.overrideWithValue(AppPreferences(await SharedPreferences.getInstance())),
      bikeRepositoryProvider.overrideWithValue(repo),
    ],
  );
  addTearDown(container.dispose);
  container.listen(bikeListProvider, (_, __) {});
  return (container, repo);
}

void main() {
  test('loadMore appends pages until every bike is shown', () async {
    final (container, _) = await _container();
    var state = await container.read(bikeListProvider.future);
    expect(state.bikes, hasLength(12));
    expect(state.hasMore, isTrue);

    await container.read(bikeListProvider.notifier).loadMore();
    await container.read(bikeListProvider.notifier).loadMore();
    state = container.read(bikeListProvider).requireValue;
    expect(state.bikes, hasLength(30));
    expect(state.bikes.map((b) => b.id).toSet(), hasLength(30));
    expect(state.hasMore, isFalse);

    await container.read(bikeListProvider.notifier).loadMore();
    expect(container.read(bikeListProvider).requireValue.bikes, hasLength(30));
  });

  test('opens on the city saved on this device and sends it to the server', () async {
    final (container, repo) = await _container(prefs: {'bikie_bikes_city': 'Jaipur'});
    await container.read(bikeListProvider.future);
    expect(container.read(bikeSearchParamsProvider).city, 'Jaipur');
    expect(repo.queries.first['city'], 'Jaipur');
  });

  test('changing the city starts again from page 1, and clearCity means all cities', () async {
    final (container, repo) = await _container(prefs: {'bikie_bikes_city': 'Jaipur'});
    await container.read(bikeListProvider.future);
    await container.read(bikeListProvider.notifier).loadMore();

    final params = container.read(bikeSearchParamsProvider);
    container.read(bikeSearchParamsProvider.notifier).state = params.copyWith(clearCity: true, page: 1);
    final state = await container.read(bikeListProvider.future);
    expect(state.bikes, hasLength(12));
    expect(repo.queries.last.containsKey('city'), isFalse);
    expect(repo.queries.last['page'], 1);
  });
}
