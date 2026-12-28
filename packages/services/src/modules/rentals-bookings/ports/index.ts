import type { BookingDTO, ReviewDTO, WishlistItemDTO } from "@bikie/types";

export type BikeForBooking = {
  id: string;
  pricePerDay: number;
  instantBooking: boolean;
  /** ADR-116 — rental-length limits (inclusive). Older bikes: 1 and null. */
  minRentalDays: number;
  maxRentalDays: number | null;
};

export type BookingRecord = {
  id: string;
  userId: string;
  bikeId: string;
  status: string;
};

export type CreateBookingData = {
  userId: string;
  bikeId: string;
  startDate: Date;
  endDate: Date;
  pickupCity: string;
  totalPrice: number;
  status: "PENDING" | "CONFIRMED";
};

export interface BikeLookupPort {
  findForBooking(bikeId: string): Promise<BikeForBooking | null>;
}

export interface BookingRepositoryPort {
  createIfAvailable(data: CreateBookingData): Promise<BookingDTO | null>;
  findById(id: string): Promise<BookingRecord | null>;
  findByUser(userId: string, status?: string): Promise<BookingDTO[]>;
  findForPartner(ownerId: string): Promise<BookingDTO[]>;
}

export interface ReviewRepositoryPort {
  findByBookingId(bookingId: string): Promise<{ id: string } | null>;
  create(data: {
    userId: string;
    bikeId: string;
    bookingId: string;
    rating: number;
    comment: string;
  }): Promise<ReviewDTO | null>;
  findForBike(bikeId: string): Promise<ReviewDTO[]>;
  findForUser(userId: string): Promise<ReviewDTO[]>;
  findForOwner(ownerId: string): Promise<ReviewDTO[]>;
}

export interface WishlistRepositoryPort {
  findByUser(userId: string): Promise<WishlistItemDTO[]>;
  add(userId: string, bikeId: string): Promise<void>;
  remove(userId: string, bikeId: string): Promise<void>;
}

export type OwnerBikeStatus = "PENDING" | "CONFIRMED" | "ACTIVE" | "COMPLETED" | "CANCELLED";

export type PartnerBikeFields = {
  name: string;
  brand: string;
  categoryId: string;
  city: string;
  pricePerDay: number;
  imageUrl: string;
  gallery?: string[];
  description?: string | null;
  securityDeposit?: number;
  engineCc?: number | null;
  mileageKmpl?: number | null;
  fuelTankLitres?: number | null;
  hasAbs?: boolean;
  instantBooking?: boolean;
  helmetIncluded?: boolean;
  deliveryAvailable?: boolean;
  // --- ADR-116 ---
  /** Only DRAFT or LIVE on create; PATCH may also send PAUSED. HIDDEN is admin-only. */
  listingStatus?: OwnerListingStatus;
  registrationNumber?: string | null;
  modelYear?: number | null;
  fuelType?: string | null;
  transmission?: string | null;
  color?: string | null;
  kmLimitPerDay?: number | null;
  extraKmRate?: number | null;
  lateChargePerHour?: number | null;
  minRentalDays?: number;
  maxRentalDays?: number | null;
  pricePerWeek?: number | null;
  pricePerMonth?: number | null;
  helmetCount?: number | null;
  deliveryCharge?: number | null;
};

/** ADR-116 — the listing states an owner can move their own bike between. */
export type OwnerListingStatus = "DRAFT" | "LIVE" | "PAUSED";
export type ListingStatus = OwnerListingStatus | "HIDDEN";
export type BikeDocumentType = "RC" | "INSURANCE" | "PUC" | "PERMIT";

/** A Service Provider's own bike, with every editable field (the mobile edit form prefills from it). */
export type OwnerBikeDetail = {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: { name: string; slug: string };
  categoryId: string;
  pricePerDay: number;
  city: string;
  imageUrl: string;
  ratingAvg: number;
  ratingCount: number;
  instantBooking: boolean;
  gallery: string[];
  description: string | null;
  securityDeposit: number;
  engineCc: number | null;
  mileageKmpl: number | null;
  fuelTankLitres: number | null;
  hasAbs: boolean;
  helmetIncluded: boolean;
  deliveryAvailable: boolean;
  // --- ADR-116 ---
  listingStatus: ListingStatus;
  hiddenReason: string | null;
  registrationNumber: string | null;
  modelYear: number | null;
  fuelType: string | null;
  transmission: string | null;
  color: string | null;
  kmLimitPerDay: number | null;
  extraKmRate: number | null;
  lateChargePerHour: number | null;
  minRentalDays: number;
  maxRentalDays: number | null;
  pricePerWeek: number | null;
  pricePerMonth: number | null;
  helmetCount: number | null;
  deliveryCharge: number | null;
};

