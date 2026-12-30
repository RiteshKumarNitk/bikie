import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_guard.dart';
import '../../../core/network/dio_client.dart';

/// A riding club on BIKIE — a `Group` of type `CLUB` (`GET /api/groups?type=CLUB`, which lists
/// public groups only). The web already has full community pages; the app only needs enough to
/// let a Rider who picks "Club member" find and join an existing club.
class Club {
  const Club({
    required this.id,
    required this.name,
    required this.city,
    required this.memberCount,
    required this.imageUrl,
    required this.isPrivate,
  });

  factory Club.fromJson(Map<String, dynamic> json) => Club(
        id: json['id'] as String,
        name: (json['name'] as String?)?.trim() ?? '',
        city: (json['city'] as String?)?.trim(),
        memberCount: (json['memberCount'] as num?)?.toInt() ?? 0,
        imageUrl: (json['imageUrl'] as String?)?.trim() ?? '',
        isPrivate: json['isPrivate'] == true,
      );

  final String id;
  final String name;
  final String? city;
  final int memberCount;
  final String imageUrl;
  final bool isPrivate;
}

/// The caller's own membership state in a club (`GET /api/my-groups` → `myStatus`).
enum ClubMembershipStatus { member, requested }

final clubRepositoryProvider = Provider<ClubRepository>((ref) => ClubRepository(ref.watch(dioProvider)));

class ClubRepository {
  ClubRepository(this._dio);

  final Dio _dio;

  Future<List<Club>> discover({String? search}) {
    return apiGuard(() async {
      final res = await _dio.get('/api/groups', queryParameters: {
        'type': 'CLUB',
        if (search != null && search.trim().isNotEmpty) 'search': search.trim(),
      });
      return ((res.data as Map<String, dynamic>)['groups'] as List)
          .map((e) => Club.fromJson(e as Map<String, dynamic>))
          .where((c) => c.name.isNotEmpty)
          .toList();
    });
  }

  /// Club id → the caller's status in it. Left, removed and rejected memberships are dropped.
  Future<Map<String, ClubMembershipStatus>> myClubs() {
    return apiGuard(() async {
      final res = await _dio.get('/api/my-groups');
      final result = <String, ClubMembershipStatus>{};
      for (final raw in (res.data as Map<String, dynamic>)['groups'] as List) {
        final g = raw as Map<String, dynamic>;
        if (g['type'] != 'CLUB') continue;
        final role = g['myRole'] as String?;
        final status = g['myStatus'] as String?;
        if (role == 'OWNER' || status == 'APPROVED') {
          result[g['id'] as String] = ClubMembershipStatus.member;
        } else if (status == 'PENDING') {
          result[g['id'] as String] = ClubMembershipStatus.requested;
        }
      }
      return result;
    });
  }

  /// `POST /api/groups/{id}/join` — a public club approves at once, a private one becomes a
  /// request the club's owner decides on.
  Future<ClubMembershipStatus> join(String clubId) {
    return apiGuard(() async {
      final res = await _dio.post('/api/groups/$clubId/join', data: const <String, dynamic>{});
      final membership = (res.data as Map<String, dynamic>)['membership'] as Map<String, dynamic>?;
      return membership?['status'] == 'PENDING' ? ClubMembershipStatus.requested : ClubMembershipStatus.member;
    });
  }
}

final clubSearchProvider = FutureProvider.autoDispose.family<List<Club>, String>((ref, search) {
  return ref.watch(clubRepositoryProvider).discover(search: search);
});

final myClubsProvider = FutureProvider.autoDispose<Map<String, ClubMembershipStatus>>((ref) {
  return ref.watch(clubRepositoryProvider).myClubs();
});
