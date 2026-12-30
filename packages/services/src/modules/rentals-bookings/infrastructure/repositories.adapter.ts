import {
  bikeBlockRepository,
  bikeDocumentRepository,
  bikeModelRepository,
  bikeRepository,
  bookingRepository,
  partnerRepository,
  reviewRepository,
  wishlistRepository,
} from "@bikie/database";
import { NotificationService } from "../../../notification.service";
import { UploadService } from "../../../upload.service";
import type {
  BikeBlockPort,
  BikeCatalogPort,
  BikeDocumentPort,
  BikeLookupPort,
  BookingHandoverPort,
  BookingNotifierPort,
  BookingTasksPort,
  PrivateFileStoragePort,
  BookingRepositoryPort,
  BookingStatusPort,
  FleetBikeRepositoryPort,
  FleetPartnerLookupPort,
  ReviewRepositoryPort,
  WishlistRepositoryPort,
} from "../ports";

export function createBikeLookupAdapter(): BikeLookupPort {
  return {
    findForBooking: (bikeId) => bikeRepository.findBikeForBooking(bikeId),
    findPublicIdBySlug: (slug) => bikeRepository.findPublicBikeIdBySlug(slug),
  };
}

export function createBookingRepositoryAdapter(): BookingRepositoryPort {
  return {
    createIfAvailable: (data) => bookingRepository.createBookingIfAvailable(data),
    async findById(id) {
      const booking = await bookingRepository.findBookingById(id);
      if (!booking) return null;
      return {
        id: booking.id,
        userId: booking.userId,
        bikeId: booking.bikeId,
        status: booking.status,
      };
    },
    findByUser: (userId, status) => bookingRepository.findBookingsByUser(userId, status),
    findForPartner: (ownerId) => bookingRepository.findBookingsForPartnerBikes(ownerId),
    findBusyRanges: (bikeId, from, to) => bookingRepository.findBusyRanges(bikeId, from, to),
  };
}

export function createReviewRepositoryAdapter(): ReviewRepositoryPort {
  return {
    async findByBookingId(bookingId) {
      const review = await reviewRepository.findReviewByBookingId(bookingId);
      return review ? { id: review.id } : null;
    },
    create: (data) => reviewRepository.createReview(data),
    findForBike: (bikeId) => reviewRepository.findReviewsForBike(bikeId),
    findForUser: (userId) => reviewRepository.findReviewsByUser(userId),
    findForOwner: (ownerId) => reviewRepository.findReviewsForOwner(ownerId),
  };
}

export function createWishlistRepositoryAdapter(): WishlistRepositoryPort {
  return {
    findByUser: (userId) => wishlistRepository.findWishlistByUser(userId),
    add: (userId, bikeId) => wishlistRepository.addToWishlist(userId, bikeId),
    remove: (userId, bikeId) => wishlistRepository.removeFromWishlist(userId, bikeId),
  };
}

export function createFleetPartnerLookupAdapter(): FleetPartnerLookupPort {
  return {
    async findPartnerByUserId(userId) {
      const partner = await partnerRepository.findPartnerByUserId(userId);
      return partner ? { id: partner.id, type: partner.type } : null;
    },
  };
}

export function createFleetBikeRepositoryAdapter(): FleetBikeRepositoryPort {
  return {
    findOwn: (bikeId, ownerId) => bikeRepository.findOwnBike(bikeId, ownerId),
    create: (ownerId, slug, data) => bikeRepository.createOwnBike(ownerId, slug, data),
    updateOwn: (bikeId, ownerId, data) => bikeRepository.updateOwnBike(bikeId, ownerId, data),
    deleteOwnIfUnbooked: (bikeId, ownerId) => bikeRepository.deleteOwnBikeIfUnbooked(bikeId, ownerId),
    setListingStatus: (bikeId, ownerId, from, to) => bikeRepository.setOwnBikeListingStatus(bikeId, ownerId, from, to),
    hideByAdmin: (bikeId, adminUserId, reason) => bikeRepository.hideBikeByAdmin(bikeId, adminUserId, reason),
    unhideByAdmin: (bikeId) => bikeRepository.unhideBikeByAdmin(bikeId),
  };
}

