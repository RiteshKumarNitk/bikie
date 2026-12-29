import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_guard.dart';
import '../../../core/network/dio_client.dart';
import 'booking_model.dart';
import 'booking_quote.dart';

final bookingRepositoryProvider = Provider<BookingRepository>((ref) {
  return BookingRepository(ref.watch(dioProvider));
});

class BookingRepository {
  BookingRepository(this._dio);

  final Dio _dio;

  Future<List<BookingModel>> getMine({String? status}) {
    return apiGuard(() async {
      final res = await _dio.get(
        '/api/bookings',
        queryParameters: status != null ? {'status': status} : null,
      );
      return (res.data['bookings'] as List).map((e) => BookingModel.fromJson(e as Map<String, dynamic>)).toList();
    });
  }

  Future<BookingModel> create({
    required String bikeId,
    required DateTime startDate,
    required DateTime endDate,
    required String pickupCity,
    bool? licenceConfirmed,
  }) {
    return apiGuard(() async {
      final res = await _dio.post(
        '/api/bookings',
        data: {
          'bikeId': bikeId,
          'startDate': startDate.toUtc().toIso8601String(),
          'endDate': endDate.toUtc().toIso8601String(),
          'pickupCity': pickupCity,
          if (licenceConfirmed != null) 'licenceConfirmed': licenceConfirmed,
        },
      );
      return BookingModel.fromJson(res.data['booking'] as Map<String, dynamic>);
    });
  }

  /// ADR-117 — `POST /api/bookings/quote`: the server's price and whether the window is free.
  Future<BookingQuote> quote({required String bikeId, required DateTime startDate, required DateTime endDate}) {
    return apiGuard(() async {
      final res = await _dio.post(
        '/api/bookings/quote',
        data: {
          'bikeId': bikeId,
          'startDate': startDate.toUtc().toIso8601String(),
          'endDate': endDate.toUtc().toIso8601String(),
        },
      );
      return BookingQuote.fromJson(res.data['quote'] as Map<String, dynamic>);
    });
  }

  /// ADR-117 — `GET /api/bikes/:slug/availability`: when the bike is already taken.
  Future<List<BusyRange>> availability(String slug) {
    return apiGuard(() async {
      final res = await _dio.get('/api/bikes/$slug/availability');
      final availability = res.data['availability'] as Map<String, dynamic>;
      return (availability['busy'] as List).map((e) => BusyRange.fromJson(e as Map<String, dynamic>)).toList();
    });
  }

  /// `POST /api/bookings/:id/cancel` — cancel your own booking while it is PENDING or CONFIRMED.
  Future<void> cancel(String bookingId) {
    return apiGuard(() => _dio.post('/api/bookings/$bookingId/cancel'));
  }
}
