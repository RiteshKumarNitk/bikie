-- ADR-116 (rental Phase 1): bike listing lifecycle, rental rules, private bike papers and
-- owner-blocked dates. Purely additive: no column is dropped or rewritten, and every existing
-- bike gets listingStatus = 'LIVE' and minRentalDays = 1 from the column defaults, so nothing
-- that is visible today disappears. Hand-written from `prisma migrate diff` (the
-- rider_location index drift ADR-016 documents is deliberately left out).

-- CreateEnum
CREATE TYPE "BikeListingStatus" AS ENUM ('DRAFT', 'LIVE', 'PAUSED', 'HIDDEN');

-- CreateEnum
CREATE TYPE "BikeDocumentType" AS ENUM ('RC', 'INSURANCE', 'PUC', 'PERMIT');

-- AlterTable
ALTER TABLE "Bike" ADD COLUMN     "color" TEXT,
ADD COLUMN     "deliveryCharge" DECIMAL(10,2),
ADD COLUMN     "extraKmRate" DECIMAL(10,2),
ADD COLUMN     "fuelType" TEXT,
ADD COLUMN     "helmetCount" INTEGER,
ADD COLUMN     "hiddenAt" TIMESTAMP(3),
ADD COLUMN     "hiddenByUserId" TEXT,
ADD COLUMN     "hiddenReason" TEXT,
ADD COLUMN     "kmLimitPerDay" INTEGER,
ADD COLUMN     "lateChargePerHour" DECIMAL(10,2),
ADD COLUMN     "listingStatus" "BikeListingStatus" NOT NULL DEFAULT 'LIVE',
ADD COLUMN     "maxRentalDays" INTEGER,
ADD COLUMN     "minRentalDays" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "modelYear" INTEGER,
ADD COLUMN     "pricePerMonth" DECIMAL(10,2),
ADD COLUMN     "pricePerWeek" DECIMAL(10,2),
ADD COLUMN     "registrationNumber" TEXT,
ADD COLUMN     "transmission" TEXT;

-- CreateTable
CREATE TABLE "BikeDocument" (
    "id" TEXT NOT NULL,
    "bikeId" TEXT NOT NULL,
    "type" "BikeDocumentType" NOT NULL,
    "filePublicId" TEXT NOT NULL,
    "fileFormat" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BikeDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BikeBlock" (
    "id" TEXT NOT NULL,
    "bikeId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BikeBlock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BikeDocument_bikeId_type_key" ON "BikeDocument"("bikeId", "type");

-- CreateIndex
CREATE INDEX "BikeBlock_bikeId_startDate_endDate_idx" ON "BikeBlock"("bikeId", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "Bike_listingStatus_idx" ON "Bike"("listingStatus");

-- AddForeignKey
ALTER TABLE "BikeDocument" ADD CONSTRAINT "BikeDocument_bikeId_fkey" FOREIGN KEY ("bikeId") REFERENCES "Bike"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BikeBlock" ADD CONSTRAINT "BikeBlock_bikeId_fkey" FOREIGN KEY ("bikeId") REFERENCES "Bike"("id") ON DELETE CASCADE ON UPDATE CASCADE;
