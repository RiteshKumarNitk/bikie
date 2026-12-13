/** Which operational features a Service Provider gets, derived from the service they offer
 * (`Partner.type`). One map, read by both the API (`GET /api/partner/profile` → `features`) and
 * the bike-listing gate below, so the mobile tab bar and the server never disagree.
 *
 * SOS assistance stays available to every provider type exactly as before (ADR-044/050). */
export type PartnerFeature = "SOS" | "FLEET" | "MECHANIC_LISTINGS";

const FEATURES_BY_TYPE: Record<string, PartnerFeature[]> = {
  RENTAL: ["SOS", "FLEET"],
  MECHANIC: ["SOS", "MECHANIC_LISTINGS"],
};

export function partnerFeaturesForType(type: string | null | undefined): PartnerFeature[] {
  if (!type) return [];
  return FEATURES_BY_TYPE[type] ?? ["SOS"];
}

export function canListBikes(type: string | null | undefined): boolean {
  return partnerFeaturesForType(type).includes("FLEET");
}
