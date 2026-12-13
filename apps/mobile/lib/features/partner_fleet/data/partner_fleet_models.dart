/// Plain models for the Service Provider fleet screens (`/api/partner/bikes`,
/// `/api/partner/bookings`). Hand-written `fromJson` on purpose: small, flat shapes that don't
/// need freezed codegen (which has a recurring build_runner/analyzer incompatibility here).
library;

double _toDouble(Object? v) => v is num ? v.toDouble() : double.tryParse('$v') ?? 0;
int? _toIntOrNull(Object? v) => v is num ? v.toInt() : (v == null ? null : int.tryParse('$v'));

/// Feature keys from `GET /api/partner/profile` → `features` (partner-features.ts on the server).
class PartnerFeatures {
  const PartnerFeatures(this.keys);

  final List<String> keys;

  bool get fleet => keys.contains('FLEET');
  bool get mechanicListings => keys.contains('MECHANIC_LISTINGS');

  factory PartnerFeatures.fromJson(Object? json) =>
      PartnerFeatures(json is List ? json.map((e) => e.toString()).toList() : const []);
}

/// A row in "My bikes" (`GET /api/partner/bikes`).
class FleetBikeSummary {
  const FleetBikeSummary({
    required this.id,
    required this.slug,
    required this.name,
    required this.brand,
    required this.categoryName,
    required this.pricePerDay,
    required this.city,
    required this.imageUrl,
    required this.ratingAvg,
    required this.ratingCount,
    required this.instantBooking,
  });

  final String id;
  final String slug;
  final String name;
  final String brand;
  final String categoryName;
  final double pricePerDay;
  final String city;
  final String imageUrl;
  final double ratingAvg;
  final int ratingCount;
  final bool instantBooking;

  factory FleetBikeSummary.fromJson(Map<String, dynamic> json) => FleetBikeSummary(
        id: json['id'] as String,
        slug: json['slug'] as String,
        name: json['name'] as String,
        brand: json['brand'] as String? ?? '',
        categoryName: (json['category'] as Map<String, dynamic>?)?['name'] as String? ?? '',
        pricePerDay: _toDouble(json['pricePerDay']),
        city: json['city'] as String? ?? '',
        imageUrl: json['imageUrl'] as String? ?? '',
        ratingAvg: _toDouble(json['ratingAvg']),
        ratingCount: _toIntOrNull(json['ratingCount']) ?? 0,
        instantBooking: json['instantBooking'] as bool? ?? true,
      );
}

/// Every editable field of one of the provider's own bikes (`GET /api/partner/bikes/:id`), and
/// the request body for create/update.
class FleetBikeInput {
  const FleetBikeInput({
    required this.name,
    required this.brand,
    required this.categoryId,
    required this.city,
    required this.pricePerDay,
    required this.imageUrl,
    this.gallery = const [],
    this.description,
    this.securityDeposit,
    this.engineCc,
    this.mileageKmpl,
    this.fuelTankLitres,
    this.hasAbs = false,
    this.instantBooking = true,
    this.helmetIncluded = true,
    this.deliveryAvailable = false,
  });

  final String name;
  final String brand;
  final String categoryId;
  final String city;
  final double pricePerDay;
  final String imageUrl;
  final List<String> gallery;
  final String? description;
  final double? securityDeposit;
  final int? engineCc;
  final int? mileageKmpl;
  final int? fuelTankLitres;
  final bool hasAbs;
  final bool instantBooking;
  final bool helmetIncluded;
  final bool deliveryAvailable;

