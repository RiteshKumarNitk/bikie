// coverage:ignore-file
// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint
// ignore_for_file: unused_element, deprecated_member_use, deprecated_member_use_from_same_package, use_function_type_syntax_for_parameters, unnecessary_const, avoid_init_to_null, invalid_override_different_default_values_named, prefer_expression_function_bodies, annotate_overrides, invalid_annotation_target, unnecessary_question_mark

part of 'booking_model.dart';

// **************************************************************************
// FreezedGenerator
// **************************************************************************

T _$identity<T>(T value) => value;

final _privateConstructorUsedError = UnsupportedError(
  'It seems like you constructed your class using `MyClass._()`. This constructor is only meant to be used by freezed and you are not supposed to need it nor use it.\nPlease check the documentation here for more information: https://github.com/rrousselGit/freezed#adding-getters-and-methods-to-our-models',
);

BookingBikeRef _$BookingBikeRefFromJson(Map<String, dynamic> json) {
  return _BookingBikeRef.fromJson(json);
}

/// @nodoc
mixin _$BookingBikeRef {
  String get slug => throw _privateConstructorUsedError;
  String get name => throw _privateConstructorUsedError;
  String get imageUrl => throw _privateConstructorUsedError;
  String get brand => throw _privateConstructorUsedError;

  /// Serializes this BookingBikeRef to a JSON map.
  Map<String, dynamic> toJson() => throw _privateConstructorUsedError;

  /// Create a copy of BookingBikeRef
  /// with the given fields replaced by the non-null parameter values.
  @JsonKey(includeFromJson: false, includeToJson: false)
  $BookingBikeRefCopyWith<BookingBikeRef> get copyWith =>
      throw _privateConstructorUsedError;
}

/// @nodoc
abstract class $BookingBikeRefCopyWith<$Res> {
  factory $BookingBikeRefCopyWith(
    BookingBikeRef value,
    $Res Function(BookingBikeRef) then,
  ) = _$BookingBikeRefCopyWithImpl<$Res, BookingBikeRef>;
  @useResult
  $Res call({String slug, String name, String imageUrl, String brand});
}

/// @nodoc
class _$BookingBikeRefCopyWithImpl<$Res, $Val extends BookingBikeRef>
    implements $BookingBikeRefCopyWith<$Res> {
  _$BookingBikeRefCopyWithImpl(this._value, this._then);

  // ignore: unused_field
  final $Val _value;
  // ignore: unused_field
  final $Res Function($Val) _then;

  /// Create a copy of BookingBikeRef
  /// with the given fields replaced by the non-null parameter values.
  @pragma('vm:prefer-inline')
  @override
  $Res call({
    Object? slug = null,
    Object? name = null,
    Object? imageUrl = null,
    Object? brand = null,
  }) {
    return _then(
      _value.copyWith(
            slug: null == slug
                ? _value.slug
                : slug // ignore: cast_nullable_to_non_nullable
                      as String,
            name: null == name
                ? _value.name
                : name // ignore: cast_nullable_to_non_nullable
                      as String,
            imageUrl: null == imageUrl
                ? _value.imageUrl
                : imageUrl // ignore: cast_nullable_to_non_nullable
                      as String,
            brand: null == brand
                ? _value.brand
                : brand // ignore: cast_nullable_to_non_nullable
                      as String,
          )
          as $Val,
    );
  }
}

/// @nodoc
abstract class _$$BookingBikeRefImplCopyWith<$Res>
    implements $BookingBikeRefCopyWith<$Res> {
  factory _$$BookingBikeRefImplCopyWith(
    _$BookingBikeRefImpl value,
    $Res Function(_$BookingBikeRefImpl) then,
  ) = __$$BookingBikeRefImplCopyWithImpl<$Res>;
  @override
  @useResult
  $Res call({String slug, String name, String imageUrl, String brand});
}

/// @nodoc
class __$$BookingBikeRefImplCopyWithImpl<$Res>
    extends _$BookingBikeRefCopyWithImpl<$Res, _$BookingBikeRefImpl>
    implements _$$BookingBikeRefImplCopyWith<$Res> {
  __$$BookingBikeRefImplCopyWithImpl(
    _$BookingBikeRefImpl _value,
    $Res Function(_$BookingBikeRefImpl) _then,
  ) : super(_value, _then);

  /// Create a copy of BookingBikeRef
  /// with the given fields replaced by the non-null parameter values.
  @pragma('vm:prefer-inline')
  @override
  $Res call({
    Object? slug = null,
    Object? name = null,
    Object? imageUrl = null,
    Object? brand = null,
  }) {
    return _then(
      _$BookingBikeRefImpl(
        slug: null == slug
            ? _value.slug
            : slug // ignore: cast_nullable_to_non_nullable
                  as String,
        name: null == name
            ? _value.name
            : name // ignore: cast_nullable_to_non_nullable
                  as String,
        imageUrl: null == imageUrl
            ? _value.imageUrl
            : imageUrl // ignore: cast_nullable_to_non_nullable
                  as String,
        brand: null == brand
            ? _value.brand
            : brand // ignore: cast_nullable_to_non_nullable
                  as String,
      ),
    );
  }
}