export function createBikeBlockAdapter(): BikeBlockPort {
  return {
    listForOwnBike: (bikeId, ownerId) => bikeBlockRepository.listBlocksForOwnBike(bikeId, ownerId),
    createIfFree: (params) => bikeBlockRepository.createBlockIfFree(params),
    deleteForOwnBike: (blockId, bikeId, ownerId) => bikeBlockRepository.deleteBlockForOwnBike(blockId, bikeId, ownerId),
  };
}

export function createBikeDocumentAdapter(): BikeDocumentPort {
  return {
    listForBike: (bikeId) => bikeDocumentRepository.listDocumentsForBike(bikeId),
    upsert: (params) => bikeDocumentRepository.upsertDocument(params),
    delete: (bikeId, type) => bikeDocumentRepository.deleteDocument(bikeId, type),
  };
}

export function createPrivateFileStorageAdapter(): PrivateFileStoragePort {
  return {
    upload: (buffer, mimeType) => UploadService.uploadPrivateFile(buffer, mimeType),
    downloadUrl: (publicId, format) => UploadService.privateDownloadUrl(publicId, format),
    remove: (publicId) => UploadService.deletePrivateFile(publicId),
  };
}

export function createBookingStatusAdapter(): BookingStatusPort {
  return {
    transition: (params) => bookingRepository.transitionBookingStatus(params),
    findForPartnerWithRenter: (ownerId) => bookingRepository.findBookingsForPartnerBikesWithRenter(ownerId),
    findNotice: (bookingId) => bookingRepository.findBookingNotice(bookingId),
    markPaid: (bookingId, ownerId) => bookingRepository.markBookingPaid(bookingId, ownerId),
  };
}

export function createBookingTasksAdapter(): BookingTasksPort {
  return {
    findExpiredPendingIds: (now) => bookingRepository.findExpiredPendingBookingIds(now),
    expirePending: (id, now) => bookingRepository.expirePendingBooking(id, now),
    findDueReminders: (kind, now) => bookingRepository.findDueBookingReminders(kind, now),
    claimReminder: (id, kind, now) => bookingRepository.claimBookingReminder(id, kind, now),
    findDuePaperReminders: (now, until) => bikeDocumentRepository.findDueExpiryReminders(now, until),
    claimPaperReminder: (id, now) => bikeDocumentRepository.claimExpiryReminder(id, now),
  };
}

export function createBookingNotifierAdapter(): BookingNotifierPort {
  return {
    notify: (userId, type, title, body, entity, entityId) =>
      NotificationService.notify(userId, type, title, body, entity, entityId),
  };
}

export function createBookingHandoverAdapter(): BookingHandoverPort {
  return {
    ensurePickupOtps: (userId, generate) => bookingRepository.ensurePickupOtps(userId, generate),
    findForOwnerAction: (bookingId, ownerId) => bookingRepository.findBookingForOwnerAction(bookingId, ownerId),
    claimOtpAttempt: (params) => bookingRepository.claimPickupOtpAttempt(params),
    completeHandover: (params) => bookingRepository.completeHandover(params),
    completeReturn: (params) => bookingRepository.completeReturn(params),
    findAdminDetail: (bookingId) => bookingRepository.findAdminBookingDetail(bookingId),
    findCompletedForOwnerBetween: (ownerId, from, to) =>
      bookingRepository.findCompletedBookingsForOwnerBetween(ownerId, from, to),
  };
}

/** ADR-120 */
export function createBikeCatalogAdapter(): BikeCatalogPort {
  return {
    list: (includeInactive) => bikeModelRepository.listBikeModels(includeInactive),
    find: (id) => bikeModelRepository.findBikeModel(id),
    create: (data) => bikeModelRepository.createBikeModel(data),
    update: (id, data) => bikeModelRepository.updateBikeModel(id, data),
    categoryIdFor: (type) => bikeModelRepository.findCategoryIdByType(type),
  };
}
