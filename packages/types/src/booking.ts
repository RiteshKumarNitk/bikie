export type BookingCancelReason = "RIDER_CANCELLED" | "OWNER_DECLINED" | "OWNER_CANCELLED" | "NO_SHOW" | "TIMEOUT";
export type BookingPaymentMethod = "PAY_AT_SHOP";
export type BookingPaymentStatus = "UNPAID" | "PAID";

/** ADR-117 — the rules the rider saw when booking (null on bookings made before ADR-117). */
export interface BookingRulesSnapshot {
  kmLimitPerDay: number | null;
  extraKmRate: number | null;
  lateChargePerHour: number | null;
  helmetCount: number | null;
}

/** ADR-117 — where to pick the bike up. Only sent once the booking is CONFIRMED or ACTIVE, and
 * null for bikes with no Service Provider (BIKIE-owned stock). */
export interface BookingShopDTO {
  name: string;
  address: string | null;
  city: string;
  phone: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface BookingDTO {
  id: string;
  status: string;
  startDate: string;
  endDate: string;
  totalPrice: number;
  pickupCity: string;
  createdAt: string;
  bike: {
    slug: string;
    name: string;
    imageUrl: string;
    brand: string;
  };
  hasReview: boolean;
  // --- ADR-117 (additive: older clients ignore these keys) ---
  dailyRate: number | null;
  rentalDays: number | null;
  securityDeposit: number | null;
  rules: BookingRulesSnapshot | null;
  acceptBy: string | null;
  cancelReason: BookingCancelReason | null;
  cancelNote: string | null;
  paymentMethod: BookingPaymentMethod;
  paymentStatus: BookingPaymentStatus;
  shop: BookingShopDTO | null;
  // --- ADR-119 (additive) ---
  /** The 4-digit pickup code. Only in the rider's own view, and only while CONFIRMED. */
  pickupOtp: string | null;
  handedOverAt: string | null;
  returnedAt: string | null;
  /** What the shop actually took at handover, and gave back at return. */
  depositCollected: number | null;
  depositReturned: number | null;
  /** What the shop added at return (late return, extra km, damage…), with its note. */
  extraCharge: number | null;
  extraChargeNote: string | null;
  /** Rental total plus the extra charge, set at return. */
  finalAmount: number | null;
  /** Odometer and fuel at handover/return (no photos). */
  inspections: BookingInspectionSummaryDTO[];
}

export type FuelLevel = "EMPTY" | "QUARTER" | "HALF" | "THREE_QUARTERS" | "FULL";
export type InspectionKind = "HANDOVER" | "RETURN";

/** ADR-119 — the odometer and fuel the shop noted at handover or return. */
export interface BookingInspectionSummaryDTO {
  kind: InspectionKind;
  odometerKm: number;
  fuelLevel: FuelLevel;
  note: string | null;
  createdAt: string;
}

/** ADR-119 — `GET /api/partner/earnings?month=YYYY-MM`: one month of completed rides. */
export interface PartnerEarningsDTO {
  month: string;
  completedCount: number;
  rentalTotal: number;
  /** Extra charges added at return. */
  chargesTotal: number;
  /** Rental + extra charges. Deposits are not earnings and are left out. */
  total: number;
  unpaidTotal: number;
  byBike: { bikeId: string; bikeName: string; count: number; total: number }[];
}

/** ADR-117 — `POST /api/bookings/quote`: the server's own price for a date-time range. The
 * booking itself is priced by the same code, so this is exactly what the rider will be charged. */
export interface BookingQuoteDTO {
  available: boolean;
  /** Why `available` is false: the dates clash, are outside the owner's limits, or are invalid. */
  unavailableReason: "BIKE_UNAVAILABLE" | "RENTAL_DAYS_OUT_OF_RANGE" | "INVALID_DATES" | "IN_THE_PAST" | "TOO_FAR_AHEAD" | "OWN_BIKE" | null;
  rentalDays: number;
  dailyRate: number;
  rentalTotal: number;
  securityDeposit: number;
  /** Shown for information only — delivery is arranged with the shop, not booked in the app. */
  deliveryCharge: number | null;
  /** Rental + deposit, paid at the shop at pickup. The deposit comes back on return. */
  payableAtPickup: number;
  minRentalDays: number;
  maxRentalDays: number | null;
  instantBooking: boolean;
  /** Plain-language cancellation and payment rule. */
  cancellationRule: string;
  rules: BookingRulesSnapshot;
}

/** ADR-117 — `GET /api/bikes/:slug/availability`: the times this bike can't be booked (bookings
 * and owner-blocked days merged), never who booked them. Half-open ranges: [start, end). */
export interface BikeAvailabilityDTO {
  bikeId: string;
  from: string;
  to: string;
  busy: { start: string; end: string }[];
}

/** ADR-119 — `GET /api/admin/bookings/:id`: everything about one booking, for support and disputes.
 * Every view is recorded in the admin audit log. */
export interface AdminBookingDetailDTO extends BookingDTO {
  bikeId: string;
  licenceNumber: string | null;
  licenceConfirmedAt: string | null;
  cancelledAt: string | null;
  renter: { id: string; name: string; email: string; phone: string | null };
  owner: { id: string; name: string; email: string; phone: string | null; businessName: string | null } | null;
}