/// @nodoc
@JsonSerializable()
class _$BookingBikeRefImpl implements _BookingBikeRef {
  const _$BookingBikeRefImpl({
    required this.slug,
    required this.name,
    required this.imageUrl,
    required this.brand,
  });

  factory _$BookingBikeRefImpl.fromJson(Map<String, dynamic> json) =>
      _$$BookingBikeRefImplFromJson(json);

  @override
  final String slug;
  @override
  final String name;
  @override
  final String imageUrl;
  @override
  final String brand;

  @override
  String toString() {
    return 'BookingBikeRef(slug: $slug, name: $name, imageUrl: $imageUrl, brand: $brand)';
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other.runtimeType == runtimeType &&
            other is _$BookingBikeRefImpl &&
            (identical(other.slug, slug) || other.slug == slug) &&
            (identical(other.name, name) || other.name == name) &&
            (identical(other.imageUrl, imageUrl) ||
                other.imageUrl == imageUrl) &&
            (identical(other.brand, brand) || other.brand == brand));
  }

  @JsonKey(includeFromJson: false, includeToJson: false)
  @override
  int get hashCode => Object.hash(runtimeType, slug, name, imageUrl, brand);

  /// Create a copy of BookingBikeRef
  /// with the given fields replaced by the non-null parameter values.
  @JsonKey(includeFromJson: false, includeToJson: false)
  @override
  @pragma('vm:prefer-inline')
  _$$BookingBikeRefImplCopyWith<_$BookingBikeRefImpl> get copyWith =>
      __$$BookingBikeRefImplCopyWithImpl<_$BookingBikeRefImpl>(
        this,
        _$identity,
      );

  @override
  Map<String, dynamic> toJson() {
    return _$$BookingBikeRefImplToJson(this);
  }
}

abstract class _BookingBikeRef implements BookingBikeRef {
  const factory _BookingBikeRef({
    required final String slug,
    required final String name,
    required final String imageUrl,
    required final String brand,
  }) = _$BookingBikeRefImpl;

  factory _BookingBikeRef.fromJson(Map<String, dynamic> json) =
      _$BookingBikeRefImpl.fromJson;

  @override
  String get slug;
  @override
  String get name;
  @override
  String get imageUrl;
  @override
  String get brand;

  /// Create a copy of BookingBikeRef
  /// with the given fields replaced by the non-null parameter values.
  @override
  @JsonKey(includeFromJson: false, includeToJson: false)
  _$$BookingBikeRefImplCopyWith<_$BookingBikeRefImpl> get copyWith =>
      throw _privateConstructorUsedError;
}

BookingShop _$BookingShopFromJson(Map<String, dynamic> json) {
  return _BookingShop.fromJson(json);
}

/// @nodoc
mixin _$BookingShop {
  String get name => throw _privateConstructorUsedError;
  String? get address => throw _privateConstructorUsedError;
  String get city => throw _privateConstructorUsedError;
  String? get phone => throw _privateConstructorUsedError;
  double? get latitude => throw _privateConstructorUsedError;
  double? get longitude => throw _privateConstructorUsedError;

  /// Serializes this BookingShop to a JSON map.
  Map<String, dynamic> toJson() => throw _privateConstructorUsedError;

  /// Create a copy of BookingShop
  /// with the given fields replaced by the non-null parameter values.
  @JsonKey(includeFromJson: false, includeToJson: false)
  $BookingShopCopyWith<BookingShop> get copyWith =>
      throw _privateConstructorUsedError;
}

/// @nodoc
abstract class $BookingShopCopyWith<$Res> {
  factory $BookingShopCopyWith(
    BookingShop value,
    $Res Function(BookingShop) then,
  ) = _$BookingShopCopyWithImpl<$Res, BookingShop>;
  @useResult
  $Res call({
    String name,
    String? address,
    String city,
    String? phone,
    double? latitude,
    double? longitude,
  });
}

/// @nodoc
class _$BookingShopCopyWithImpl<$Res, $Val extends BookingShop>
    implements $BookingShopCopyWith<$Res> {
  _$BookingShopCopyWithImpl(this._value, this._then);

  // ignore: unused_field
  final $Val _value;
  // ignore: unused_field
  final $Res Function($Val) _then;

  /// Create a copy of BookingShop
  /// with the given fields replaced by the non-null parameter values.
  @pragma('vm:prefer-inline')
  @override
  $Res call({
    Object? name = null,
    Object? address = freezed,
    Object? city = null,
    Object? phone = freezed,
    Object? latitude = freezed,
    Object? longitude = freezed,
  }) {
    return _then(
      _value.copyWith(
            name: null == name
                ? _value.name
                : name // ignore: cast_nullable_to_non_nullable
                      as String,
            address: freezed == address
                ? _value.address
                : address // ignore: cast_nullable_to_non_nullable
                      as String?,
            city: null == city
                ? _value.city
                : city // ignore: cast_nullable_to_non_nullable
                      as String,
            phone: freezed == phone
                ? _value.phone
                : phone // ignore: cast_nullable_to_non_nullable
                      as String?,
            latitude: freezed == latitude
                ? _value.latitude
                : latitude // ignore: cast_nullable_to_non_nullable
                      as double?,
            longitude: freezed == longitude
                ? _value.longitude
                : longitude // ignore: cast_nullable_to_non_nullable
                      as double?,
          )
          as $Val,
    );
  }
}

