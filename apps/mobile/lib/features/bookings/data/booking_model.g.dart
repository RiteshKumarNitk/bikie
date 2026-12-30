// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'booking_model.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

_$BookingBikeRefImpl _$$BookingBikeRefImplFromJson(Map<String, dynamic> json) =>
    _$BookingBikeRefImpl(
      slug: json['slug'] as String,
      name: json['name'] as String,
      imageUrl: json['imageUrl'] as String,
      brand: json['brand'] as String,
    );

Map<String, dynamic> _$$BookingBikeRefImplToJson(
  _$BookingBikeRefImpl instance,
) => <String, dynamic>{
  'slug': instance.slug,
  'name': instance.name,
  'imageUrl': instance.imageUrl,
  'brand': instance.brand,
};

_$BookingShopImpl _$$BookingShopImplFromJson(Map<String, dynamic> json) =>
    _$BookingShopImpl(
      name: json['name'] as String,
      address: json['address'] as String?,
      city: json['city'] as String,
      phone: json['phone'] as String?,
      latitude: (json['latitude'] as num?)?.toDouble(),
      longitude: (json['longitude'] as num?)?.toDouble(),
    );

Map<String, dynamic> _$$BookingShopImplToJson(_$BookingShopImpl instance) =>
    <String, dynamic>{
      'name': instance.name,
      'address': instance.address,
      'city': instance.city,
      'phone': instance.phone,
      'latitude': instance.latitude,
      'longitude': instance.longitude,
    };

_$BookingModelImpl _$$BookingModelImplFromJson(Map<String, dynamic> json) =>
    _$BookingModelImpl(
      id: json['id'] as String,
      status: json['status'] as String,
      startDate: json['startDate'] as String,
      endDate: json['endDate'] as String,
      totalPrice: json['totalPrice'] as num,
      pickupCity: json['pickupCity'] as String,
      createdAt: json['createdAt'] as String,
      bike: BookingBikeRef.fromJson(json['bike'] as Map<String, dynamic>),
      hasReview: json['hasReview'] as bool,
      dailyRate: json['dailyRate'] as num?,
      rentalDays: (json['rentalDays'] as num?)?.toInt(),
      securityDeposit: json['securityDeposit'] as num?,
      acceptBy: json['acceptBy'] as String?,
      cancelReason: json['cancelReason'] as String?,
      cancelNote: json['cancelNote'] as String?,
      paymentStatus: json['paymentStatus'] as String? ?? 'UNPAID',
      shop: json['shop'] == null
          ? null
          : BookingShop.fromJson(json['shop'] as Map<String, dynamic>),
      pickupOtp: json['pickupOtp'] as String?,
      handedOverAt: json['handedOverAt'] as String?,
      returnedAt: json['returnedAt'] as String?,
      depositCollected: json['depositCollected'] as num?,
      depositReturned: json['depositReturned'] as num?,
      finalAmount: json['finalAmount'] as num?,
      extraCharge: json['extraCharge'] as num?,
      extraChargeNote: json['extraChargeNote'] as String?,
    );

Map<String, dynamic> _$$BookingModelImplToJson(_$BookingModelImpl instance) =>
    <String, dynamic>{
      'id': instance.id,
      'status': instance.status,
      'startDate': instance.startDate,
      'endDate': instance.endDate,
      'totalPrice': instance.totalPrice,
      'pickupCity': instance.pickupCity,
      'createdAt': instance.createdAt,
      'bike': instance.bike,
      'hasReview': instance.hasReview,
      'dailyRate': instance.dailyRate,
      'rentalDays': instance.rentalDays,
      'securityDeposit': instance.securityDeposit,
      'acceptBy': instance.acceptBy,
      'cancelReason': instance.cancelReason,
      'cancelNote': instance.cancelNote,
      'paymentStatus': instance.paymentStatus,
      'shop': instance.shop,
      'pickupOtp': instance.pickupOtp,
      'handedOverAt': instance.handedOverAt,
      'returnedAt': instance.returnedAt,
      'depositCollected': instance.depositCollected,
      'depositReturned': instance.depositReturned,
      'finalAmount': instance.finalAmount,
      'extraCharge': instance.extraCharge,
      'extraChargeNote': instance.extraChargeNote,
    };
