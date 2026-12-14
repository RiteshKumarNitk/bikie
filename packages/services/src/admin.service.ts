import { membershipRepository, partnerMembershipRepository } from "@bikie/database";
import { getAdministrationModule } from "./modules/administration/public";
import { RazorpayService } from "./razorpay.service";
import type { AdminOverviewStatsDTO } from "@bikie/types";

/** Best-effort — an admin-deleted (or anonymized) account must never keep auto-debiting a
 * subscription nobody can see or cancel through the app anymore. Cancels immediately (not
 * cycle-end: there's no "use out the paid period" once the account itself is gone/scrubbed).
 * A cancel failure never blocks the deletion itself — an admin needs to be able to remove an
 * account regardless of Razorpay reachability — it's only logged for manual follow-up. A row
 * with no `razorpaySubscriptionId`, or whose cycle-end cancellation is already in flight
 * (`cancelledAt` set), is skipped — nothing left to cancel. */
async function cancelOpenSubscriptionsBeforeDelete(userId: string): Promise<void> {
  const [riderSub, partnerSub] = await Promise.all([
    membershipRepository.findOpenSubscriptionForUser(userId),
    partnerMembershipRepository.findOpenSubscriptionForUser(userId),
  ]);
  for (const sub of [riderSub, partnerSub]) {
    if (!sub?.razorpaySubscriptionId || sub.cancelledAt) continue;
    const cancelled = await RazorpayService.cancelSubscription(sub.razorpaySubscriptionId, false).catch(() => null);
    if (!cancelled) {
      console.error(`ADMIN_DELETE_USER_SUBSCRIPTION_CANCEL_FAILED userId=${userId} razorpaySubscriptionId=${sub.razorpaySubscriptionId}`);
    }
  }
}