/// @nodoc
abstract class _$$BookingShopImplCopyWith<$Res>
    implements $BookingShopCopyWith<$Res> {
  factory _$$BookingShopImplCopyWith(
    _$BookingShopImpl value,
    $Res Function(_$BookingShopImpl) then,
  ) = __$$BookingShopImplCopyWithImpl<$Res>;
  @override
  @useResult
  $Res call({
    String name,
    String? address,
    String city,
    String? phone,
    double? latitude,
    double? longitude,
  });
}

/// @nodoc
class __$$BookingShopImplCopyWithImpl<$Res>
    extends _$BookingShopCopyWithImpl<$Res, _$BookingShopImpl>
    implements _$$BookingShopImplCopyWith<$Res> {
  __$$BookingShopImplCopyWithImpl(
    _$BookingShopImpl _value,
    $Res Function(_$BookingShopImpl) _then,
  ) : super(_value, _then);

  /// Create a copy of BookingShop
  /// with the given fields replaced by the non-null parameter values.
  @pragma('vm:prefer-inline')
  @override
  $Res call({
    Object? name = null,
    Object? address = freezed,
    Object? city = null,
    Object? phone = freezed,
    Object? latitude = freezed,
    Object? longitude = freezed,
  }) {
    return _then(
      _$BookingShopImpl(
        name: null == name
            ? _value.name
            : name // ignore: cast_nullable_to_non_nullable
                  as String,
        address: freezed == address
            ? _value.address
            : address // ignore: cast_nullable_to_non_nullable
                  as String?,
        city: null == city
            ? _value.city
            : city // ignore: cast_nullable_to_non_nullable
                  as String,
        phone: freezed == phone
            ? _value.phone
            : phone // ignore: cast_nullable_to_non_nullable
                  as String?,
        latitude: freezed == latitude
            ? _value.latitude
            : latitude // ignore: cast_nullable_to_non_nullable
                  as double?,
        longitude: freezed == longitude
            ? _value.longitude
            : longitude // ignore: cast_nullable_to_non_nullable
                  as double?,
      ),
    );
  }
}

/// @nodoc
@JsonSerializable()
class _$BookingShopImpl implements _BookingShop {
  const _$BookingShopImpl({
    required this.name,
    this.address,
    required this.city,
    this.phone,
    this.latitude,
    this.longitude,
  });

  factory _$BookingShopImpl.fromJson(Map<String, dynamic> json) =>
      _$$BookingShopImplFromJson(json);

  @override
  final String name;
  @override
  final String? address;
  @override
  final String city;
  @override
  final String? phone;
  @override
  final double? latitude;
  @override
  final double? longitude;

  @override
  String toString() {
    return 'BookingShop(name: $name, address: $address, city: $city, phone: $phone, latitude: $latitude, longitude: $longitude)';
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other.runtimeType == runtimeType &&
            other is _$BookingShopImpl &&
            (identical(other.name, name) || other.name == name) &&
            (identical(other.address, address) || other.address == address) &&
            (identical(other.city, city) || other.city == city) &&
            (identical(other.phone, phone) || other.phone == phone) &&
            (identical(other.latitude, latitude) ||
                other.latitude == latitude) &&
            (identical(other.longitude, longitude) ||
                other.longitude == longitude));
  }

  @JsonKey(includeFromJson: false, includeToJson: false)
  @override
  int get hashCode =>
      Object.hash(runtimeType, name, address, city, phone, latitude, longitude);

  /// Create a copy of BookingShop
  /// with the given fields replaced by the non-null parameter values.
  @JsonKey(includeFromJson: false, includeToJson: false)
  @override
  @pragma('vm:prefer-inline')
  _$$BookingShopImplCopyWith<_$BookingShopImpl> get copyWith =>
      __$$BookingShopImplCopyWithImpl<_$BookingShopImpl>(this, _$identity);

  @override
  Map<String, dynamic> toJson() {
    return _$$BookingShopImplToJson(this);
  }
}

abstract class _BookingShop implements BookingShop {
  const factory _BookingShop({
    required final String name,
    final String? address,
    required final String city,
    final String? phone,
    final double? latitude,
    final double? longitude,
  }) = _$BookingShopImpl;

  factory _BookingShop.fromJson(Map<String, dynamic> json) =
      _$BookingShopImpl.fromJson;

  @override
  String get name;
  @override
  String? get address;
  @override
  String get city;
  @override
  String? get phone;
  @override
  double? get latitude;
  @override
  double? get longitude;

