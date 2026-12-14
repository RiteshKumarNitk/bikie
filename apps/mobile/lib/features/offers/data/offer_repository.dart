import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_guard.dart';
import '../../../core/network/dio_client.dart';

/// ADR-103 — a free trial / launch offer the signed-in user can claim in the app.
class AvailableOffer {
  const AvailableOffer({
    required this.id,
    required this.kind,
    required this.name,
    required this.durationLabel,
    this.description,
    this.spotsLeft,
    this.endsAt,
  });

  factory AvailableOffer.fromJson(Map<String, dynamic> json) => AvailableOffer(
        id: json['id'] as String,
        kind: json['kind'] as String,
        name: json['name'] as String,
        durationLabel: json['durationLabel'] as String,
        description: json['description'] as String?,
        spotsLeft: (json['spotsLeft'] as num?)?.toInt(),
        endsAt: json['endsAt'] == null ? null : DateTime.tryParse(json['endsAt'] as String),
      );

  final String id;
  final String kind;
  final String name;
  final String durationLabel;
  final String? description;
  final int? spotsLeft;
  final DateTime? endsAt;

  bool get isTrial => kind == 'TRIAL';
}

/// Result of a successful claim/redeem. The server decides every date; the app only shows it.
class ClaimedOffer {
  const ClaimedOffer({required this.offerName, required this.durationLabel, required this.endDate});

  factory ClaimedOffer.fromJson(Map<String, dynamic> json) => ClaimedOffer(
        offerName: json['offerName'] as String,
        durationLabel: json['durationLabel'] as String,
        endDate: DateTime.parse(json['endDate'] as String),
      );

  final String offerName;
  final String durationLabel;
  final DateTime endDate;
}

final offerRepositoryProvider = Provider<OfferRepository>((ref) => OfferRepository(ref.watch(dioProvider)));

final availableOfferProvider = FutureProvider.autoDispose<AvailableOffer?>((ref) {
  return ref.watch(offerRepositoryProvider).getAvailable();
});

class OfferRepository {
  OfferRepository(this._dio);

  final Dio _dio;

  Future<AvailableOffer?> getAvailable() {
    return apiGuard(() async {
      final res = await _dio.get('/api/offers/available');
      final offer = res.data['offer'];
      return offer == null ? null : AvailableOffer.fromJson(offer as Map<String, dynamic>);
    });
  }

  Future<ClaimedOffer> claim(String offerId) {
    return apiGuard(() async {
      final res = await _dio.post('/api/offers/claim', data: {'offerId': offerId});
      return ClaimedOffer.fromJson(res.data as Map<String, dynamic>);
    });
  }

  Future<ClaimedOffer> redeemCode(String code) {
    return apiGuard(() async {
      final res = await _dio.post('/api/offers/redeem', data: {'code': code.trim()});
      return ClaimedOffer.fromJson(res.data as Map<String, dynamic>);
    });
  }
}
