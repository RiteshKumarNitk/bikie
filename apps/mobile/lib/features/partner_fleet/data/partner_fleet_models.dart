/// Plain models for the Service Provider fleet screens (`/api/partner/bikes`,
/// `/api/partner/bookings`). Hand-written `fromJson` on purpose: small, flat shapes that don't
/// need freezed codegen (which has a recurring build_runner/analyzer incompatibility here).
library;

double _toDouble(Object? v) => v is num ? v.toDouble() : double.tryParse('$v') ?? 0;
int? _toIntOrNull(Object? v) => v is num ? v.toInt() : (v == null ? null : int.tryParse('$v'));
double? _toDoubleOrNull(Object? v) => v == null ? null : (v is num ? v.toDouble() : double.tryParse('$v'));

/// ADR-116 — where a listing stands. Riders only see LIVE bikes (and only while no insurance,
/// PUC or permit has expired). HIDDEN is set by BIKIE only.
enum ListingStatus {
  draft('DRAFT'),
  live('LIVE'),
  paused('PAUSED'),
  hidden('HIDDEN');

  const ListingStatus(this.wire);
  final String wire;

  static ListingStatus fromWire(Object? v) =>
      ListingStatus.values.firstWhere((s) => s.wire == v, orElse: () => ListingStatus.live);
}

/// Mirrors the server's `missingForPublish` (listing-rules.ts) so the form can show what's left
/// before the Publish button is tapped. The server still checks on its own. ADR-120: no photos are
/// needed, and a bike picked from the shared model list ([modelId]) has its make, model and
/// category filled in by the server.
List<String> missingForPublish({
  required String? modelId,
  required String name,
  required String brand,
  required String? categoryId,
  required String city,
  required double? pricePerDay,
  required String? registrationNumber,
}) {
  final fromList = modelId != null;
  return [
    if (!fromList && brand.trim().isEmpty) 'Company',
    if (!fromList && name.trim().isEmpty) 'Model',
    if (!fromList && (categoryId == null || categoryId.isEmpty)) 'Category',
    if (city.trim().isEmpty) 'City',
    if (pricePerDay == null || pricePerDay <= 0) 'Daily price',
    if (registrationNumber == null || registrationNumber.trim().isEmpty) 'Registration number',
  ];
}

/// ADR-120 — one make + model from the shared list every Service Provider picks from
/// (`GET /api/bike-models`). [category] is the category type (SCOOTER, COMMUTER, …).
/// [imageUrl] is the model's one common photo (an admin adds it), shown on every listing of the
/// model; null means riders see the category icon.
class BikeModelOption {
  const BikeModelOption({
    required this.id,
    required this.brand,
    required this.name,
    required this.category,
    this.engineCc,
    this.fuelType,
    this.transmission,
    this.imageUrl,
  });

  final String id;
  final String brand;
  final String name;
  final String category;
  final int? engineCc;
  final String? fuelType;
  final String? transmission;
  final String? imageUrl;

  /// The category slug (`ROYAL_ENFIELD` → `royal-enfield`), for [bikeIconFor].
  String get categorySlug => category.toLowerCase().replaceAll('_', '-');