  /// Create a copy of BookingShop
  /// with the given fields replaced by the non-null parameter values.
  @override
  @JsonKey(includeFromJson: false, includeToJson: false)
  _$$BookingShopImplCopyWith<_$BookingShopImpl> get copyWith =>
      throw _privateConstructorUsedError;
}

BookingModel _$BookingModelFromJson(Map<String, dynamic> json) {
  return _BookingModel.fromJson(json);
}

/// @nodoc
mixin _$BookingModel {
  String get id => throw _privateConstructorUsedError;
  String get status => throw _privateConstructorUsedError;
  String get startDate => throw _privateConstructorUsedError;
  String get endDate => throw _privateConstructorUsedError;
  num get totalPrice => throw _privateConstructorUsedError;
  String get pickupCity => throw _privateConstructorUsedError;
  String get createdAt => throw _privateConstructorUsedError;
  BookingBikeRef get bike => throw _privateConstructorUsedError;
  bool get hasReview =>
      throw _privateConstructorUsedError; // --- ADR-117 (absent on older servers: all optional) ---
  num? get dailyRate => throw _privateConstructorUsedError;
  int? get rentalDays => throw _privateConstructorUsedError;
  num? get securityDeposit => throw _privateConstructorUsedError;
  String? get acceptBy => throw _privateConstructorUsedError;
  String? get cancelReason => throw _privateConstructorUsedError;
  String? get cancelNote => throw _privateConstructorUsedError;
  String get paymentStatus => throw _privateConstructorUsedError;
  BookingShop? get shop =>
      throw _privateConstructorUsedError; // --- ADR-119 (absent on older servers: all optional) ---
  /// The 4-digit code the rider tells the shop at pickup. Only while CONFIRMED.
  String? get pickupOtp => throw _privateConstructorUsedError;
  String? get handedOverAt => throw _privateConstructorUsedError;
  String? get returnedAt => throw _privateConstructorUsedError;
  num? get depositCollected => throw _privateConstructorUsedError;
  num? get depositReturned => throw _privateConstructorUsedError;

  /// Rental + extra cost, set when the bike is returned.
  num? get finalAmount => throw _privateConstructorUsedError;

  /// What the shop added at return (late, extra km, damage…) and what it was for (ADR-120).
  num? get extraCharge => throw _privateConstructorUsedError;
  String? get extraChargeNote => throw _privateConstructorUsedError;

  /// Serializes this BookingModel to a JSON map.
  Map<String, dynamic> toJson() => throw _privateConstructorUsedError;

  /// Create a copy of BookingModel
  /// with the given fields replaced by the non-null parameter values.
  @JsonKey(includeFromJson: false, includeToJson: false)
  $BookingModelCopyWith<BookingModel> get copyWith =>
      throw _privateConstructorUsedError;
}

/// @nodoc
abstract class $BookingModelCopyWith<$Res> {
  factory $BookingModelCopyWith(
    BookingModel value,
    $Res Function(BookingModel) then,
  ) = _$BookingModelCopyWithImpl<$Res, BookingModel>;
  @useResult
  $Res call({
    String id,
    String status,
    String startDate,
    String endDate,
    num totalPrice,
    String pickupCity,
    String createdAt,
    BookingBikeRef bike,
    bool hasReview,
    num? dailyRate,
    int? rentalDays,
    num? securityDeposit,
    String? acceptBy,
    String? cancelReason,
    String? cancelNote,
    String paymentStatus,
    BookingShop? shop,
    String? pickupOtp,
    String? handedOverAt,
    String? returnedAt,
    num? depositCollected,
    num? depositReturned,
    num? finalAmount,
    num? extraCharge,
    String? extraChargeNote,
  });

  $BookingBikeRefCopyWith<$Res> get bike;
  $BookingShopCopyWith<$Res>? get shop;
}

