import type {
  AdminBookingDetailDTO,
  BikeCategoryType,
  BikeModelDTO,
  BookingCancelReason,
  BookingDTO,
  FuelLevel,
  NotificationType,
  ReviewDTO,
  WishlistItemDTO,
} from "@bikie/types";
import type { BookingRules } from "../domain/booking-window";

export type BikeForBooking = {
  id: string;
  pricePerDay: number;
  instantBooking: boolean;
  /** ADR-116 — rental-length limits (inclusive). Older bikes: 1 and null. */
  minRentalDays: number;
  maxRentalDays: number | null;
  // --- ADR-117 (optional so older test fakes keep compiling; the real adapter always sets them) ---
  name?: string;
  /** Null for BIKIE-owned stock. */
  ownerId?: string | null;
  securityDeposit?: number;
  /** Only when the bike offers delivery. */
  deliveryCharge?: number | null;
  rules?: BookingRules;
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
  // --- ADR-117 ---
  dailyRate?: number;
  rentalDays?: number;
  securityDeposit?: number;
  rulesSnapshot?: BookingRules;
  acceptBy?: Date | null;
  licenceConfirmedAt?: Date | null;
  /** ADR-119 — the pickup code, when the booking is created CONFIRMED. */
  pickupOtp?: string | null;
};

export interface BikeLookupPort {
  findForBooking(bikeId: string): Promise<BikeForBooking | null>;
  /** ADR-117 — a publicly listed bike's id by slug, else null. */
  findPublicIdBySlug(slug: string): Promise<string | null>;
}

export interface BookingRepositoryPort {
  createIfAvailable(data: CreateBookingData): Promise<BookingDTO | null>;
  findById(id: string): Promise<BookingRecord | null>;
  findByUser(userId: string, status?: string): Promise<BookingDTO[]>;
  findForPartner(ownerId: string): Promise<BookingDTO[]>;
  /** ADR-117 — raw busy ranges (live bookings + owner blocks) overlapping [from, to). */
  findBusyRanges(bikeId: string, from: Date, to: Date): Promise<{ start: Date; end: Date }[]>;
}

/** ADR-117 — what a booking notification needs to know. */
export type BookingNotice = {
  id: string;
  status: string;
  renterId: string;
  renterName: string;
  ownerId: string | null;
  bikeName: string;
  startDate: Date;
  endDate: Date;
  acceptBy: Date | null;
  cancelNote: string | null;
};

export type BookingReminderKind = "PICKUP" | "RETURN" | "LATE";

export type DueBookingReminder = {
  id: string;
  renterId: string;
  ownerId: string | null;
  bikeName: string;
  startDate: Date;
  endDate: Date;
  createdAt: Date;
};

/** ADR-117 — the five-minute rental job's reads and claims. Every write is conditional, so two
 * overlapping runs never send the same notice twice. */
export interface BookingTasksPort {
  findExpiredPendingIds(now: Date): Promise<string[]>;
  expirePending(id: string, now: Date): Promise<boolean>;
  findDueReminders(kind: BookingReminderKind, now: Date): Promise<DueBookingReminder[]>;
  claimReminder(id: string, kind: BookingReminderKind, now: Date): Promise<boolean>;
  findDuePaperReminders(
    now: Date,
    until: Date,
  ): Promise<{ id: string; type: string; expiresAt: Date; bikeId: string; bikeName: string; ownerId: string }[]>;
  claimPaperReminder(id: string, now: Date): Promise<boolean>;
}

