import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_guard.dart';
import '../../../core/network/dio_client.dart';
import 'partner_fleet_models.dart';

final partnerFleetRepositoryProvider = Provider<PartnerFleetRepository>((ref) {
  return PartnerFleetRepository(ref.watch(dioProvider));
});

/// A Service Provider's own bikes and the bookings on them: `/api/partner/bikes[/:id]`,
/// `/api/partner/bookings[/:id]`.
class PartnerFleetRepository {
  PartnerFleetRepository(this._dio);

  final Dio _dio;

  /// `GET /api/partner/profile` → `features` — which operational screens this provider gets.
  Future<PartnerFeatures> getFeatures() {
    return apiGuard(() async {
      final res = await _dio.get('/api/partner/profile');
      return PartnerFeatures.fromJson(res.data['features']);
    });
  }

  Future<List<FleetBikeSummary>> getMyBikes() {
    return apiGuard(() async {
      final res = await _dio.get('/api/partner/bikes');
      return (res.data['bikes'] as List).map((e) => FleetBikeSummary.fromJson(e as Map<String, dynamic>)).toList();
    });
  }

  Future<FleetBikeInput> getBike(String id) {
    return apiGuard(() async {
      final res = await _dio.get('/api/partner/bikes/$id');
      return FleetBikeInput.fromJson(res.data['bike'] as Map<String, dynamic>);
    });
  }

  /// [status] DRAFT saves an unfinished listing; LIVE publishes (the server answers 422
  /// `LISTING_INCOMPLETE` with a readable message when something is missing).
  Future<void> createBike(FleetBikeInput input, {ListingStatus? status}) {
    return apiGuard(() => _dio.post('/api/partner/bikes', data: input.toJson(sendStatus: status)));
  }

  Future<void> updateBike(String id, FleetBikeInput input, {ListingStatus? status}) {
    return apiGuard(() => _dio.patch('/api/partner/bikes/$id', data: input.toJson(sendStatus: status)));
  }

  /// ADR-116 — publish a draft, pause or resume. HIDDEN can only be set by BIKIE.
  Future<void> setListingStatus(String id, ListingStatus status) {
    return apiGuard(() => _dio.patch('/api/partner/bikes/$id', data: {'listingStatus': status.wire}));
  }

  Future<List<BikeBlock>> getBlocks(String bikeId) {
    return apiGuard(() async {
      final res = await _dio.get('/api/partner/bikes/$bikeId/blocks');
      return (res.data['blocks'] as List).map((e) => BikeBlock.fromJson(e as Map<String, dynamic>)).toList();
    });
  }

  /// Blocks whole days, both inclusive (India time on the server).
  Future<void> addBlock(String bikeId, {required DateTime firstDay, required DateTime lastDay, String? reason}) {
    return apiGuard(
      () => _dio.post('/api/partner/bikes/$bikeId/blocks', data: {
        'startDay': apiDay(firstDay),
        'endDay': apiDay(lastDay),
        if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
      }),
    );
  }

  Future<void> removeBlock(String bikeId, String blockId) {
    return apiGuard(() => _dio.delete('/api/partner/bikes/$bikeId/blocks/$blockId'));
  }

  Future<List<BikeDocument>> getDocuments(String bikeId) {
    return apiGuard(() async {
      final res = await _dio.get('/api/partner/bikes/$bikeId/documents');
      return (res.data['documents'] as List)
          .map((e) => BikeDocument.fromJson(e as Map<String, dynamic>))
          .whereType<BikeDocument>()
          .toList();
    });
  }

  /// Uploads or replaces one paper; [validTill] is the last valid day printed on it.
  Future<void> uploadDocument(String bikeId, BikeDocumentType type, File file, {DateTime? validTill}) {
    return apiGuard(() async {
      final data = FormData.fromMap({
        'type': type.wire,
        if (validTill != null) 'expiresOn': apiDay(validTill),
        'file': await MultipartFile.fromFile(file.path),
      });
      await _dio.post('/api/partner/bikes/$bikeId/documents', data: data);
    });
  }