  factory BikeModelOption.fromJson(Map<String, dynamic> json) => BikeModelOption(
        id: json['id'] as String,
        brand: json['brand'] as String,
        name: json['name'] as String,
        category: json['category'] as String,
        engineCc: _toIntOrNull(json['engineCc']),
        fuelType: json['fuelType'] as String?,
        transmission: json['transmission'] as String?,
        imageUrl: (json['imageUrl'] as String?)?.trim().isEmpty ?? true ? null : (json['imageUrl'] as String).trim(),
      );
}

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
    this.listingStatus = ListingStatus.live,
    this.hiddenReason,
    this.expiredDocuments = const [],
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

  /// ADR-116
  final ListingStatus listingStatus;
  final String? hiddenReason;

  /// Expired insurance/PUC/permit (wire names) keeping a LIVE bike off the app.
  final List<String> expiredDocuments;

  /// Riders can find and book it right now.
  bool get visibleToRiders => listingStatus == ListingStatus.live && expiredDocuments.isEmpty;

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
        listingStatus: ListingStatus.fromWire(json['listingStatus']),
        hiddenReason: json['hiddenReason'] as String?,
        expiredDocuments: (json['expiredDocuments'] as List?)?.map((e) => e.toString()).toList() ?? const [],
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
    this.modelId,
    this.imageUrl = '',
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
    this.listingStatus,
    this.hiddenReason,
    this.registrationNumber,
    this.modelYear,
    this.fuelType,
    this.transmission,
    this.color,
    this.kmLimitPerDay,
    this.extraKmRate,
    this.lateChargePerHour,
    this.minRentalDays = 1,
    this.maxRentalDays,
    this.helmetCount,
    this.deliveryCharge,
  });

  final String name;
  final String brand;
  final String categoryId;
  final String city;
  final double pricePerDay;

  /// ADR-120 — the make + model picked from the shared list; null means "Other" (typed in).
  final String? modelId;

  /// Photos of listings made before ADR-120. Read only: the form never sends them, so an edit
  /// keeps whatever the bike already has.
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

  // --- ADR-116 ---
  /// Read from the server; sent only when it changes (Save draft / Publish). Null in the body
  /// keeps today's behaviour for edits, and older servers never see it.
  final ListingStatus? listingStatus;
  final String? hiddenReason;
  final String? registrationNumber;
  final int? modelYear;

  /// PETROL, ELECTRIC, DIESEL or CNG.
  final String? fuelType;

  /// GEARED or GEARLESS.
  final String? transmission;
  final String? color;
  final int? kmLimitPerDay;
  final double? extraKmRate;
  final double? lateChargePerHour;
  final int minRentalDays;
  final int? maxRentalDays;
  final int? helmetCount;
  final double? deliveryCharge;

  factory FleetBikeInput.fromJson(Map<String, dynamic> json) => FleetBikeInput(
        name: json['name'] as String,
        brand: json['brand'] as String? ?? '',
        categoryId: json['categoryId'] as String? ?? '',
        city: json['city'] as String? ?? '',
        pricePerDay: _toDouble(json['pricePerDay']),
        modelId: json['modelId'] as String?,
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
        listingStatus: json['listingStatus'] == null ? null : ListingStatus.fromWire(json['listingStatus']),
        hiddenReason: json['hiddenReason'] as String?,
        registrationNumber: json['registrationNumber'] as String?,
        modelYear: _toIntOrNull(json['modelYear']),
        fuelType: json['fuelType'] as String?,
        transmission: json['transmission'] as String?,
        color: json['color'] as String?,
        kmLimitPerDay: _toIntOrNull(json['kmLimitPerDay']),
        extraKmRate: _toDoubleOrNull(json['extraKmRate']),
        lateChargePerHour: _toDoubleOrNull(json['lateChargePerHour']),
        minRentalDays: _toIntOrNull(json['minRentalDays']) ?? 1,
        maxRentalDays: _toIntOrNull(json['maxRentalDays']),
        helmetCount: _toIntOrNull(json['helmetCount']),
        deliveryCharge: _toDoubleOrNull(json['deliveryCharge']),
      );

  /// The request body. `listingStatus` is only sent when given here (Save draft / Publish).
  /// ADR-120: with a [modelId] the server fills make, model and category from the shared list;
  /// "Other" sends them as typed. Photos are never sent.
  Map<String, dynamic> toJson({ListingStatus? sendStatus}) => {
        'modelId': modelId,
        if (modelId == null) ...{
          'name': name.trim(),
          'brand': brand.trim(),
          'categoryId': categoryId,
        },
        'city': city.trim(),
        'pricePerDay': pricePerDay,
        'description': (description?.trim().isEmpty ?? true) ? null : description!.trim(),
        if (securityDeposit != null) 'securityDeposit': securityDeposit,
        'engineCc': engineCc,
        'mileageKmpl': mileageKmpl,
        'fuelTankLitres': fuelTankLitres,
        'hasAbs': hasAbs,
        'instantBooking': instantBooking,
        'helmetIncluded': helmetIncluded,
        'deliveryAvailable': deliveryAvailable,
        'registrationNumber': _blankToNull(registrationNumber),
        'modelYear': modelYear,
        'fuelType': fuelType,
        'transmission': transmission,
        'color': _blankToNull(color),
        'kmLimitPerDay': kmLimitPerDay,
        'extraKmRate': extraKmRate,
        'lateChargePerHour': lateChargePerHour,
        'minRentalDays': minRentalDays,
        'maxRentalDays': maxRentalDays,
        'helmetCount': helmetCount,
        'deliveryCharge': deliveryCharge,
        if (sendStatus != null) 'listingStatus': sendStatus.wire,
      };

  static String? _blankToNull(String? v) => (v == null || v.trim().isEmpty) ? null : v.trim();
}