/// @nodoc
class _$BookingModelCopyWithImpl<$Res, $Val extends BookingModel>
    implements $BookingModelCopyWith<$Res> {
  _$BookingModelCopyWithImpl(this._value, this._then);

  // ignore: unused_field
  final $Val _value;
  // ignore: unused_field
  final $Res Function($Val) _then;

  /// Create a copy of BookingModel
  /// with the given fields replaced by the non-null parameter values.
  @pragma('vm:prefer-inline')
  @override
  $Res call({
    Object? id = null,
    Object? status = null,
    Object? startDate = null,
    Object? endDate = null,
    Object? totalPrice = null,
    Object? pickupCity = null,
    Object? createdAt = null,
    Object? bike = null,
    Object? hasReview = null,
    Object? dailyRate = freezed,
    Object? rentalDays = freezed,
    Object? securityDeposit = freezed,
    Object? acceptBy = freezed,
    Object? cancelReason = freezed,
    Object? cancelNote = freezed,
    Object? paymentStatus = null,
    Object? shop = freezed,
    Object? pickupOtp = freezed,
    Object? handedOverAt = freezed,
    Object? returnedAt = freezed,
    Object? depositCollected = freezed,
    Object? depositReturned = freezed,
    Object? finalAmount = freezed,
    Object? extraCharge = freezed,
    Object? extraChargeNote = freezed,
  }) {
    return _then(
      _value.copyWith(
            id: null == id
                ? _value.id
                : id // ignore: cast_nullable_to_non_nullable
                      as String,
            status: null == status
                ? _value.status
                : status // ignore: cast_nullable_to_non_nullable
                      as String,
            startDate: null == startDate
                ? _value.startDate
                : startDate // ignore: cast_nullable_to_non_nullable
                      as String,
            endDate: null == endDate
                ? _value.endDate
                : endDate // ignore: cast_nullable_to_non_nullable
                      as String,
            totalPrice: null == totalPrice
                ? _value.totalPrice
                : totalPrice // ignore: cast_nullable_to_non_nullable
                      as num,
            pickupCity: null == pickupCity
                ? _value.pickupCity
                : pickupCity // ignore: cast_nullable_to_non_nullable
                      as String,
            createdAt: null == createdAt
                ? _value.createdAt
                : createdAt // ignore: cast_nullable_to_non_nullable
                      as String,
            bike: null == bike
                ? _value.bike
                : bike // ignore: cast_nullable_to_non_nullable
                      as BookingBikeRef,
            hasReview: null == hasReview
                ? _value.hasReview
                : hasReview // ignore: cast_nullable_to_non_nullable
                      as bool,
            dailyRate: freezed == dailyRate
                ? _value.dailyRate
                : dailyRate // ignore: cast_nullable_to_non_nullable
                      as num?,
            rentalDays: freezed == rentalDays
                ? _value.rentalDays
                : rentalDays // ignore: cast_nullable_to_non_nullable
                      as int?,
            securityDeposit: freezed == securityDeposit
                ? _value.securityDeposit
                : securityDeposit // ignore: cast_nullable_to_non_nullable
                      as num?,
            acceptBy: freezed == acceptBy
                ? _value.acceptBy
                : acceptBy // ignore: cast_nullable_to_non_nullable
                      as String?,
            cancelReason: freezed == cancelReason
                ? _value.cancelReason
                : cancelReason // ignore: cast_nullable_to_non_nullable
                      as String?,
            cancelNote: freezed == cancelNote
                ? _value.cancelNote
                : cancelNote // ignore: cast_nullable_to_non_nullable
                      as String?,
            paymentStatus: null == paymentStatus
                ? _value.paymentStatus
                : paymentStatus // ignore: cast_nullable_to_non_nullable
                      as String,
            shop: freezed == shop
                ? _value.shop
                : shop // ignore: cast_nullable_to_non_nullable
                      as BookingShop?,
            pickupOtp: freezed == pickupOtp
                ? _value.pickupOtp
                : pickupOtp // ignore: cast_nullable_to_non_nullable
                      as String?,
            handedOverAt: freezed == handedOverAt
                ? _value.handedOverAt
                : handedOverAt // ignore: cast_nullable_to_non_nullable
                      as String?,
            returnedAt: freezed == returnedAt
                ? _value.returnedAt
                : returnedAt // ignore: cast_nullable_to_non_nullable
                      as String?,
            depositCollected: freezed == depositCollected
                ? _value.depositCollected
                : depositCollected // ignore: cast_nullable_to_non_nullable
                      as num?,
            depositReturned: freezed == depositReturned
                ? _value.depositReturned
                : depositReturned // ignore: cast_nullable_to_non_nullable
                      as num?,
            finalAmount: freezed == finalAmount
                ? _value.finalAmount
                : finalAmount // ignore: cast_nullable_to_non_nullable
                      as num?,
            extraCharge: freezed == extraCharge
                ? _value.extraCharge
                : extraCharge // ignore: cast_nullable_to_non_nullable
                      as num?,
            extraChargeNote: freezed == extraChargeNote
                ? _value.extraChargeNote
                : extraChargeNote // ignore: cast_nullable_to_non_nullable
                      as String?,
          )
          as $Val,
    );
  }

  /// Create a copy of BookingModel
  /// with the given fields replaced by the non-null parameter values.
  @override
  @pragma('vm:prefer-inline')
  $BookingBikeRefCopyWith<$Res> get bike {
    return $BookingBikeRefCopyWith<$Res>(_value.bike, (value) {
      return _then(_value.copyWith(bike: value) as $Val);
    });
  }

  /// Create a copy of BookingModel
  /// with the given fields replaced by the non-null parameter values.
  @override
  @pragma('vm:prefer-inline')
  $BookingShopCopyWith<$Res>? get shop {
    if (_value.shop == null) {
      return null;
    }

    return $BookingShopCopyWith<$Res>(_value.shop!, (value) {
      return _then(_value.copyWith(shop: value) as $Val);
    });
  }
}