/** Compatibility facade — routes keep importing AdminService. */
export const AdminService = {
  getOverviewStats(): Promise<AdminOverviewStatsDTO> {
    return getAdministrationModule().admin.getOverviewStats();
  },
  getAllUsers() {
    return getAdministrationModule().admin.getAllUsers();
  },
  updateUserRole(userId: string, role: string) {
    return getAdministrationModule().admin.updateUserRole(userId, role);
  },
  updateUserAccountType(userId: string, accountType: "RIDER" | "SERVICE_PROVIDER") {
    return getAdministrationModule().admin.updateUserAccountType(userId, accountType);
  },
  async deleteUser(userId: string) {
    await cancelOpenSubscriptionsBeforeDelete(userId);
    return getAdministrationModule().admin.deleteUser(userId);
  },
  getAllPartners() {
    return getAdministrationModule().admin.getAllPartners();
  },
  getPartnerStats() {
    return getAdministrationModule().admin.getPartnerStats();
  },
  getPartnerDetail(partnerId: string) {
    return getAdministrationModule().admin.getPartnerDetail(partnerId);
  },
  transitionPartnerVerification(
    partnerId: string,
    action: "APPROVE" | "REJECT" | "REQUEST_INFO" | "SUSPEND" | "RESTORE",
    opts: { reason?: string; adminUserId: string },
  ) {
    return getAdministrationModule().admin.transitionPartnerVerification(partnerId, action, opts);
  },
  deletePartner(partnerId: string) {
    return getAdministrationModule().admin.deletePartner(partnerId);
  },
  updatePartnerType(partnerId: string, type: string) {
    return getAdministrationModule().admin.updatePartnerType(partnerId, type);
  },
  getAllBookings() {
    return getAdministrationModule().admin.getAllBookings();
  },
  updateBookingStatus(bookingId: string, status: string) {
    return getAdministrationModule().admin.updateBookingStatus(bookingId, status);
  },
  deleteBooking(bookingId: string) {
    return getAdministrationModule().admin.deleteBooking(bookingId);
  },
  createBike(data: {
    name: string;
    slug: string;
    brand: string;
    categoryId: string;
    gallery?: string[];
    city: string;
    pricePerDay: number;
    imageUrl: string;
    ownerId?: string;
    description?: string;
  }) {
    return getAdministrationModule().admin.createBike(data);
  },
  updateBike(bikeId: string, data: Record<string, unknown>) {
    return getAdministrationModule().admin.updateBike(bikeId, data);
  },
  deleteBike(bikeId: string) {
    return getAdministrationModule().admin.deleteBike(bikeId);
  },
  getAllTestimonials() {
    return getAdministrationModule().admin.getAllTestimonials();
  },
  createTestimonial(data: {
    authorName: string;
    authorLocation?: string;
    authorAvatarUrl?: string;
    rating: number;
    quote: string;
  }) {
    return getAdministrationModule().admin.createTestimonial(data);
  },
  updateTestimonial(id: string, data: Record<string, unknown>) {
    return getAdministrationModule().admin.updateTestimonial(id, data);
  },
  deleteTestimonial(id: string) {
    return getAdministrationModule().admin.deleteTestimonial(id);
  },
  getAllBikesAdmin() {
    return getAdministrationModule().admin.getAllBikesAdmin();
  },
  getAllCategoriesAdmin() {
    return getAdministrationModule().admin.getAllCategoriesAdmin();
  },
  createCategory(data: Record<string, unknown>) {
    return getAdministrationModule().admin.createCategory(data);
  },
  updateCategory(id: string, data: Record<string, unknown>) {
    return getAdministrationModule().admin.updateCategory(id, data);
  },
  deleteCategory(id: string) {
    return getAdministrationModule().admin.deleteCategory(id);
  },
  getAllAuditLogs() {
    return getAdministrationModule().admin.getAllAuditLogs();
  },
  getAllMembershipPlans() {
    return getAdministrationModule().admin.getAllMembershipPlans();
  },
  createMembershipPlan(data: {
    name: string;
    description: string;
    price: number;
    durationDays: number;
    benefits: string[];
    sortOrder?: number;
  }) {
    return getAdministrationModule().admin.createMembershipPlan(data);
  },
  updateMembershipPlan(id: string, data: Record<string, unknown>) {
    return getAdministrationModule().admin.updateMembershipPlan(id, data);
  },
  deleteMembershipPlan(id: string) {
    return getAdministrationModule().admin.deleteMembershipPlan(id);
  },
  getAllPartnerMembershipPlans() {
    return getAdministrationModule().admin.getAllPartnerMembershipPlans();
  },
  createPartnerMembershipPlan(data: {
    name: string;
    description: string;
    price: number;
    durationDays: number;
    benefits: string[];
    sortOrder?: number;
  }) {
    return getAdministrationModule().admin.createPartnerMembershipPlan(data);
  },
  updatePartnerMembershipPlan(id: string, data: Record<string, unknown>) {
    return getAdministrationModule().admin.updatePartnerMembershipPlan(id, data);
  },
  deletePartnerMembershipPlan(id: string) {
    return getAdministrationModule().admin.deletePartnerMembershipPlan(id);
  },
  getAllReferrals() {
    return getAdministrationModule().admin.getAllReferrals();
  },
  getAllTrips() {
    return getAdministrationModule().admin.getAllTrips();
  },
  updateTrip(
    tripId: string,
    data: Partial<{
      title: string;
      description: string;
      seatsTotal: number;
      startDate: string;
      endDate: string;
      status: string;
    }>,
  ) {
    return getAdministrationModule().admin.updateTrip(tripId, data);
  },
  deleteTrip(tripId: string) {
    return getAdministrationModule().admin.deleteTrip(tripId);
  },
  getAllGroups() {
    return getAdministrationModule().admin.getAllGroups();
  },
  createGroup(data: {
    name: string;
    description: string;
    imageUrl: string;
    type: "COMMUNITY" | "CLUB";
    city?: string;
    isPrivate?: boolean;
    ownerId: string;
  }) {
    return getAdministrationModule().admin.createGroup(data);
  },
  updateGroup(
    groupId: string,
    data: Partial<{
      name: string;
      description: string;
      imageUrl: string;
      type: "COMMUNITY" | "CLUB";
      city: string | null;
      isPrivate: boolean;
      ownerId: string;
    }>,
  ) {
    return getAdministrationModule().admin.updateGroup(groupId, data);
  },
  deleteGroup(groupId: string) {
    return getAdministrationModule().admin.deleteGroup(groupId);
  },
  exportCsv(type: "users" | "bookings" | "partners") {
    return getAdministrationModule().admin.exportCsv(type);
  },
  sendNotification(input: {
    adminUserId: string;
    audience: "ALL" | "RIDER" | "SERVICE_PROVIDER" | "USER";
    userId?: string;
    title: string;
    body: string;
  }) {
    return getAdministrationModule().admin.sendNotification(input);
  },
  listNotificationHistory(limit?: number) {
    return getAdministrationModule().admin.listNotificationHistory(limit);
  },
};