/// ADR-116 — a range of whole days the owner blocked (service, personal use). `endDate` is
/// exclusive: the instant after the last blocked day ends, midnight India time.
class BikeBlock {
  const BikeBlock({required this.id, required this.startDate, required this.endDate, this.reason});

  final String id;
  final DateTime startDate;
  final DateTime endDate;
  final String? reason;

  /// The last blocked day (inclusive), for display.
  DateTime get lastDay => endDate.subtract(const Duration(days: 1));

  factory BikeBlock.fromJson(Map<String, dynamic> json) => BikeBlock(
        id: json['id'] as String,
        startDate: DateTime.parse(json['startDate'] as String).toLocal(),
        endDate: DateTime.parse(json['endDate'] as String).toLocal(),
        reason: json['reason'] as String?,
      );
}

/// ADR-116 — the bike papers an owner can keep with BIKIE. Insurance, PUC and permit need an
/// expiry date: once one expires, riders can't see or book the bike until it's replaced.
enum BikeDocumentType {
  rc('RC', 'RC (registration)', needsExpiry: false),
  insurance('INSURANCE', 'Insurance', needsExpiry: true),
  puc('PUC', 'PUC certificate', needsExpiry: true),
  permit('PERMIT', 'Rental permit', needsExpiry: true);

  const BikeDocumentType(this.wire, this.label, {required this.needsExpiry});
  final String wire;
  final String label;
  final bool needsExpiry;

  static BikeDocumentType? fromWire(Object? v) {
    for (final t in BikeDocumentType.values) {
      if (t.wire == v) return t;
    }
    return null;
  }
}

/// One uploaded paper. `viewUrl` is a private link that stops working after a few minutes.
class BikeDocument {
  const BikeDocument({
    required this.type,
    required this.expired,
    required this.viewUrl,
    this.expiresAt,
    this.updatedAt,
  });

  final BikeDocumentType type;
  final DateTime? expiresAt;
  final bool expired;
  final String viewUrl;
  final DateTime? updatedAt;

  /// The last valid day: the server stores the following midnight (India time).
  DateTime? get validTill => expiresAt?.subtract(const Duration(days: 1));

  static BikeDocument? fromJson(Map<String, dynamic> json) {
    final type = BikeDocumentType.fromWire(json['type']);
    if (type == null) return null;
    return BikeDocument(
      type: type,
      expiresAt: json['expiresAt'] == null ? null : DateTime.parse(json['expiresAt'] as String).toLocal(),
      expired: json['expired'] as bool? ?? false,
      viewUrl: json['viewUrl'] as String? ?? '',
      updatedAt: json['updatedAt'] == null ? null : DateTime.tryParse(json['updatedAt'] as String)?.toLocal(),
    );
  }
}