/// @nodoc
abstract class _$$BookingModelImplCopyWith<$Res>
    implements $BookingModelCopyWith<$Res> {
  factory _$$BookingModelImplCopyWith(
    _$BookingModelImpl value,
    $Res Function(_$BookingModelImpl) then,
  ) = __$$BookingModelImplCopyWithImpl<$Res>;
  @override
  @useResult
  $Res call({
    String id,
    String status,
    String startDate,
    String endDate,
    num totalPrice,
    String pickupCity,
    String createdAt,
    BookingBikeRef bike,
    bool hasReview,
    num? dailyRate,
    int? rentalDays,
    num? securityDeposit,
    String? acceptBy,
    String? cancelReason,
    String? cancelNote,
    String paymentStatus,
    BookingShop? shop,
    String? pickupOtp,
    String? handedOverAt,
    String? returnedAt,
    num? depositCollected,
    num? depositReturned,
    num? finalAmount,
    num? extraCharge,
    String? extraChargeNote,
  });

  @override
  $BookingBikeRefCopyWith<$Res> get bike;
  @override
  $BookingShopCopyWith<$Res>? get shop;
}

/// @nodoc
class __$$BookingModelImplCopyWithImpl<$Res>
    extends _$BookingModelCopyWithImpl<$Res, _$BookingModelImpl>
    implements _$$BookingModelImplCopyWith<$Res> {
  __$$BookingModelImplCopyWithImpl(
    _$BookingModelImpl _value,
    $Res Function(_$BookingModelImpl) _then,
  ) : super(_value, _then);

  /// Create a copy of BookingModel
  /// with the given fields replaced by the non-null parameter values.
  @pragma('vm:prefer-inline')
  @override
  $Res call({
    Object? id = null,
    Object? status = null,
    Object? startDate = null,
    Object? endDate = null,
    Object? totalPrice = null,
    Object? pickupCity = null,
    Object? createdAt = null,
    Object? bike = null,
    Object? hasReview = null,
    Object? dailyRate = freezed,
    Object? rentalDays = freezed,
    Object? securityDeposit = freezed,
    Object? acceptBy = freezed,
    Object? cancelReason = freezed,
    Object? cancelNote = freezed,
    Object? paymentStatus = null,
    Object? shop = freezed,
    Object? pickupOtp = freezed,
    Object? handedOverAt = freezed,
    Object? returnedAt = freezed,
    Object? depositCollected = freezed,
    Object? depositReturned = freezed,
    Object? finalAmount = freezed,
    Object? extraCharge = freezed,
    Object? extraChargeNote = freezed,
  }) {
    return _then(
      _$BookingModelImpl(
        id: null == id
            ? _value.id
            : id // ignore: cast_nullable_to_non_nullable
                  as String,
        status: null == status
            ? _value.status
            : status // ignore: cast_nullable_to_non_nullable
                  as String,
        startDate: null == startDate
            ? _value.startDate
            : startDate // ignore: cast_nullable_to_non_nullable
                  as String,
        endDate: null == endDate
            ? _value.endDate
            : endDate // ignore: cast_nullable_to_non_nullable
                  as String,
        totalPrice: null == totalPrice
            ? _value.totalPrice
            : totalPrice // ignore: cast_nullable_to_non_nullable
                  as num,
        pickupCity: null == pickupCity
            ? _value.pickupCity
            : pickupCity // ignore: cast_nullable_to_non_nullable
                  as String,
        createdAt: null == createdAt
            ? _value.createdAt
            : createdAt // ignore: cast_nullable_to_non_nullable
                  as String,
        bike: null == bike
            ? _value.bike
            : bike // ignore: cast_nullable_to_non_nullable
                  as BookingBikeRef,
        hasReview: null == hasReview
            ? _value.hasReview
            : hasReview // ignore: cast_nullable_to_non_nullable
                  as bool,
        dailyRate: freezed == dailyRate
            ? _value.dailyRate
            : dailyRate // ignore: cast_nullable_to_non_nullable
                  as num?,
        rentalDays: freezed == rentalDays
            ? _value.rentalDays
            : rentalDays // ignore: cast_nullable_to_non_nullable
                  as int?,
        securityDeposit: freezed == securityDeposit
            ? _value.securityDeposit
            : securityDeposit // ignore: cast_nullable_to_non_nullable
                  as num?,
        acceptBy: freezed == acceptBy
            ? _value.acceptBy
            : acceptBy // ignore: cast_nullable_to_non_nullable
                  as String?,
        cancelReason: freezed == cancelReason
            ? _value.cancelReason
            : cancelReason // ignore: cast_nullable_to_non_nullable
                  as String?,
        cancelNote: freezed == cancelNote
            ? _value.cancelNote
            : cancelNote // ignore: cast_nullable_to_non_nullable
                  as String?,
        paymentStatus: null == paymentStatus
            ? _value.paymentStatus
            : paymentStatus // ignore: cast_nullable_to_non_nullable
                  as String,
        shop: freezed == shop
            ? _value.shop
            : shop // ignore: cast_nullable_to_non_nullable
                  as BookingShop?,
        pickupOtp: freezed == pickupOtp
            ? _value.pickupOtp
            : pickupOtp // ignore: cast_nullable_to_non_nullable
                  as String?,
        handedOverAt: freezed == handedOverAt
            ? _value.handedOverAt
            : handedOverAt // ignore: cast_nullable_to_non_nullable
                  as String?,
        returnedAt: freezed == returnedAt
            ? _value.returnedAt
            : returnedAt // ignore: cast_nullable_to_non_nullable
                  as String?,
        depositCollected: freezed == depositCollected
            ? _value.depositCollected
            : depositCollected // ignore: cast_nullable_to_non_nullable
                  as num?,
        depositReturned: freezed == depositReturned
            ? _value.depositReturned
            : depositReturned // ignore: cast_nullable_to_non_nullable
                  as num?,
        finalAmount: freezed == finalAmount
            ? _value.finalAmount
            : finalAmount // ignore: cast_nullable_to_non_nullable
                  as num?,
        extraCharge: freezed == extraCharge
            ? _value.extraCharge
            : extraCharge // ignore: cast_nullable_to_non_nullable
                  as num?,
        extraChargeNote: freezed == extraChargeNote
            ? _value.extraChargeNote
            : extraChargeNote // ignore: cast_nullable_to_non_nullable
                  as String?,
      ),
    );
  }
}

