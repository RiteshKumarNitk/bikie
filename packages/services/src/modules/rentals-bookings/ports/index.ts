import type { BookingDTO, ReviewDTO, WishlistItemDTO } from "@bikie/types";

export type BikeForBooking = {
  id: string;
  pricePerDay: number;
  instantBooking: boolean;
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
};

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
}
