import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bikes/data/bike_models.dart';
import 'package:mobile/features/bikes/presentation/bike_detail_screen.dart';

BikeDetail _bike(Map<String, dynamic> extra) => BikeDetail.fromJson({
      'id': 'b1',
      'slug': 'b1',
      'name': 'Wego',
      'brand': 'TVS',
      'category': {'name': 'Scooter', 'slug': 'scooter'},
      'pricePerDay': 650,
      'city': 'Jaipur',
      'imageUrl': 'https://x/1.jpg',
      'ratingAvg': 0,
      'ratingCount': 0,
      'instantBooking': true,
      'gallery': <String>[],
      'securityDeposit': 2000,
      'hasAbs': false,
      'helmetIncluded': true,
      'deliveryAvailable': true,
      ...extra,
    });

Future<void> _pump(WidgetTester tester, BikeDetail bike) =>
    tester.pumpWidget(MaterialApp(home: Scaffold(body: SingleChildScrollView(child: RentalRulesSection(bike: bike)))));

void main() {
  testWidgets('shows the rules the owner set', (tester) async {
    await _pump(
      tester,
      _bike({
        'minRentalDays': 2,
        'maxRentalDays': 7,
        'kmLimitPerDay': 150,
        'extraKmRate': 4,
        'lateChargePerHour': 100,
        'deliveryCharge': 200,
      }),
    );
    expect(find.text('₹2000, refundable'), findsOneWidget);
    expect(find.text('2 to 7 days'), findsOneWidget);
    expect(find.text('150 km/day, then ₹4/km'), findsOneWidget);
    expect(find.text('₹100/hour'), findsOneWidget);
    expect(find.text('₹200'), findsOneWidget);
  });

  testWidgets('an older server without the new fields still shows deposit and unlimited km', (tester) async {
    await _pump(tester, _bike({}));
    expect(find.text('₹2000, refundable'), findsOneWidget);
    expect(find.text('Unlimited'), findsOneWidget);
    expect(find.text('Rental length'), findsNothing);
    expect(find.text('Late return'), findsNothing);
    expect(find.text('Free'), findsOneWidget);
  });
}