  factory FleetBikeInput.fromJson(Map<String, dynamic> json) => FleetBikeInput(
        name: json['name'] as String,
        brand: json['brand'] as String? ?? '',
        categoryId: json['categoryId'] as String? ?? '',
        city: json['city'] as String? ?? '',
        pricePerDay: _toDouble(json['pricePerDay']),
        imageUrl: json['imageUrl'] as String? ?? '',
        gallery: (json['gallery'] as List?)?.map((e) => e.toString()).toList() ?? const [],
        description: json['description'] as String?,
        securityDeposit: json['securityDeposit'] == null ? null : _toDouble(json['securityDeposit']),
        engineCc: _toIntOrNull(json['engineCc']),
        mileageKmpl: _toIntOrNull(json['mileageKmpl']),
        fuelTankLitres: _toIntOrNull(json['fuelTankLitres']),
        hasAbs: json['hasAbs'] as bool? ?? false,
        instantBooking: json['instantBooking'] as bool? ?? true,
        helmetIncluded: json['helmetIncluded'] as bool? ?? true,
        deliveryAvailable: json['deliveryAvailable'] as bool? ?? false,
      );

  Map<String, dynamic> toJson() => {
        'name': name.trim(),
        'brand': brand.trim(),
        'categoryId': categoryId,
        'city': city.trim(),
        'pricePerDay': pricePerDay,
        'imageUrl': imageUrl,
        'gallery': gallery,
        'description': (description?.trim().isEmpty ?? true) ? null : description!.trim(),
        if (securityDeposit != null) 'securityDeposit': securityDeposit,
        'engineCc': engineCc,
        'mileageKmpl': mileageKmpl,
        'fuelTankLitres': fuelTankLitres,
        'hasAbs': hasAbs,
        'instantBooking': instantBooking,
        'helmetIncluded': helmetIncluded,
        'deliveryAvailable': deliveryAvailable,
      };
}

/// A booking on one of the provider's bikes (`GET /api/partner/bookings`).
class PartnerBooking {
  const PartnerBooking({
    required this.id,
    required this.status,
    required this.startDate,
    required this.endDate,
    required this.totalPrice,
    required this.pickupCity,
    required this.bikeName,
    required this.bikeImageUrl,
    required this.renterName,
  });

  final String id;
  final String status;
  final DateTime startDate;
  final DateTime endDate;
  final double totalPrice;
  final String pickupCity;
  final String bikeName;
  final String bikeImageUrl;
  final String renterName;

  factory PartnerBooking.fromJson(Map<String, dynamic> json) {
    final bike = json['bike'] as Map<String, dynamic>? ?? const {};
    final renter = json['renter'] as Map<String, dynamic>? ?? const {};
    return PartnerBooking(
      id: json['id'] as String,
      status: json['status'] as String,
      startDate: DateTime.parse(json['startDate'] as String).toLocal(),
      endDate: DateTime.parse(json['endDate'] as String).toLocal(),
      totalPrice: _toDouble(json['totalPrice']),
      pickupCity: json['pickupCity'] as String? ?? '',
      bikeName: bike['name'] as String? ?? '',
      bikeImageUrl: bike['imageUrl'] as String? ?? '',
      renterName: renter['name'] as String? ?? 'Rider',
    );
  }
}

/// One owner action on a booking: the button label and the status it moves the booking to.
/// Mirrors the server's booking-transitions.ts OWNER map exactly.
class BookingAction {
  const BookingAction(this.label, this.targetStatus, {this.destructive = false});

  final String label;
  final String targetStatus;
  final bool destructive;
}

List<BookingAction> ownerActionsFor(String status) => switch (status) {
      'PENDING' => const [
          BookingAction('Confirm', 'CONFIRMED'),
          BookingAction('Decline', 'CANCELLED', destructive: true),
        ],
      'CONFIRMED' => const [
          BookingAction('Hand over bike', 'ACTIVE'),
          BookingAction('Cancel', 'CANCELLED', destructive: true),
        ],
      'ACTIVE' => const [BookingAction('Mark returned', 'COMPLETED')],
      _ => const [],
    };

/// Renters may cancel only while the booking hasn't started (server: RENTER → CANCELLED from
/// PENDING/CONFIRMED).
bool renterCanCancel(String status) => status == 'PENDING' || status == 'CONFIRMED';
