import 'package:freezed_annotation/freezed_annotation.dart';

part 'bike_models.freezed.dart';
part 'bike_models.g.dart';

@freezed
class BikeCategoryRef with _$BikeCategoryRef {
  const factory BikeCategoryRef({required String name, required String slug}) = _BikeCategoryRef;

  factory BikeCategoryRef.fromJson(Map<String, dynamic> json) => _$BikeCategoryRefFromJson(json);
}

@freezed
class BikeDestinationRef with _$BikeDestinationRef {
  const factory BikeDestinationRef({required String name, required String slug}) = _BikeDestinationRef;

  factory BikeDestinationRef.fromJson(Map<String, dynamic> json) => _$BikeDestinationRefFromJson(json);
}

/// Mirrors `packages/types/src/bike.ts` `BikeSummaryDTO`.
@freezed
class BikeSummary with _$BikeSummary {
  const factory BikeSummary({
    required String id,
    required String slug,
    required String name,
    required String brand,
    required BikeCategoryRef category,
    required num pricePerDay,
    required String city,
    required String imageUrl,
    required num ratingAvg,
    required int ratingCount,
    required bool instantBooking,
  }) = _BikeSummary;

  factory BikeSummary.fromJson(Map<String, dynamic> json) => _$BikeSummaryFromJson(json);
}

/// Mirrors `packages/types/src/bike.ts` `BikeDetailDTO`.
@freezed
class BikeDetail with _$BikeDetail {
  const factory BikeDetail({
    required String id,
    required String slug,
    required String name,
    required String brand,
    required BikeCategoryRef category,
    required num pricePerDay,
    required String city,
    required String imageUrl,
    required num ratingAvg,
    required int ratingCount,
    required bool instantBooking,
    required List<String> gallery,
    String? description,
    required num securityDeposit,
    int? engineCc,
    num? mileageKmpl,
    num? fuelTankLitres,
    required bool hasAbs,
    int? seatHeightMm,
    int? luggageCapacityL,
    required bool helmetIncluded,
    required bool deliveryAvailable,
    BikeDestinationRef? destination,
    // ADR-116 — the owner's rental rules. Older servers don't send them, so all are optional.
    int? modelYear,
    String? fuelType,
    String? transmission,
    String? color,
    int? kmLimitPerDay,
    num? extraKmRate,
    num? lateChargePerHour,
    @Default(1) int minRentalDays,
    int? maxRentalDays,
    int? helmetCount,
    num? deliveryCharge,
  }) = _BikeDetail;

  factory BikeDetail.fromJson(Map<String, dynamic> json) => _$BikeDetailFromJson(json);
}

/// Mirrors `packages/types/src/bike.ts` `BikeSearchResultDTO`.
@freezed
class BikeSearchResult with _$BikeSearchResult {
  const factory BikeSearchResult({
    required List<BikeSummary> bikes,
    required int total,
    required int page,
    required int pageSize,
  }) = _BikeSearchResult;

  factory BikeSearchResult.fromJson(Map<String, dynamic> json) => _$BikeSearchResultFromJson(json);
}

/// Mirrors `packages/validation/src/query.schema.ts` `bikeSearchQuerySchema`.
class BikeSearchParams {
  const BikeSearchParams({
    this.location,
    this.city,
    this.category,
    this.priceMin,
    this.priceMax,
    this.brand,
    this.instantBooking,
    this.sort,
    this.page = 1,
    this.pageSize = 12,
    this.pickupAt,
    this.returnAt,
  });

  final String? location;

  /// Exact city (case-insensitive) from the city picker; null = all cities.
  final String? city;
  final String? category;
  final num? priceMin;
  final num? priceMax;
  final String? brand;
  final bool? instantBooking;
  final String? sort; // price_asc | price_desc | rating
  final int page;
  final int pageSize;

  /// ADR-117 — only bikes free for this whole pickup → return window (both or neither).
  final DateTime? pickupAt;
  final DateTime? returnAt;

  bool get hasDates => pickupAt != null && returnAt != null;

  Map<String, dynamic> toQuery() => {
        if (location != null && location!.isNotEmpty) 'location': location,
        if (city != null && city!.isNotEmpty) 'city': city,
        if (category != null && category!.isNotEmpty) 'category': category,
        if (priceMin != null) 'priceMin': priceMin,
        if (priceMax != null) 'priceMax': priceMax,
        if (brand != null && brand!.isNotEmpty) 'brand': brand,
        if (instantBooking != null) 'instantBooking': instantBooking.toString(),
        if (sort != null) 'sort': sort,
        if (hasDates) 'pickupAt': pickupAt!.toUtc().toIso8601String(),
        if (hasDates) 'returnAt': returnAt!.toUtc().toIso8601String(),
        'page': page,
        'pageSize': pageSize,
      };

  BikeSearchParams copyWith({
    String? location,
    String? city,
    bool clearCity = false,
    String? category,
    num? priceMin,
    num? priceMax,
    String? brand,
    bool? instantBooking,
    String? sort,
    int? page,
    DateTime? pickupAt,
    DateTime? returnAt,
    bool clearDates = false,
  }) {
    return BikeSearchParams(
      location: location ?? this.location,
      city: clearCity ? null : (city ?? this.city),
      category: category ?? this.category,
      priceMin: priceMin ?? this.priceMin,
      priceMax: priceMax ?? this.priceMax,
      brand: brand ?? this.brand,
      instantBooking: instantBooking ?? this.instantBooking,
      sort: sort ?? this.sort,
      page: page ?? this.page,
      pageSize: pageSize,
      pickupAt: clearDates ? null : (pickupAt ?? this.pickupAt),
      returnAt: clearDates ? null : (returnAt ?? this.returnAt),
    );
  }
}

/// One entry of `GET /api/bikes/cities` — a city that has bikes listed, with how many.
class BikeCity {
  const BikeCity({required this.city, required this.count});

  factory BikeCity.fromJson(Map<String, dynamic> json) =>
      BikeCity(city: json['city'] as String, count: (json['count'] as num).toInt());

  final String city;
  final int count;
}

/// The Bikes tab's list so far: every page loaded until now, plus whether more exist.
class BikeListState {
  const BikeListState({
    required this.bikes,
    required this.total,
    required this.page,
    this.isLoadingMore = false,
    this.loadMoreFailed = false,
  });

  final List<BikeSummary> bikes;
  final int total;
  final int page;
  final bool isLoadingMore;
  final bool loadMoreFailed;

  bool get hasMore => bikes.length < total;

  BikeListState copyWith({
    List<BikeSummary>? bikes,
    int? total,
    int? page,
    bool? isLoadingMore,
    bool? loadMoreFailed,
  }) {
    return BikeListState(
      bikes: bikes ?? this.bikes,
      total: total ?? this.total,
      page: page ?? this.page,
      isLoadingMore: isLoadingMore ?? this.isLoadingMore,
      loadMoreFailed: loadMoreFailed ?? this.loadMoreFailed,
    );
  }
}
