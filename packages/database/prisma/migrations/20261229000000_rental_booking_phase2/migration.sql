-- ADR-117 — Rental Phase 2: booking lifecycle (accept deadline, cancel reason, rate snapshot,
-- pay-at-shop record, reminders) and booking notifications. Hand-written, additive only:
-- every new column is nullable or has a default, so existing bookings and older app versions
-- keep working unchanged.

-- New notification types. ADD VALUE is safe on PostgreSQL 12+ inside the migration; the new
-- values are not used by anything else in this file.
ALTER TYPE "NotificationType" ADD VALUE 'BOOKING_REQUESTED';
ALTER TYPE "NotificationType" ADD VALUE 'BOOKING_CONFIRMED';
ALTER TYPE "NotificationType" ADD VALUE 'BOOKING_DECLINED';
ALTER TYPE "NotificationType" ADD VALUE 'BOOKING_CANCELLED';
ALTER TYPE "NotificationType" ADD VALUE 'BOOKING_EXPIRED';
ALTER TYPE "NotificationType" ADD VALUE 'BOOKING_REMINDER';
ALTER TYPE "NotificationType" ADD VALUE 'BOOKING_LATE_RETURN';
ALTER TYPE "NotificationType" ADD VALUE 'BIKE_HIDDEN';
ALTER TYPE "NotificationType" ADD VALUE 'BIKE_DOCUMENT_EXPIRING';

-- CreateEnum
CREATE TYPE "BookingCancelReason" AS ENUM ('RIDER_CANCELLED', 'OWNER_DECLINED', 'OWNER_CANCELLED', 'NO_SHOW', 'TIMEOUT');
CREATE TYPE "BookingPaymentMethod" AS ENUM ('PAY_AT_SHOP');
CREATE TYPE "BookingPaymentStatus" AS ENUM ('UNPAID', 'PAID');

-- AlterTable
ALTER TABLE "Booking"
  ADD COLUMN "dailyRate" DECIMAL(10,2),
  ADD COLUMN "rentalDays" INTEGER,
  ADD COLUMN "securityDeposit" DECIMAL(10,2),
  ADD COLUMN "rulesSnapshot" JSONB,
  ADD COLUMN "acceptBy" TIMESTAMP(3),
  ADD COLUMN "cancelReason" "BookingCancelReason",
  ADD COLUMN "cancelNote" TEXT,
  ADD COLUMN "cancelledAt" TIMESTAMP(3),
  ADD COLUMN "licenceConfirmedAt" TIMESTAMP(3),
  ADD COLUMN "paymentMethod" "BookingPaymentMethod" NOT NULL DEFAULT 'PAY_AT_SHOP',
  ADD COLUMN "paymentStatus" "BookingPaymentStatus" NOT NULL DEFAULT 'UNPAID',
  ADD COLUMN "pickupReminderAt" TIMESTAMP(3),
  ADD COLUMN "returnReminderAt" TIMESTAMP(3),
  ADD COLUMN "lateNoticeAt" TIMESTAMP(3);

ALTER TABLE "BikeDocument" ADD COLUMN "expiryReminderAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Booking_status_acceptBy_idx" ON "Booking"("status", "acceptBy");
CREATE INDEX "Booking_status_startDate_idx" ON "Booking"("status", "startDate");
CREATE INDEX "Booking_status_endDate_idx" ON "Booking"("status", "endDate");