/** ADR-117 — in-app + push notification (NotificationService). */
export interface BookingNotifierPort {
  notify(userId: string, type: NotificationType, title: string, body: string, entity: string, entityId: string): Promise<void>;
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
  /** ADR-120 — the catalog model, or null for a model the owner typed in ("Other"). */
  modelId?: string | null;
  city: string;
  pricePerDay: number;
  /** ADR-120 — "" for new listings: no photos, the apps show the category's icon. */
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
  /** ADR-120 */
  modelId: string | null;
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

export type PartnerBookingDTO = BookingDTO & {
  bikeId: string;
  renter: { id: string; name: string };
  /** ADR-119 — the licence number the shop recorded at handover (owner and admin only). */
  licenceNumber: string | null;
};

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
  /** ADR-117: returns the bike's owner and name (to tell them), or null when no such bike. */
  hideByAdmin(bikeId: string, adminUserId: string, reason: string): Promise<{ ownerId: string | null; name: string } | null>;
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
    /** ADR-117 — only while the accept deadline is still open at this instant. */
    acceptOpenAt?: Date;
    /** ADR-117 — only once pickup time has come (no-show). */
    pickupPassedAt?: Date;
    /** ADR-117 — recorded with a CANCELLED move. */
    cancel?: { reason: BookingCancelReason; note: string | null; at: Date };
    /** ADR-119 — the pickup code issued with a move to CONFIRMED. */
    pickupOtp?: string;
  }): Promise<boolean>;
  findForPartnerWithRenter(ownerId: string): Promise<PartnerBookingDTO[]>;
  /** ADR-117 */
  findNotice(bookingId: string): Promise<BookingNotice | null>;
  markPaid(bookingId: string, ownerId: string): Promise<boolean>;
}

// --- ADR-119 (rental Phase 3): handover and return ---

/** What the owner's handover/return forms are checked against. */
export type OwnerActionBooking = {
  id: string;
  status: string;
  renterId: string;
  bikeName: string;
  startDate: Date;
  endDate: Date;
  totalPrice: number;
  securityDeposit: number | null;
  pickupOtp: string | null;
  pickupOtpLockedUntil: Date | null;
  depositCollected: number | null;
  handoverOdometerKm: number | null;
};

/** The odometer and fuel the shop noted (no photos). */
export type InspectionWrite = {
  odometerKm: number;
  fuelLevel: FuelLevel;
  note: string | null;
  createdById: string;
};

export type CompletedOwnerBooking = {
  id: string;
  rentalTotal: number;
  finalAmount: number | null;
  paid: boolean;
  bikeId: string;
  bikeName: string;
};

export interface BookingHandoverPort {
  /** Gives a code to any of the rider's CONFIRMED bookings that has none; returns how many. */
  ensurePickupOtps(userId: string, generate: () => string): Promise<number>;
  findForOwnerAction(bookingId: string, ownerId: string): Promise<OwnerActionBooking | null>;
  /** Uses up one code try (null when locked). See the repository for the exact rule. */
  claimOtpAttempt(params: {
    bookingId: string;
    ownerId: string;
    now: Date;
    lockUntil: Date;
    maxAttempts: number;
  }): Promise<number | null>;
  completeHandover(params: {
    bookingId: string;
    ownerId: string;
    otp: string;
    now: Date;
    licenceNumber: string;
    depositCollected: number;
    inspection: InspectionWrite;
  }): Promise<boolean>;
  completeReturn(params: {
    bookingId: string;
    ownerId: string;
    now: Date;
    depositReturned: number;
    extraCharge: number | null;
    extraChargeNote: string | null;
    finalAmount: number;
    inspection: InspectionWrite;
  }): Promise<boolean>;
  findAdminDetail(bookingId: string): Promise<AdminBookingDetailDTO | null>;
  findCompletedForOwnerBetween(ownerId: string, from: Date, to: Date): Promise<CompletedOwnerBooking[]>;
}

// --- ADR-120: the shared bike model list ---

export type BikeModelWrite = {
  brand: string;
  name: string;
  category: BikeCategoryType;
  engineCc?: number | null;
  fuelType?: string | null;
  transmission?: string | null;
  /** ADR-120 — the model's one common photo; null removes it. */
  imageUrl?: string | null;
  isActive?: boolean;
};

export interface BikeCatalogPort {
  list(includeInactive: boolean): Promise<BikeModelDTO[]>;
  find(id: string): Promise<BikeModelDTO | null>;
  /** null when that make + model already exists. */
  create(data: BikeModelWrite): Promise<BikeModelDTO | null>;
  update(id: string, data: Partial<BikeModelWrite>): Promise<BikeModelDTO | "NOT_FOUND" | "DUPLICATE">;
  /** The category row a bike of this catalog category points at (null if none exists). */
  categoryIdFor(type: BikeCategoryType): Promise<string | null>;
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
  bookingTasks: BookingTasksPort;
  notifier: BookingNotifierPort;
  /** ADR-119 */
  handovers: BookingHandoverPort;
  /** ADR-120 */
  bikeModels: BikeCatalogPort;
}