/// @nodoc
@JsonSerializable()
class _$BookingModelImpl implements _BookingModel {
  const _$BookingModelImpl({
    required this.id,
    required this.status,
    required this.startDate,
    required this.endDate,
    required this.totalPrice,
    required this.pickupCity,
    required this.createdAt,
    required this.bike,
    required this.hasReview,
    this.dailyRate,
    this.rentalDays,
    this.securityDeposit,
    this.acceptBy,
    this.cancelReason,
    this.cancelNote,
    this.paymentStatus = 'UNPAID',
    this.shop,
    this.pickupOtp,
    this.handedOverAt,
    this.returnedAt,
    this.depositCollected,
    this.depositReturned,
    this.finalAmount,
    this.extraCharge,
    this.extraChargeNote,
  });

  factory _$BookingModelImpl.fromJson(Map<String, dynamic> json) =>
      _$$BookingModelImplFromJson(json);

  @override
  final String id;
  @override
  final String status;
  @override
  final String startDate;
  @override
  final String endDate;
  @override
  final num totalPrice;
  @override
  final String pickupCity;
  @override
  final String createdAt;
  @override
  final BookingBikeRef bike;
  @override
  final bool hasReview;
  // --- ADR-117 (absent on older servers: all optional) ---
  @override
  final num? dailyRate;
  @override
  final int? rentalDays;
  @override
  final num? securityDeposit;
  @override
  final String? acceptBy;
  @override
  final String? cancelReason;
  @override
  final String? cancelNote;
  @override
  @JsonKey()
  final String paymentStatus;
  @override
  final BookingShop? shop;
  // --- ADR-119 (absent on older servers: all optional) ---
  /// The 4-digit code the rider tells the shop at pickup. Only while CONFIRMED.
  @override
  final String? pickupOtp;
  @override
  final String? handedOverAt;
  @override
  final String? returnedAt;
  @override
  final num? depositCollected;
  @override
  final num? depositReturned;

  /// Rental + extra cost, set when the bike is returned.
  @override
  final num? finalAmount;

  /// What the shop added at return (late, extra km, damage…) and what it was for (ADR-120).
  @override
  final num? extraCharge;
  @override
  final String? extraChargeNote;

