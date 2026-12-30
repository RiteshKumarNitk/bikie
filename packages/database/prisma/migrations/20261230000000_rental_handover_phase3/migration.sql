-- ADR-119 — Rental Phase 3: pickup code, handover and return (odometer and fuel, no photos), extra charge at return.
-- Hand-written, additive only: new columns are nullable or defaulted, new tables are empty.

-- New notification types (not used elsewhere in this file).
ALTER TYPE "NotificationType" ADD VALUE 'BOOKING_STARTED';
ALTER TYPE "NotificationType" ADD VALUE 'BOOKING_COMPLETED';

-- CreateEnum
CREATE TYPE "FuelLevel" AS ENUM ('EMPTY', 'QUARTER', 'HALF', 'THREE_QUARTERS', 'FULL');
CREATE TYPE "InspectionKind" AS ENUM ('HANDOVER', 'RETURN');

-- AlterTable
ALTER TABLE "Booking"
  ADD COLUMN "pickupOtp" TEXT,
  ADD COLUMN "pickupOtpAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "pickupOtpLockedUntil" TIMESTAMP(3),
  ADD COLUMN "handedOverAt" TIMESTAMP(3),
  ADD COLUMN "returnedAt" TIMESTAMP(3),
  ADD COLUMN "licenceNumber" TEXT,
  ADD COLUMN "depositCollected" DECIMAL(10,2),
  ADD COLUMN "depositReturned" DECIMAL(10,2),
  ADD COLUMN "extraCharge" DECIMAL(10,2),
  ADD COLUMN "extraChargeNote" TEXT,
  ADD COLUMN "finalAmount" DECIMAL(10,2);

-- Bookings already confirmed get a pickup code now, so their handover isn't blocked.
UPDATE "Booking"
SET "pickupOtp" = lpad(floor(random() * 10000)::int::text, 4, '0')
WHERE "status" = 'CONFIRMED' AND "pickupOtp" IS NULL;

-- CreateTable
CREATE TABLE "BookingInspection" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "kind" "InspectionKind" NOT NULL,
    "odometerKm" INTEGER NOT NULL,
    "fuelLevel" "FuelLevel" NOT NULL,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingInspection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BookingInspection_bookingId_kind_key" ON "BookingInspection"("bookingId", "kind");

-- AddForeignKey
ALTER TABLE "BookingInspection" ADD CONSTRAINT "BookingInspection_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
