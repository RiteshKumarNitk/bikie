-- ADR-103 — Membership offers & campaigns (M1). Hand-written, additive only:
--   * new enums + `offer` / `offer_redemption` tables
--   * nullable/defaulted columns on user_membership + partner_membership (existing rows get
--     source = 'PAID' and NULL everywhere else — no existing row's dates, status or Razorpay
--     fields change)
--   * two hidden zero-price plans (isActive = false, so never listed or purchasable) that every
--     free/offer/complimentary membership row points at.
-- No data is deleted or rewritten.

-- CreateEnum
CREATE TYPE "MembershipSource" AS ENUM ('PAID', 'TRIAL', 'LAUNCH_OFFER', 'PROMO_CODE', 'CAMPAIGN', 'COMPLIMENTARY');

-- CreateEnum
CREATE TYPE "OfferKind" AS ENUM ('TRIAL', 'LAUNCH_OFFER', 'PROMO_CODE', 'CAMPAIGN');

-- CreateEnum
CREATE TYPE "OfferAudience" AS ENUM ('RIDER', 'SERVICE_PROVIDER', 'BOTH');

-- CreateEnum
CREATE TYPE "OfferUserEligibility" AS ENUM ('ANY', 'NEW_USERS', 'EXISTING_USERS');

-- CreateEnum
CREATE TYPE "OfferDurationUnit" AS ENUM ('DAYS', 'MONTHS');

-- AlterTable
ALTER TABLE "user_membership" ADD COLUMN     "expiryReminderSentAt" TIMESTAMP(3),
ADD COLUMN     "grantReason" TEXT,
ADD COLUMN     "grantedById" TEXT,
ADD COLUMN     "offerId" TEXT,
ADD COLUMN     "revokeReason" TEXT,
ADD COLUMN     "revokedAt" TIMESTAMP(3),
ADD COLUMN     "revokedById" TEXT,
ADD COLUMN     "source" "MembershipSource" NOT NULL DEFAULT 'PAID';

-- AlterTable
ALTER TABLE "partner_membership" ADD COLUMN     "expiryReminderSentAt" TIMESTAMP(3),
ADD COLUMN     "grantReason" TEXT,
ADD COLUMN     "grantedById" TEXT,
ADD COLUMN     "offerId" TEXT,
ADD COLUMN     "revokeReason" TEXT,
ADD COLUMN     "revokedAt" TIMESTAMP(3),
ADD COLUMN     "revokedById" TEXT,
ADD COLUMN     "source" "MembershipSource" NOT NULL DEFAULT 'PAID';

-- CreateTable
CREATE TABLE "offer" (
    "id" TEXT NOT NULL,
    "kind" "OfferKind" NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "code" TEXT,
    "audience" "OfferAudience" NOT NULL,
    "userEligibility" "OfferUserEligibility" NOT NULL DEFAULT 'ANY',
    "durationValue" INTEGER NOT NULL,
    "durationUnit" "OfferDurationUnit" NOT NULL,
    "maxRedemptions" INTEGER,
    "redeemedCount" INTEGER NOT NULL DEFAULT 0,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "location" TEXT,
    "bannerUrl" TEXT,
    "terms" TEXT,
    "scanCount" INTEGER NOT NULL DEFAULT 0,
    "storeClickCount" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "offer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offer_redemption" (
    "id" TEXT NOT NULL,
    "offerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accountType" "AccountType" NOT NULL,
    "offerKind" "OfferKind" NOT NULL,
    "userMembershipId" TEXT,
    "partnerMembershipId" TEXT,
    "membershipStartDate" TIMESTAMP(3) NOT NULL,
    "membershipEndDate" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "offer_redemption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "offer_code_key" ON "offer"("code");

-- CreateIndex
CREATE INDEX "offer_kind_isActive_idx" ON "offer"("kind", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "offer_redemption_userMembershipId_key" ON "offer_redemption"("userMembershipId");

-- CreateIndex
CREATE UNIQUE INDEX "offer_redemption_partnerMembershipId_key" ON "offer_redemption"("partnerMembershipId");

-- CreateIndex
CREATE INDEX "offer_redemption_userId_idx" ON "offer_redemption"("userId");

-- CreateIndex
CREATE INDEX "offer_redemption_userId_offerKind_idx" ON "offer_redemption"("userId", "offerKind");

-- CreateIndex
CREATE UNIQUE INDEX "offer_redemption_offerId_userId_key" ON "offer_redemption"("offerId", "userId");

-- CreateIndex
CREATE INDEX "user_membership_source_endDate_idx" ON "user_membership"("source", "endDate");

-- CreateIndex
CREATE INDEX "partner_membership_source_endDate_idx" ON "partner_membership"("source", "endDate");

-- AddForeignKey
ALTER TABLE "offer_redemption" ADD CONSTRAINT "offer_redemption_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "offer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_redemption" ADD CONSTRAINT "offer_redemption_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- A participant limit can never be exceeded, even by a bug in application code.
ALTER TABLE "offer" ADD CONSTRAINT "offer_redeemed_within_limit"
  CHECK ("maxRedemptions" IS NULL OR "redeemedCount" <= "maxRedemptions");
ALTER TABLE "offer" ADD CONSTRAINT "offer_duration_positive" CHECK ("durationValue" > 0);

-- Hidden plans for free memberships (trial / launch offer / promo / campaign / complimentary).
INSERT INTO "membership_plan" ("id", "name", "description", "price", "durationDays", "benefits", "isActive", "sortOrder", "createdAt")
VALUES ('free-offer-rider-plan', 'BIKIE Free Membership', 'Free membership from a BIKIE offer or the BIKIE team.', 0, 30, ARRAY[]::TEXT[], false, 999, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "partner_membership_plan" ("id", "name", "description", "price", "durationDays", "benefits", "isActive", "sortOrder", "createdAt")
VALUES ('free-offer-partner-plan', 'BIKIE Free Membership', 'Free membership from a BIKIE offer or the BIKIE team.', 0, 30, ARRAY[]::TEXT[], false, 999, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
