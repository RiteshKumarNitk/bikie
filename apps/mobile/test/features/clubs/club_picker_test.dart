import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/clubs/data/club_repository.dart';
import 'package:mobile/features/clubs/presentation/club_picker.dart';

class _FakeClubRepository implements ClubRepository {
  final joined = <String>[];

  @override
  Future<List<Club>> discover({String? search}) async => const [
        Club(id: 'c1', name: 'Bangalore Bikers', city: 'Bengaluru', memberCount: 42, imageUrl: '', isPrivate: false),
        Club(id: 'c2', name: 'Royal Riders', city: 'Mysuru', memberCount: 7, imageUrl: '', isPrivate: false),
      ];

  @override
  Future<Map<String, ClubMembershipStatus>> myClubs() async => {'c2': ClubMembershipStatus.member};

  @override
  Future<ClubMembershipStatus> join(String clubId) async {
    joined.add(clubId);
    return ClubMembershipStatus.member;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  testWidgets('lists clubs, marks ones already joined, and Join fills the club name', (tester) async {
    final repo = _FakeClubRepository();
    String? selected;
    await tester.pumpWidget(
      ProviderScope(
        overrides: [clubRepositoryProvider.overrideWithValue(repo)],
        child: MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: ClubPicker(selectedClubName: '', onClubSelected: (name) => selected = name),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Bangalore Bikers'), findsOneWidget);
    expect(find.text('Bengaluru · 42 members'), findsOneWidget);
    // Already a member of Royal Riders → "Select", not "Join"; listed first.
    expect(find.text('Select'), findsOneWidget);
    expect(find.text('Join'), findsOneWidget);
    expect(tester.getTopLeft(find.text('Royal Riders')).dy, lessThan(tester.getTopLeft(find.text('Bangalore Bikers')).dy));

    await tester.tap(find.text('Join'));
    await tester.pumpAndSettle();
    expect(repo.joined, ['c1']);
    expect(selected, 'Bangalore Bikers');
    expect(find.text('You joined Bangalore Bikers'), findsOneWidget);

    await tester.tap(find.text('Select'));
    expect(selected, 'Royal Riders');
  });
}