  @override
  String toString() {
    return 'BookingModel(id: $id, status: $status, startDate: $startDate, endDate: $endDate, totalPrice: $totalPrice, pickupCity: $pickupCity, createdAt: $createdAt, bike: $bike, hasReview: $hasReview, dailyRate: $dailyRate, rentalDays: $rentalDays, securityDeposit: $securityDeposit, acceptBy: $acceptBy, cancelReason: $cancelReason, cancelNote: $cancelNote, paymentStatus: $paymentStatus, shop: $shop, pickupOtp: $pickupOtp, handedOverAt: $handedOverAt, returnedAt: $returnedAt, depositCollected: $depositCollected, depositReturned: $depositReturned, finalAmount: $finalAmount, extraCharge: $extraCharge, extraChargeNote: $extraChargeNote)';
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other.runtimeType == runtimeType &&
            other is _$BookingModelImpl &&
            (identical(other.id, id) || other.id == id) &&
            (identical(other.status, status) || other.status == status) &&
            (identical(other.startDate, startDate) ||
                other.startDate == startDate) &&
            (identical(other.endDate, endDate) || other.endDate == endDate) &&
            (identical(other.totalPrice, totalPrice) ||
                other.totalPrice == totalPrice) &&
            (identical(other.pickupCity, pickupCity) ||
                other.pickupCity == pickupCity) &&
            (identical(other.createdAt, createdAt) ||
                other.createdAt == createdAt) &&
            (identical(other.bike, bike) || other.bike == bike) &&
            (identical(other.hasReview, hasReview) ||
                other.hasReview == hasReview) &&
            (identical(other.dailyRate, dailyRate) ||
                other.dailyRate == dailyRate) &&
            (identical(other.rentalDays, rentalDays) ||
                other.rentalDays == rentalDays) &&
            (identical(other.securityDeposit, securityDeposit) ||
                other.securityDeposit == securityDeposit) &&
            (identical(other.acceptBy, acceptBy) ||
                other.acceptBy == acceptBy) &&
            (identical(other.cancelReason, cancelReason) ||
                other.cancelReason == cancelReason) &&
            (identical(other.cancelNote, cancelNote) ||
                other.cancelNote == cancelNote) &&
            (identical(other.paymentStatus, paymentStatus) ||
                other.paymentStatus == paymentStatus) &&
            (identical(other.shop, shop) || other.shop == shop) &&
            (identical(other.pickupOtp, pickupOtp) ||
                other.pickupOtp == pickupOtp) &&
            (identical(other.handedOverAt, handedOverAt) ||
                other.handedOverAt == handedOverAt) &&
            (identical(other.returnedAt, returnedAt) ||
                other.returnedAt == returnedAt) &&
            (identical(other.depositCollected, depositCollected) ||
                other.depositCollected == depositCollected) &&
            (identical(other.depositReturned, depositReturned) ||
                other.depositReturned == depositReturned) &&
            (identical(other.finalAmount, finalAmount) ||
                other.finalAmount == finalAmount) &&
            (identical(other.extraCharge, extraCharge) ||
                other.extraCharge == extraCharge) &&
            (identical(other.extraChargeNote, extraChargeNote) ||
                other.extraChargeNote == extraChargeNote));
  }

  @JsonKey(includeFromJson: false, includeToJson: false)
  @override
  int get hashCode => Object.hashAll([
    runtimeType,
    id,
    status,
    startDate,
    endDate,
    totalPrice,
    pickupCity,
    createdAt,
    bike,
    hasReview,
    dailyRate,
    rentalDays,
    securityDeposit,
    acceptBy,
    cancelReason,
    cancelNote,
    paymentStatus,
    shop,
    pickupOtp,
    handedOverAt,
    returnedAt,
    depositCollected,
    depositReturned,
    finalAmount,
    extraCharge,
    extraChargeNote,
  ]);

  /// Create a copy of BookingModel
  /// with the given fields replaced by the non-null parameter values.
  @JsonKey(includeFromJson: false, includeToJson: false)
  @override
  @pragma('vm:prefer-inline')
  _$$BookingModelImplCopyWith<_$BookingModelImpl> get copyWith =>
      __$$BookingModelImplCopyWithImpl<_$BookingModelImpl>(this, _$identity);

  @override
  Map<String, dynamic> toJson() {
    return _$$BookingModelImplToJson(this);
  }
}

abstract class _BookingModel implements BookingModel {
  const factory _BookingModel({
    required final String id,
    required final String status,
    required final String startDate,
    required final String endDate,
    required final num totalPrice,
    required final String pickupCity,
    required final String createdAt,
    required final BookingBikeRef bike,
    required final bool hasReview,
    final num? dailyRate,
    final int? rentalDays,
    final num? securityDeposit,
    final String? acceptBy,
    final String? cancelReason,
    final String? cancelNote,
    final String paymentStatus,
    final BookingShop? shop,
    final String? pickupOtp,
    final String? handedOverAt,
    final String? returnedAt,
    final num? depositCollected,
    final num? depositReturned,
    final num? finalAmount,
    final num? extraCharge,
    final String? extraChargeNote,
  }) = _$BookingModelImpl;

  factory _BookingModel.fromJson(Map<String, dynamic> json) =
      _$BookingModelImpl.fromJson;

  @override
  String get id;
  @override
  String get status;
  @override
  String get startDate;
  @override
  String get endDate;
  @override
  num get totalPrice;
  @override
  String get pickupCity;
  @override
  String get createdAt;
  @override
  BookingBikeRef get bike;
  @override
  bool get hasReview; // --- ADR-117 (absent on older servers: all optional) ---
  @override
  num? get dailyRate;
  @override
  int? get rentalDays;
  @override
  num? get securityDeposit;
  @override
  String? get acceptBy;
  @override
  String? get cancelReason;
  @override
  String? get cancelNote;
  @override
  String get paymentStatus;
  @override
  BookingShop? get shop; // --- ADR-119 (absent on older servers: all optional) ---
  /// The 4-digit code the rider tells the shop at pickup. Only while CONFIRMED.
  @override
  String? get pickupOtp;
  @override
  String? get handedOverAt;
  @override
  String? get returnedAt;
  @override
  num? get depositCollected;
  @override
  num? get depositReturned;

  /// Rental + extra cost, set when the bike is returned.
  @override
  num? get finalAmount;

  /// What the shop added at return (late, extra km, damage…) and what it was for (ADR-120).
  @override
  num? get extraCharge;
  @override
  String? get extraChargeNote;

  /// Create a copy of BookingModel
  /// with the given fields replaced by the non-null parameter values.
  @override
  @JsonKey(includeFromJson: false, includeToJson: false)
  _$$BookingModelImplCopyWith<_$BookingModelImpl> get copyWith =>
      throw _privateConstructorUsedError;
}
