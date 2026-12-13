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

  Future<void> createBike(FleetBikeInput input) {
    return apiGuard(() => _dio.post('/api/partner/bikes', data: input.toJson()));
  }

  Future<void> updateBike(String id, FleetBikeInput input) {
    return apiGuard(() => _dio.patch('/api/partner/bikes/$id', data: input.toJson()));
  }

  Future<void> deleteBike(String id) {
    return apiGuard(() => _dio.delete('/api/partner/bikes/$id'));
  }

  /// `POST /api/upload` — the shared single-file Cloudinary upload endpoint.
  Future<String> uploadPhoto(File file) {
    return apiGuard(() async {
      final data = FormData.fromMap({'file': await MultipartFile.fromFile(file.path)});
      final res = await _dio.post('/api/upload', data: data);
      return res.data['url'] as String;
    });
  }

  Future<List<PartnerBooking>> getBookings() {
    return apiGuard(() async {
      final res = await _dio.get('/api/partner/bookings');
      return (res.data['bookings'] as List).map((e) => PartnerBooking.fromJson(e as Map<String, dynamic>)).toList();
    });
  }

  Future<void> updateBookingStatus(String bookingId, String status) {
    return apiGuard(() => _dio.patch('/api/partner/bookings/$bookingId', data: {'status': status}));
  }
}
