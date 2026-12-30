export interface BikeSummaryDTO {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: {
    name: string;
    slug: string;
  };
  pricePerDay: number;
  city: string;
  imageUrl: string;
  ratingAvg: number;
  ratingCount: number;
  instantBooking: boolean;
}

export interface BikeDetailDTO extends BikeSummaryDTO {
  gallery: string[];
  description: string | null;
  securityDeposit: number;
  engineCc: number | null;
  mileageKmpl: number | null;
  fuelTankLitres: number | null;
  hasAbs: boolean;
  seatHeightMm: number | null;
  luggageCapacityL: number | null;
  helmetIncluded: boolean;
  deliveryAvailable: boolean;
  destination: { name: string; slug: string } | null;
  // --- ADR-116: rental rules shown on the bike page (all optional; older bikes have none) ---
  modelYear: number | null;
  fuelType: string | null;
  transmission: string | null;
  color: string | null;
  kmLimitPerDay: number | null;
  extraKmRate: number | null;
  lateChargePerHour: number | null;
  minRentalDays: number;
  maxRentalDays: number | null;
  helmetCount: number | null;
  deliveryCharge: number | null;
}

/** ADR-116 — a bike's listing state as its owner and admins see it. */
export type BikeListingStatus = "DRAFT" | "LIVE" | "PAUSED" | "HIDDEN";

/** ADR-116 — the bike papers a provider can upload. INSURANCE, PUC and PERMIT stop new bookings
 * once expired. */
export type BikeDocumentType = "RC" | "INSURANCE" | "PUC" | "PERMIT";

export interface BikeSearchResultDTO {
  bikes: BikeSummaryDTO[];
  total: number;
  page: number;
  pageSize: number;
}

/** One city riders can filter bikes by, with how many bikes are listed there. */
export interface BikeCityDTO {
  city: string;
  count: number;
}

export interface BikeSearchParams {
  location?: string;
  /** Exact city match (case-insensitive) — the app's city picker. `location` stays a free-text search. */
  city?: string;
  category?: string;
  priceMin?: number;
  priceMax?: number;
  brand?: string;
  instantBooking?: boolean;
  sort?: "price_asc" | "price_desc" | "rating";
  page?: number;
  pageSize?: number;
  /** ADR-117 — ISO date-times; only bikes free for the whole window (both or neither). */
  pickupAt?: string;
  returnAt?: string;
}

/** ADR-116 — one bike in the owner's own fleet list (`GET /api/partner/bikes`). */
export interface OwnerBikeSummaryDTO extends BikeSummaryDTO {
  listingStatus: BikeListingStatus;
  /** Set when BIKIE hid the bike; shown to the owner. */
  hiddenReason: string | null;
  /** Expired insurance/PUC/permit keeping the bike off the app, if any. */
  expiredDocuments: BikeDocumentType[];
}

/** ADR-120 — the categories a catalog model can belong to (`BikeCategory` in the schema). */
export type BikeCategoryType =
  | "SCOOTER"
  | "COMMUTER"
  | "CRUISER"
  | "ROYAL_ENFIELD"
  | "SPORTS"
  | "ADVENTURE"
  | "TOURING"
  | "OFF_ROAD"
  | "ELECTRIC"
  | "LUXURY";

/** ADR-120 — one make + model from the shared list every Service Provider picks from. */
export interface BikeModelDTO {
  id: string;
  brand: string;
  name: string;
  category: BikeCategoryType;
  engineCc: number | null;
  fuelType: string | null;
  transmission: string | null;
  /** The one common photo every listing of this model shows; null means the category icon. */
  imageUrl: string | null;
  isActive: boolean;
}
