import type { AdminOverviewStatsDTO } from "@bikie/types";
import type { AdminExportType } from "../domain/csv";

/**
 * Admin repository surface — return types stay deliberately loose (`any`) so the
 * large admin CRUD DTO set does not need a parallel type layer during the Strangler
 * migration. Routes already depend on the repository shapes via AdminService.
 */
export interface AdminRepositoryPort {
  getAdminOverviewStats(): Promise<AdminOverviewStatsDTO>;
  findAllUsers(): Promise<any[]>;
  updateUserRole(userId: string, role: string): Promise<any>;
  updateUserAccountType(userId: string, accountType: "RIDER" | "SERVICE_PROVIDER"): Promise<any>;
  deleteUser(userId: string): Promise<any>;
  findAllPartners(): Promise<any[]>;
  /** §37 — summary counts for the admin Service Provider dashboard. */
  getAdminPartnerStats(): Promise<any>;
  findPartnerDetailById(partnerId: string): Promise<any | null>;
  transitionPartnerVerification(
    partnerId: string,
    action: "APPROVE" | "REJECT" | "REQUEST_INFO" | "SUSPEND" | "RESTORE",
    opts: { reason?: string; adminUserId: string },
  ): Promise<any>;
  deletePartner(partnerId: string): Promise<any>;
  updatePartnerType(partnerId: string, type: string): Promise<any>;
  findAllBookingsAdmin(): Promise<any[]>;
  updateBookingStatus(bookingId: string, status: string): Promise<any>;
  deleteBooking(bookingId: string): Promise<any>;
  createBike(data: Record<string, unknown>): Promise<any>;
  updateBike(bikeId: string, data: Record<string, unknown>): Promise<any>;
  deleteBike(bikeId: string): Promise<any>;
  findAllTestimonials(): Promise<any[]>;
  createTestimonial(data: Record<string, unknown>): Promise<any>;
  updateTestimonial(id: string, data: Record<string, unknown>): Promise<any>;
  deleteTestimonial(id: string): Promise<any>;
  /** Admin fleet view — every bike incl. those hidden from riders, with the hide reason. */
  findAllBikesAdmin(): Promise<any[]>;
  findAllCategoriesAdmin(): Promise<any[]>;
  createCategory(data: Record<string, unknown>): Promise<any>;
  updateCategory(id: string, data: Record<string, unknown>): Promise<any>;
  deleteCategory(id: string): Promise<"DELETED" | "IN_USE" | "NOT_FOUND">;
  findAllAuditLogs(): Promise<any[]>;
  findAllPlansAdmin(): Promise<any[]>;
  createMembershipPlan(data: Record<string, unknown>): Promise<any>;
  updateMembershipPlan(id: string, data: Record<string, unknown>): Promise<any>;
  deleteMembershipPlan(id: string): Promise<any>;
  findAllPartnerPlansAdmin(): Promise<any[]>;
  createPartnerMembershipPlan(data: Record<string, unknown>): Promise<any>;
  updatePartnerMembershipPlan(id: string, data: Record<string, unknown>): Promise<any>;
  deletePartnerMembershipPlan(id: string): Promise<any>;
  findAllReferrals(): Promise<any[]>;
  findAllTripsAdmin(): Promise<any[]>;
  updateTripAdmin(tripId: string, data: Record<string, unknown>): Promise<any>;
  deleteTripAdmin(tripId: string): Promise<any>;
  findAllGroupsAdmin(): Promise<any[]>;
  createGroupAdmin(data: Record<string, unknown>): Promise<any>;
  updateGroupAdmin(groupId: string, data: Record<string, unknown>): Promise<any>;
  deleteGroupAdmin(groupId: string): Promise<any>;
  exportUsersCsvRows(take: number): Promise<Record<string, unknown>[]>;
  exportBookingsCsvRows(take: number): Promise<Record<string, unknown>[]>;
  exportPartnersCsvRows(take: number): Promise<Record<string, unknown>[]>;
  /** Admin → Notifications — resolves an audience into userIds via the existing
   * `User.accountType` field (ADR-053), never a second targeting system. */
  findUserIdsByAudience(audience: "ALL" | "RIDER" | "SERVICE_PROVIDER"): Promise<string[]>;
  /** Reuses the existing `AuditLog` (same ledger partner-verification decisions already write
   * to) filtered to this feature's own entity — no new table for "basic history". */
  findNotificationHistory(limit?: number): Promise<any[]>;
}

/** ADR-046b — applicant-facing notification on a verification decision. Same shape as
 * trust-safety's `TrustNotificationPort`, a separate interface per module rather than a shared
 * one so each module's port surface stays independently mockable in tests. */
export interface AdminNotificationPort {
  notify(userId: string, type: string, title: string, body: string, entity?: string, entityId?: string): Promise<void>;
  /** Admin → Notifications broadcast — same `NotificationService.notifyMany` every bulk notify
   * already uses, never a parallel send path. */
  notifyMany(userIds: string[], type: string, title: string, body: string, entity?: string, entityId?: string): Promise<void>;
}

export interface AdministrationPorts {
  admin: AdminRepositoryPort;
  notifications: AdminNotificationPort;
}

export type { AdminExportType };
