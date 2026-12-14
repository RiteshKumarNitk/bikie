import type { OfferWriteError } from "@bikie/services";

/** English admin-facing messages for offer validation failures. */
export const OFFER_WRITE_ERRORS: Record<OfferWriteError, { status: number; message: string }> = {
  INVALID_DURATION: { status: 400, message: "Duration must be 1–1098 days or 1–36 months." },
  CODE_REQUIRED: { status: 400, message: "Promo codes and campaigns need a code." },
  CODE_NOT_ALLOWED: { status: 400, message: "Free trials and launch offers don't use a code." },
  INVALID_CODE: { status: 400, message: "Code must be 4–32 letters, numbers or hyphens." },
  CODE_TAKEN: { status: 409, message: "This code is already used by another offer." },
  INVALID_DATES: { status: 400, message: "End date must be after the start date." },
  LIMIT_BELOW_CLAIMED: { status: 409, message: "The limit can't be lower than the number already claimed." },
  NOT_FOUND: { status: 404, message: "Offer not found." },
};