/// `YYYY-MM-DD` for a calendar day, as the blocked-dates and papers APIs expect.
String apiDay(DateTime d) =>
    '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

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
    this.acceptBy,
    this.cancelReason,
    this.cancelNote,
    this.paymentStatus = 'UNPAID',
    this.securityDeposit,
    this.rentalDays,
    this.licenceNumber,
    this.handedOverAt,
    this.returnedAt,
    this.depositCollected,
    this.depositReturned,
    this.finalAmount,
    this.handoverOdometerKm,
    this.extraCharge,
    this.extraChargeNote,
    this.kmLimitPerDay,
    this.extraKmRate,
    this.lateChargePerHour,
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
  // --- ADR-117 (absent on older servers) ---
  /// A PENDING request is cancelled automatically if not accepted by then.
  final DateTime? acceptBy;
  final String? cancelReason;
  final String? cancelNote;
  final String paymentStatus;
  final double? securityDeposit;
  final int? rentalDays;
  // --- ADR-119 (absent on older servers) ---
  /// The licence number recorded at handover (only the shop and admins see it).
  final String? licenceNumber;
  final DateTime? handedOverAt;
  final DateTime? returnedAt;
  final double? depositCollected;
  final double? depositReturned;
  /// Rental + extra cost, set at return.
  final double? finalAmount;
  final int? handoverOdometerKm;
  /// What the shop added at return (late, extra km, damage…) and what it was for.
  final double? extraCharge;
  final String? extraChargeNote;
  /// The bike's rules the rider agreed to when booking (ADR-117 snapshot), shown on the return
  /// form so the shop can work out any extra cost itself. Null when the shop set none.
  final int? kmLimitPerDay;
  final double? extraKmRate;
  final double? lateChargePerHour;

  bool get isPaid => paymentStatus == 'PAID';

  factory PartnerBooking.fromJson(Map<String, dynamic> json) {
    final bike = json['bike'] as Map<String, dynamic>? ?? const {};
    final renter = json['renter'] as Map<String, dynamic>? ?? const {};
    final rules = json['rules'] as Map<String, dynamic>? ?? const {};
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
      acceptBy: json['acceptBy'] == null ? null : DateTime.parse(json['acceptBy'] as String).toLocal(),
      cancelReason: json['cancelReason'] as String?,
      cancelNote: json['cancelNote'] as String?,
      paymentStatus: json['paymentStatus'] as String? ?? 'UNPAID',
      securityDeposit: _toDoubleOrNull(json['securityDeposit']),
      rentalDays: (json['rentalDays'] as num?)?.toInt(),
      licenceNumber: json['licenceNumber'] as String?,
      handedOverAt: json['handedOverAt'] == null ? null : DateTime.parse(json['handedOverAt'] as String).toLocal(),
      returnedAt: json['returnedAt'] == null ? null : DateTime.parse(json['returnedAt'] as String).toLocal(),
      depositCollected: _toDoubleOrNull(json['depositCollected']),
      depositReturned: _toDoubleOrNull(json['depositReturned']),
      finalAmount: _toDoubleOrNull(json['finalAmount']),
      handoverOdometerKm: ((json['inspections'] as List?) ?? const [])
          .cast<Map<String, dynamic>>()
          .where((i) => i['kind'] == 'HANDOVER')
          .map((i) => (i['odometerKm'] as num).toInt())
          .firstOrNull,
      extraCharge: _toDoubleOrNull(json['extraCharge']),
      extraChargeNote: json['extraChargeNote'] as String?,
      kmLimitPerDay: _toIntOrNull(rules['kmLimitPerDay']),
      extraKmRate: _toDoubleOrNull(rules['extraKmRate']),
      lateChargePerHour: _toDoubleOrNull(rules['lateChargePerHour']),
    );
  }
}

/// ADR-119 — what `POST /api/partner/bookings/:id/return` answers: the final bill.
class ReturnResult {
  const ReturnResult({required this.finalAmount, required this.depositReturned, this.extraCharge});

  final double finalAmount;
  final double depositReturned;
  final double? extraCharge;

  factory ReturnResult.fromJson(Map<String, dynamic> json) => ReturnResult(
        finalAmount: _toDouble(json['finalAmount']),
        depositReturned: _toDouble(json['depositReturned']),
        extraCharge: _toDoubleOrNull(json['extraCharge']),
      );
}

/// ADR-119 — `GET /api/partner/earnings?month=YYYY-MM`: one month of completed rides.
class PartnerEarnings {
  const PartnerEarnings({
    required this.month,
    required this.completedCount,
    required this.rentalTotal,
    required this.chargesTotal,
    required this.total,
    required this.unpaidTotal,
    required this.byBike,
  });