  Future<void> deleteDocument(String bikeId, BikeDocumentType type) {
    return apiGuard(() => _dio.delete('/api/partner/bikes/$bikeId/documents/${type.wire}'));
  }

  Future<void> deleteBike(String id) {
    return apiGuard(() => _dio.delete('/api/partner/bikes/$id'));
  }

  /// ADR-120 — `GET /api/bike-models`: the shared make + model list (active models only).
  Future<List<BikeModelOption>> getBikeModels() {
    return apiGuard(() async {
      final res = await _dio.get('/api/bike-models');
      return (res.data['models'] as List).map((e) => BikeModelOption.fromJson(e as Map<String, dynamic>)).toList();
    });
  }

  Future<List<PartnerBooking>> getBookings() {
    return apiGuard(() async {
      final res = await _dio.get('/api/partner/bookings');
      return (res.data['bookings'] as List).map((e) => PartnerBooking.fromJson(e as Map<String, dynamic>)).toList();
    });
  }

  /// ADR-117: [noShow] marks a confirmed booking's rider as not turning up (after pickup time);
  /// [note] is shown to the rider with a decline or cancel.
  Future<void> updateBookingStatus(String bookingId, String status, {bool noShow = false, String? note}) {
    return apiGuard(
      () => _dio.patch(
        '/api/partner/bookings/$bookingId',
        data: {
          'status': status,
          if (noShow) 'reason': 'NO_SHOW',
          if (note != null && note.trim().isNotEmpty) 'note': note.trim(),
        },
      ),
    );
  }

  /// ADR-117 — record that the rider paid at the shop.
  Future<void> markPaid(String bookingId) {
    return apiGuard(() => _dio.post('/api/partner/bookings/$bookingId/paid'));
  }

  // --- ADR-119: handover and return (JSON, no photos) ---

  /// `POST /api/partner/bookings/:id/handover`. A wrong code comes back as an [ApiException] with
  /// `errorCode` WRONG_OTP (or OTP_LOCKED after five).
  Future<void> handOver(
    String bookingId, {
    required String otp,
    required String licenceNumber,
    required int odometerKm,
    required String fuelLevel,
    double? depositCollected,
    String? note,
  }) {
    return apiGuard(
      () => _dio.post(
        '/api/partner/bookings/$bookingId/handover',
        data: {
          'otp': otp,
          'licenceNumber': licenceNumber,
          'odometerKm': odometerKm,
          'fuelLevel': fuelLevel,
          if (depositCollected != null) 'depositCollected': depositCollected,
          if (note != null && note.trim().isNotEmpty) 'note': note.trim(),
        },
      ),
    );
  }

  /// `POST /api/partner/bookings/:id/return`. [extraCharge] is whatever the shop adds for late
  /// return, extra km, damage… and needs [extraChargeNote]. [depositReturned] left null means
  /// deposit minus the extra charge.
  Future<ReturnResult> returnBike(
    String bookingId, {
    required int odometerKm,
    required String fuelLevel,
    double? extraCharge,
    String? extraChargeNote,
    double? depositReturned,
    String? note,
  }) {
    return apiGuard(() async {
      final res = await _dio.post(
        '/api/partner/bookings/$bookingId/return',
        data: {
          'odometerKm': odometerKm,
          'fuelLevel': fuelLevel,
          if (extraCharge != null && extraCharge > 0) 'extraCharge': extraCharge,
          if (extraCharge != null && extraCharge > 0 && extraChargeNote != null) 'extraChargeNote': extraChargeNote.trim(),
          if (depositReturned != null) 'depositReturned': depositReturned,
          if (note != null && note.trim().isNotEmpty) 'note': note.trim(),
        },
      );
      return ReturnResult.fromJson(res.data as Map<String, dynamic>);
    });
  }

  /// `GET /api/partner/earnings?month=YYYY-MM`.
  Future<PartnerEarnings> earnings(String month) {
    return apiGuard(() async {
      final res = await _dio.get('/api/partner/earnings', queryParameters: {'month': month});
      return PartnerEarnings.fromJson(res.data['earnings'] as Map<String, dynamic>);
    });
  }
}

