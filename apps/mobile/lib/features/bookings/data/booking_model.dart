import 'package:freezed_annotation/freezed_annotation.dart';

part 'booking_model.freezed.dart';
part 'booking_model.g.dart';

@freezed
class BookingBikeRef with _$BookingBikeRef {
  const factory BookingBikeRef({
    required String slug,
    required String name,
    required String imageUrl,
    required String brand,
  }) = _BookingBikeRef;

  factory BookingBikeRef.fromJson(Map<String, dynamic> json) => _$BookingBikeRefFromJson(json);
}

/// ADR-117 — where to pick the bike up. The server only sends it once the booking is CONFIRMED
/// or ACTIVE.
@freezed
class BookingShop with _$BookingShop {
  const factory BookingShop({
    required String name,
    String? address,
    required String city,
    String? phone,
    double? latitude,
    double? longitude,
  }) = _BookingShop;

  factory BookingShop.fromJson(Map<String, dynamic> json) => _$BookingShopFromJson(json);
}

/// Mirrors `packages/types/src/booking.ts` `BookingDTO`.
@freezed
class BookingModel with _$BookingModel {
  const factory BookingModel({
    required String id,
    required String status,
    required String startDate,
    required String endDate,
    required num totalPrice,
    required String pickupCity,
    required String createdAt,
    required BookingBikeRef bike,
    required bool hasReview,
    // --- ADR-117 (absent on older servers: all optional) ---
    num? dailyRate,
    int? rentalDays,
    num? securityDeposit,
    String? acceptBy,
    String? cancelReason,
    String? cancelNote,
    @Default('UNPAID') String paymentStatus,
    BookingShop? shop,
    // --- ADR-119 (absent on older servers: all optional) ---
    /// The 4-digit code the rider tells the shop at pickup. Only while CONFIRMED.
    String? pickupOtp,
    String? handedOverAt,
    String? returnedAt,
    num? depositCollected,
    num? depositReturned,
    /// Rental + extra cost, set when the bike is returned.
    num? finalAmount,
    /// What the shop added at return (late, extra km, damage…) and what it was for (ADR-120).
    num? extraCharge,
    String? extraChargeNote,
  }) = _BookingModel;

  factory BookingModel.fromJson(Map<String, dynamic> json) => _$BookingModelFromJson(json);
}
