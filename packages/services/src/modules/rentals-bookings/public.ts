import { createBookingApplication } from "./application/booking.application";
import { createFleetApplication } from "./application/fleet.application";
import { createReviewApplication } from "./application/review.application";
import { createWishlistApplication } from "./application/wishlist.application";
import {
  createBikeBlockAdapter,
  createBikeCatalogAdapter,
  createBikeDocumentAdapter,
  createBikeLookupAdapter,
  createBookingHandoverAdapter,
  createBookingNotifierAdapter,
  createBookingRepositoryAdapter,
  createBookingTasksAdapter,
  createBookingStatusAdapter,
  createFleetBikeRepositoryAdapter,
  createFleetPartnerLookupAdapter,
  createPrivateFileStorageAdapter,
  createReviewRepositoryAdapter,
  createWishlistRepositoryAdapter,
} from "./infrastructure/repositories.adapter";
import type { RentalsBookingsPorts } from "./ports";

export type RentalsBookingsModule = {
  ports: RentalsBookingsPorts;
  bookings: ReturnType<typeof createBookingApplication>;
  fleet: ReturnType<typeof createFleetApplication>;
  reviews: ReturnType<typeof createReviewApplication>;
  wishlist: ReturnType<typeof createWishlistApplication>;
};

export type RentalsBookingsDeps = Partial<RentalsBookingsPorts>;

export function createRentalsBookingsModule(
  overrides: RentalsBookingsDeps = {},
): RentalsBookingsModule {
  const ports: RentalsBookingsPorts = {
    bikes: overrides.bikes ?? createBikeLookupAdapter(),
    bookings: overrides.bookings ?? createBookingRepositoryAdapter(),
    fleetPartners: overrides.fleetPartners ?? createFleetPartnerLookupAdapter(),
    fleetBikes: overrides.fleetBikes ?? createFleetBikeRepositoryAdapter(),
    bookingStatus: overrides.bookingStatus ?? createBookingStatusAdapter(),
    reviews: overrides.reviews ?? createReviewRepositoryAdapter(),
    wishlist: overrides.wishlist ?? createWishlistRepositoryAdapter(),
    bikeBlocks: overrides.bikeBlocks ?? createBikeBlockAdapter(),
    bikeDocuments: overrides.bikeDocuments ?? createBikeDocumentAdapter(),
    privateFiles: overrides.privateFiles ?? createPrivateFileStorageAdapter(),
    bookingTasks: overrides.bookingTasks ?? createBookingTasksAdapter(),
    notifier: overrides.notifier ?? createBookingNotifierAdapter(),
    handovers: overrides.handovers ?? createBookingHandoverAdapter(),
    bikeModels: overrides.bikeModels ?? createBikeCatalogAdapter(),
  };

  return {
    ports,
    bookings: createBookingApplication(ports),
    fleet: createFleetApplication(ports),
    reviews: createReviewApplication(ports),
    wishlist: createWishlistApplication(ports),
  };
}

let defaultModule: RentalsBookingsModule | null = null;

export function getRentalsBookingsModule(): RentalsBookingsModule {
  if (!defaultModule) defaultModule = createRentalsBookingsModule();
  return defaultModule;
}

export function setRentalsBookingsModuleForTests(module: RentalsBookingsModule | null): void {
  defaultModule = module;
}

export type { RentalsBookingsPorts } from "./ports";
export type { CreateBookingResult, QuoteResult } from "./application/booking.application";
export { PAPER_REMINDER_DAYS } from "./application/booking.application";
export {
  ACCEPT_WINDOW_MS,
  CANCELLATION_RULE,
  MAX_BOOK_AHEAD_DAYS,
  acceptDeadline,
  checkBookingWindow,
  formatBookingWindow,
  isWholeDayRange,
  mergeRanges,
  priceFor,
} from "./domain/booking-window";
export type { CreateReviewResult } from "./application/review.application";
export {
  computeBookingTotal,
  initialBookingStatus,
  isValidBookingDateRange,
  rentalDaysBetween,
} from "./domain/pricing";
export { evaluateReviewEligibility } from "./domain/review-eligibility";
export { allowedFromStatuses } from "./domain/booking-transitions";
export type { BookingActor, BookingStatusValue } from "./domain/booking-transitions";
export { canListBikes, partnerFeaturesForType } from "./domain/partner-features";
export type { PartnerFeature } from "./domain/partner-features";
export { generateBikeSlug } from "./application/fleet.application";
export type {
  BikeModelFailureReason,
  HandoverInput,
  HandoverResult,
  ReturnFailureReason,
  ReturnInput,
  ReturnResult,
} from "./application/fleet.application";
export { PICKUP_OTP_LOCK_MS, PICKUP_OTP_MAX_ATTEMPTS, istMonth, istMonthRange } from "./domain/handover";
export type {
  FleetFailureReason,
  BookingTransitionFailureReason,
  BookingChangeOptions,
  ListingFailureReason,
  BlockFailureReason,
  DocumentFailureReason,
  OwnerBikeDocument,
} from "./application/fleet.application";
export type {
  OwnerBikeDetail,
  PartnerBikeFields,
  PartnerBookingDTO,
  OwnerListingStatus,
  ListingStatus,
  BikeDocumentType,
  BikeBlock,
  BikeModelWrite,
} from "./ports";
export { missingForPublish, isWithinRentalDays } from "./domain/listing-rules";
export type { PublishField } from "./domain/listing-rules";
export { blockRangeFromDays, istMidnight, istToday, istDayEnd, MAX_BLOCK_DAYS } from "./domain/block-dates";