  final String month;
  final int completedCount;
  final double rentalTotal;
  final double chargesTotal;
  final double total;
  final double unpaidTotal;
  final List<({String bikeId, String bikeName, int count, double total})> byBike;

  factory PartnerEarnings.fromJson(Map<String, dynamic> json) => PartnerEarnings(
        month: json['month'] as String,
        completedCount: (json['completedCount'] as num).toInt(),
        rentalTotal: _toDouble(json['rentalTotal']),
        chargesTotal: _toDouble(json['chargesTotal']),
        total: _toDouble(json['total']),
        unpaidTotal: _toDouble(json['unpaidTotal']),
        byBike: ((json['byBike'] as List?) ?? const [])
            .cast<Map<String, dynamic>>()
            .map((b) => (
                  bikeId: b['bikeId'] as String,
                  bikeName: b['bikeName'] as String? ?? '',
                  count: (b['count'] as num).toInt(),
                  total: _toDouble(b['total']),
                ))
            .toList(),
      );
}

/// ADR-119 — "YYYY-MM" for a month, as the earnings API takes it.
String apiMonth(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}';

/// ADR-117 — the provider's five booking tabs, in order.
enum PartnerBookingTab {
  newRequests('New'),
  upcoming('Upcoming'),
  onRide('On ride'),
  completed('Completed'),
  cancelled('Cancelled');

  const PartnerBookingTab(this.label);
  final String label;

  static PartnerBookingTab forStatus(String status) => switch (status) {
        'PENDING' => PartnerBookingTab.newRequests,
        'CONFIRMED' => PartnerBookingTab.upcoming,
        'ACTIVE' => PartnerBookingTab.onRide,
        'COMPLETED' => PartnerBookingTab.completed,
        _ => PartnerBookingTab.cancelled,
      };
}

/// ADR-117 — why a booking was cancelled, as the provider reads it.
String? ownerCancelReasonLabel(String? reason) => switch (reason) {
      'RIDER_CANCELLED' => 'Rider cancelled',
      'OWNER_DECLINED' => 'You declined',
      'OWNER_CANCELLED' => 'You cancelled',
      'NO_SHOW' => 'No-show',
      'TIMEOUT' => 'Not accepted in time',
      _ => null,
    };

/// ADR-117 — a no-show can only be marked on a confirmed booking once its pickup time has come.
bool canMarkNoShow(PartnerBooking b, DateTime now) => b.status == 'CONFIRMED' && !b.startDate.isAfter(now);

/// ADR-117 — the rider is past their return time and the bike isn't marked returned.
bool isReturnOverdue(PartnerBooking b, DateTime now) => b.status == 'ACTIVE' && b.endDate.isBefore(now);

/// ADR-117 — "Paid at shop" can be recorded once the booking is confirmed, and only once.
bool canMarkPaid(PartnerBooking b) => !b.isPaid && const {'CONFIRMED', 'ACTIVE', 'COMPLETED'}.contains(b.status);

/// One owner action on a booking: the button label and the status it moves the booking to.
/// Mirrors the server's booking-transitions.ts OWNER map exactly. ADR-119: ACTIVE and COMPLETED
/// open the handover / return forms (pickup code, photos, readings) instead of a bare status change.
class BookingAction {
  const BookingAction(this.label, this.targetStatus, {this.destructive = false});

  final String label;
  final String targetStatus;
  final bool destructive;
}

List<BookingAction> ownerActionsFor(String status) => switch (status) {
      'PENDING' => const [
          BookingAction('Accept', 'CONFIRMED'),
          BookingAction('Decline', 'CANCELLED', destructive: true),
        ],
      'CONFIRMED' => const [
          BookingAction('Hand over bike', 'ACTIVE'),
          BookingAction('Cancel', 'CANCELLED', destructive: true),
        ],
      'ACTIVE' => const [BookingAction('Take back bike', 'COMPLETED')],
      _ => const [],
    };

/// Renters may cancel only while the booking hasn't started (server: RENTER → CANCELLED from
/// PENDING/CONFIRMED).
bool renterCanCancel(String status) => status == 'PENDING' || status == 'CONFIRMED';
