import 'package:mobile/features/partner_fleet/data/partner_fleet_models.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('PartnerFeatures', () {
    test('reads the feature list from GET /api/partner/profile', () {
      expect(PartnerFeatures.fromJson(['SOS', 'FLEET']).fleet, isTrue);
      expect(PartnerFeatures.fromJson(['SOS', 'MECHANIC_LISTINGS']).fleet, isFalse);
      expect(PartnerFeatures.fromJson(['SOS', 'MECHANIC_LISTINGS']).mechanicListings, isTrue);
      expect(PartnerFeatures.fromJson(null).fleet, isFalse);
    });
  });

  group('owner booking actions', () {
    test('match the server transition map', () {
      expect(ownerActionsFor('PENDING').map((a) => a.targetStatus), ['CONFIRMED', 'CANCELLED']);
      expect(ownerActionsFor('CONFIRMED').map((a) => a.targetStatus), ['ACTIVE', 'CANCELLED']);
      expect(ownerActionsFor('ACTIVE').map((a) => a.targetStatus), ['COMPLETED']);
      expect(ownerActionsFor('COMPLETED'), isEmpty);
      expect(ownerActionsFor('CANCELLED'), isEmpty);
    });

    test('renter can cancel only before the ride starts', () {
      expect(renterCanCancel('PENDING'), isTrue);
      expect(renterCanCancel('CONFIRMED'), isTrue);
      expect(renterCanCancel('ACTIVE'), isFalse);
      expect(renterCanCancel('COMPLETED'), isFalse);
    });
  });

  group('JSON parsing', () {
    test('FleetBikeInput round-trips the editable fields', () {
      final bike = FleetBikeInput.fromJson({
        'name': 'Classic 350',
        'brand': 'Royal Enfield',
        'categoryId': 'c1',
        'city': 'Jaipur',
        'pricePerDay': 1200,
        'imageUrl': 'https://x/y.jpg',
        'gallery': ['https://x/z.jpg'],
        'description': '  ',
        'securityDeposit': 2000,
        'engineCc': 349,
        'mileageKmpl': null,
        'fuelTankLitres': 13,
        'hasAbs': true,
        'instantBooking': false,
        'helmetIncluded': true,
        'deliveryAvailable': false,
      });
      final json = bike.toJson();
      expect(json['pricePerDay'], 1200);
      expect(json['engineCc'], 349);
      expect(json['description'], isNull);
      expect(json['instantBooking'], isFalse);
      expect(json.containsKey('slug'), isFalse);
    });

    test('PartnerBooking reads bike and renter', () {
      final b = PartnerBooking.fromJson({
        'id': 'bk1',
        'status': 'PENDING',
        'startDate': '2026-12-20T00:00:00.000Z',
        'endDate': '2026-12-22T00:00:00.000Z',
        'totalPrice': 2400,
        'pickupCity': 'Jaipur',
        'bike': {'name': 'Classic 350', 'imageUrl': 'https://x/y.jpg'},
        'renter': {'id': 'u1', 'name': 'Asha'},
      });
      expect(b.renterName, 'Asha');
      expect(b.bikeName, 'Classic 350');
      expect(b.totalPrice, 2400);
    });
  });
}