export type PartnerBookingDTO = BookingDTO & { bikeId: string; renter: { id: string; name: string } };

export interface FleetPartnerLookupPort {
  findPartnerByUserId(userId: string): Promise<{ id: string; type: string } | null>;
}

export interface FleetBikeRepositoryPort {
  findOwn(bikeId: string, ownerId: string): Promise<OwnerBikeDetail | null>;
  create(ownerId: string, slug: string, data: PartnerBikeFields): Promise<OwnerBikeDetail>;
  updateOwn(bikeId: string, ownerId: string, data: Partial<PartnerBikeFields>): Promise<OwnerBikeDetail | null>;
  deleteOwnIfUnbooked(bikeId: string, ownerId: string): Promise<"DELETED" | "NOT_FOUND" | "HAS_BOOKINGS">;
  /** ADR-116 — conditional status switch; false when the bike isn't in one of `from` any more. */
  setListingStatus(bikeId: string, ownerId: string, from: OwnerListingStatus[], to: OwnerListingStatus): Promise<boolean>;
  hideByAdmin(bikeId: string, adminUserId: string, reason: string): Promise<boolean>;
  unhideByAdmin(bikeId: string): Promise<boolean>;
}

export type BikeBlock = { id: string; startDate: string; endDate: string; reason: string | null };

/** ADR-116 — owner-blocked dates. */
export interface BikeBlockPort {
  listForOwnBike(bikeId: string, ownerId: string): Promise<BikeBlock[] | null>;
  createIfFree(params: {
    bikeId: string;
    ownerId: string;
    startDate: Date;
    endDate: Date;
    reason: string | null;
  }): Promise<{ outcome: "CREATED"; block: BikeBlock } | { outcome: "NOT_FOUND" | "OVERLAPS_BOOKING" }>;
  deleteForOwnBike(blockId: string, bikeId: string, ownerId: string): Promise<boolean>;
}

export type BikeDocumentRecord = {
  id: string;
  type: BikeDocumentType;
  filePublicId: string;
  fileFormat: string;
  expiresAt: string | null;
  updatedAt: string;
};

/** ADR-116 — bike papers' records. */
export interface BikeDocumentPort {
  listForBike(bikeId: string): Promise<BikeDocumentRecord[]>;
  upsert(params: {
    bikeId: string;
    type: BikeDocumentType;
    filePublicId: string;
    fileFormat: string;
    expiresAt: Date | null;
  }): Promise<{ document: BikeDocumentRecord; replacedPublicId: string | null }>;
  delete(bikeId: string, type: BikeDocumentType): Promise<string | null>;
}

/** ADR-116 — where the private files live (Cloudinary "authenticated" assets). */
export interface PrivateFileStoragePort {
  upload(buffer: Buffer, mimeType: string): Promise<{ publicId: string; format: string }>;
  downloadUrl(publicId: string, format: string): string;
  remove(publicId: string): Promise<void>;
}

export interface BookingStatusPort {
  transition(params: {
    bookingId: string;
    from: OwnerBikeStatus[];
    to: OwnerBikeStatus;
    ownerId?: string;
    userId?: string;
  }): Promise<boolean>;
  findForPartnerWithRenter(ownerId: string): Promise<PartnerBookingDTO[]>;
}

export interface RentalsBookingsPorts {
  bikes: BikeLookupPort;
  bookings: BookingRepositoryPort;
  fleetPartners: FleetPartnerLookupPort;
  fleetBikes: FleetBikeRepositoryPort;
  bookingStatus: BookingStatusPort;
  reviews: ReviewRepositoryPort;
  wishlist: WishlistRepositoryPort;
  bikeBlocks: BikeBlockPort;
  bikeDocuments: BikeDocumentPort;
  privateFiles: PrivateFileStoragePort;
}
