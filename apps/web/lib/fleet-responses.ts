import { NextResponse } from "next/server";
import type { PublishField } from "@bikie/services";

/** ADR-116 — shared HTTP mapping for the Service Provider fleet routes' listing failures. */

const FIELD_LABELS: Record<PublishField, string> = {
  name: "bike name",
  brand: "brand",
  categoryId: "category",
  city: "city",
  pricePerDay: "daily price",
  registrationNumber: "registration number",
};

export const bikeNotFound = () =>
  NextResponse.json({ error: "NOT_FOUND", message: "Bike not found." }, { status: 404 });

export function listingFailureResponse(
  failure: { reason: string; missing?: PublishField[] },
): NextResponse {
  switch (failure.reason) {
    case "LISTING_INCOMPLETE": {
      const missing = failure.missing ?? [];
      return NextResponse.json(
        {
          error: "LISTING_INCOMPLETE",
          message: `Add ${missing.map((f) => FIELD_LABELS[f]).join(", ")} before publishing.`,
          missing,
        },
        { status: 422 },
      );
    }
    case "HIDDEN_BY_ADMIN":
      return NextResponse.json(
        { error: "HIDDEN_BY_ADMIN", message: "BIKIE has hidden this bike. Contact support to restore it." },
        { status: 409 },
      );
    case "STALE":
      return NextResponse.json(
        { error: "STALE", message: "This bike changed in the meantime. Refresh and try again." },
        { status: 409 },
      );
    case "INVALID_STATUS_CHANGE":
      return NextResponse.json(
        { error: "INVALID_STATUS_CHANGE", message: "A draft can't be paused. Publish it or keep it as a draft." },
        { status: 409 },
      );
    case "INVALID_RENTAL_DAYS":
      return NextResponse.json(
        { error: "INVALID_RENTAL_DAYS", message: "Minimum rental days can't be more than the maximum." },
        { status: 400 },
      );
    case "MODEL_NOT_FOUND":
      return NextResponse.json(
        { error: "MODEL_NOT_FOUND", message: "That model isn't in the list any more. Pick another, or choose Other." },
        { status: 400 },
      );
    case "MODEL_REQUIRED":
      return NextResponse.json(
        { error: "MODEL_REQUIRED", message: "Pick a model from the list, or enter the make, model and category." },
        { status: 400 },
      );
    case "NOT_A_PARTNER":
      return NextResponse.json(
        { error: "NOT_A_PARTNER", message: "Complete your Service Provider profile first." },
        { status: 403 },
      );
    case "WRONG_PARTNER_TYPE":
      return NextResponse.json(
        { error: "WRONG_PARTNER_TYPE", message: "Only bike rental providers can list bikes." },
        { status: 403 },
      );
    default:
      return bikeNotFound();
  }
}
