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

  group('rental Phase 1 (ADR-116)', () {
    test('fleet rows read the listing status and expired papers; old servers default to live', () {
      final hidden = FleetBikeSummary.fromJson({
        'id': 'b1',
        'slug': 'b1',
        'name': 'Wego',
        'listingStatus': 'HIDDEN',
        'hiddenReason': 'Fake photos',
        'expiredDocuments': ['PUC'],
      });
      expect(hidden.listingStatus, ListingStatus.hidden);
      expect(hidden.hiddenReason, 'Fake photos');
      expect(hidden.visibleToRiders, isFalse);

      final legacy = FleetBikeSummary.fromJson({'id': 'b2', 'slug': 'b2', 'name': 'Classic'});
      expect(legacy.listingStatus, ListingStatus.live);
      expect(legacy.visibleToRiders, isTrue);

      final expired = FleetBikeSummary.fromJson({'id': 'b3', 'slug': 'b3', 'name': 'X', 'expiredDocuments': ['INSURANCE']});
      expect(expired.visibleToRiders, isFalse);
    });

    test('the body only carries listingStatus when the owner saves a draft or publishes', () {
      final bike = FleetBikeInput.fromJson({
        'name': 'Wego',
        'brand': 'TVS',
        'categoryId': 'c1',
        'city': 'Jaipur',
        'pricePerDay': 650,
        'imageUrl': 'https://x/1.jpg',
        'listingStatus': 'DRAFT',
        'registrationNumber': ' rj14 ab 1234 ',
        'minRentalDays': 2,
        'maxRentalDays': null,
        'extraKmRate': '4.50',
        'color': '  ',
      });
      expect(bike.listingStatus, ListingStatus.draft);
      expect(bike.extraKmRate, 4.5);
      expect(bike.toJson().containsKey('listingStatus'), isFalse);
      final json = bike.toJson(sendStatus: ListingStatus.live);
      expect(json['listingStatus'], 'LIVE');
      expect(json['registrationNumber'], 'rj14 ab 1234');
      expect(json['color'], isNull);
      expect(json['minRentalDays'], 2);
      // ADR-120: photos are never sent, and a typed-in bike ("Other") sends make/model/category.
      expect(json.containsKey('imageUrl'), isFalse);
      expect(json.containsKey('gallery'), isFalse);
      expect(json['modelId'], isNull);
      expect(json['name'], 'Wego');
      expect(json['categoryId'], 'c1');
    });

    test('a bike picked from the model list sends only the model id for make, model and category', () {
      const bike = FleetBikeInput(modelId: 'bm-1', name: 'Activa 6G', brand: 'Honda', categoryId: '', city: 'Jaipur', pricePerDay: 400);
      final json = bike.toJson();
      expect(json['modelId'], 'bm-1');
      expect(json.containsKey('name'), isFalse);
      expect(json.containsKey('brand'), isFalse);
      expect(json.containsKey('categoryId'), isFalse);
      final option = BikeModelOption.fromJson({
        'id': 'bm-1',
        'brand': 'Honda',
        'name': 'Activa 6G',
        'category': 'SCOOTER',
        'engineCc': 110,
        'fuelType': 'PETROL',
        'transmission': 'GEARLESS',
      });
      expect(option.engineCc, 110);
      expect(option.category, 'SCOOTER');
      expect(option.imageUrl, isNull);
      expect(option.categorySlug, 'scooter');

      final withPhoto = BikeModelOption.fromJson({
        'id': 'bm-2',
        'brand': 'Royal Enfield',
        'name': 'Classic 350',
        'category': 'ROYAL_ENFIELD',
        'imageUrl': ' https://res.cloudinary.com/demo/image/upload/classic.jpg ',
      });
      expect(withPhoto.imageUrl, 'https://res.cloudinary.com/demo/image/upload/classic.jpg');
      expect(withPhoto.categorySlug, 'royal-enfield');
      expect(BikeModelOption.fromJson({'id': 'x', 'brand': 'b', 'name': 'n', 'category': 'SCOOTER', 'imageUrl': ''}).imageUrl, isNull);
    });

    test('missingForPublish mirrors the server rule: no photos; the model list fills make/model/category', () {
      List<String> check({String? modelId, String name = 'Wego', String? reg = 'RJ14AB1234'}) => missingForPublish(
            modelId: modelId,
            name: name,
            brand: modelId == null ? 'TVS' : '',
            categoryId: modelId == null ? 'c1' : null,
            city: 'Jaipur',
            pricePerDay: 650,
            registrationNumber: reg,
          );
      expect(check(), isEmpty);
      expect(check(modelId: 'bm-1', name: ''), isEmpty);
      expect(check(reg: ' '), ['Registration number']);
      expect(check(name: ''), ['Model']);
      expect(
        missingForPublish(modelId: null, name: '', brand: '', categoryId: null, city: '', pricePerDay: null, registrationNumber: null),
        ['Company', 'Model', 'Category', 'City', 'Daily price', 'Registration number'],
      );
    });

    test('papers show the last valid day, not the stored next-midnight instant', () {
      final doc = BikeDocument.fromJson({
        'type': 'INSURANCE',
        'expiresAt': '2027-03-31T18:30:00.000Z',
        'expired': false,
        'viewUrl': 'https://signed/x',
      })!;
      expect(doc.type, BikeDocumentType.insurance);
      final till = doc.validTill!;
      // 1 Apr 00:00 India time minus a day → 31 Mar, whatever the test machine's time zone.
      expect(till.isBefore(doc.expiresAt!), isTrue);
      expect(doc.expiresAt!.difference(till), const Duration(days: 1));
      expect(BikeDocument.fromJson({'type': 'UNKNOWN'}), isNull);
      expect(BikeDocumentType.rc.needsExpiry, isFalse);
      expect(BikeDocumentType.permit.needsExpiry, isTrue);
    });

    test('apiDay pads calendar days for the blocks and papers APIs', () {
      expect(apiDay(DateTime(2027, 1, 5)), '2027-01-05');
    });
  });

  group('ADR-117 provider bookings', () {
    PartnerBooking booking(String status, {DateTime? start, DateTime? end, String paid = 'UNPAID'}) => PartnerBooking.fromJson({
          'id': 'bk1',
          'status': status,
          'startDate': (start ?? DateTime(2027, 1, 5, 10)).toUtc().toIso8601String(),
          'endDate': (end ?? DateTime(2027, 1, 7, 18)).toUtc().toIso8601String(),
          'totalPrice': 3000,
          'pickupCity': 'Jaipur',
          'bike': {'name': 'Wego', 'imageUrl': ''},
          'renter': {'name': 'Asha'},
          'paymentStatus': paid,
          'acceptBy': '2027-01-04T08:30:00.000Z',
          'cancelReason': 'OWNER_DECLINED',
          'cancelNote': 'In service',
          'securityDeposit': '2000',
        });

    test('each status lands in exactly one of the five tabs', () {
      expect(PartnerBookingTab.forStatus('PENDING'), PartnerBookingTab.newRequests);
      expect(PartnerBookingTab.forStatus('CONFIRMED'), PartnerBookingTab.upcoming);
      expect(PartnerBookingTab.forStatus('ACTIVE'), PartnerBookingTab.onRide);
      expect(PartnerBookingTab.forStatus('COMPLETED'), PartnerBookingTab.completed);
      expect(PartnerBookingTab.forStatus('CANCELLED'), PartnerBookingTab.cancelled);
      expect(PartnerBookingTab.values.map((t) => t.label), ['New', 'Upcoming', 'On ride', 'Completed', 'Cancelled']);
    });

    test('reads the deadline, cancel reason, payment and deposit', () {
      final b = booking('CANCELLED');
      expect(b.acceptBy, DateTime.parse('2027-01-04T08:30:00.000Z').toLocal());
      expect(ownerCancelReasonLabel(b.cancelReason), 'You declined');
      expect(b.cancelNote, 'In service');
      expect(b.securityDeposit, 2000);
      expect(b.isPaid, isFalse);
      expect(ownerActionsFor('PENDING').first.label, 'Accept');
    });

    test('no-show only after pickup time; overdue only after return time; paid once confirmed', () {
      final pickup = DateTime(2027, 1, 5, 10);
      expect(canMarkNoShow(booking('CONFIRMED', start: pickup), DateTime(2027, 1, 5, 9)), isFalse);
      expect(canMarkNoShow(booking('CONFIRMED', start: pickup), DateTime(2027, 1, 5, 10, 1)), isTrue);
      expect(canMarkNoShow(booking('PENDING', start: pickup), DateTime(2027, 1, 6)), isFalse);
      expect(isReturnOverdue(booking('ACTIVE'), DateTime(2027, 1, 7, 19)), isTrue);
      expect(isReturnOverdue(booking('ACTIVE'), DateTime(2027, 1, 7, 17)), isFalse);
      expect(canMarkPaid(booking('PENDING')), isFalse);
      expect(canMarkPaid(booking('ACTIVE')), isTrue);
      expect(canMarkPaid(booking('ACTIVE', paid: 'PAID')), isFalse);
      expect(canMarkPaid(booking('CANCELLED')), isFalse);
    });
  });
}
