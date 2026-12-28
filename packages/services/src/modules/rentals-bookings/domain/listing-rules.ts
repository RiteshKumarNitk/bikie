/**
 * ADR-116 — what a bike needs before it can go LIVE through the new publish flow. A bike goes
 * live the moment these are present; there is no admin approval step. Bikes listed before this
 * rule (and bikes created by older app versions, which never ask to publish) are not re-checked.
 */
export const MIN_PUBLISH_PHOTOS = 4;

export type PublishField = "name" | "brand" | "categoryId" | "city" | "pricePerDay" | "photos" | "registrationNumber";

export type PublishCandidate = {
  name?: string | null;
  brand?: string | null;
  categoryId?: string | null;
  city?: string | null;
  pricePerDay?: number | null;
  imageUrl?: string | null;
  gallery?: string[] | null;
  registrationNumber?: string | null;
};

const filled = (v: string | null | undefined) => typeof v === "string" && v.trim().length > 0;

/** Distinct photos: the main photo plus the gallery, ignoring blanks and duplicates. */
export function photoCount(bike: Pick<PublishCandidate, "imageUrl" | "gallery">): number {
  const urls = [bike.imageUrl, ...(bike.gallery ?? [])].filter((u): u is string => filled(u));
  return new Set(urls).size;
}

/** The fields still missing before this bike can be published. Empty means it can go LIVE. */
export function missingForPublish(bike: PublishCandidate): PublishField[] {
  const missing: PublishField[] = [];
  if (!filled(bike.name)) missing.push("name");
  if (!filled(bike.brand)) missing.push("brand");
  if (!filled(bike.categoryId)) missing.push("categoryId");
  if (!filled(bike.city)) missing.push("city");
  if (!(typeof bike.pricePerDay === "number" && bike.pricePerDay > 0)) missing.push("pricePerDay");
  if (photoCount(bike) < MIN_PUBLISH_PHOTOS) missing.push("photos");
  if (!filled(bike.registrationNumber)) missing.push("registrationNumber");
  return missing;
}

/** Rental-length limits a booking must respect (inclusive). */
export function isWithinRentalDays(days: number, min: number, max: number | null): boolean {
  return days >= min && (max === null || days <= max);
}
