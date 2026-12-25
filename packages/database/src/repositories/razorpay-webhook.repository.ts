import { prisma } from "../client";
import { isUniqueViolation } from "../lib/prisma-errors";

/**
 * Idempotency ledger for `POST /api/webhooks/razorpay` (recurring-subscriptions feature) — one
 * row per Razorpay webhook event id, inserted BEFORE the event is acted on. A unique-violation on
 * `razorpayEventId` means this exact event was already processed (a Razorpay retry, or two
 * concurrent deliveries); the caller treats that as "nothing to do," never re-applying the
 * event's side effects. Same "insert wins the race" idempotency pattern
 * `partner-membership.repository.ts`'s `createMembership` already uses for payment references.
 */
export async function tryClaimEvent(razorpayEventId: string, eventType: string): Promise<boolean> {
  try {
    await prisma.razorpayWebhookEvent.create({ data: { razorpayEventId, eventType } });
    return true;
  } catch (err) {
    if (isUniqueViolation(err)) return false;
    throw err;
  }
}

/**
 * ADR-115: undoes `tryClaimEvent` when processing the event failed, so Razorpay's own retry of
 * the same event id can claim it again and re-run it. Without this, a failed event stayed
 * "already processed" forever and a paid renewal could be lost. `deleteMany` (not `delete`) so an
 * already-missing row is a no-op, never an error.
 */
export async function releaseEvent(razorpayEventId: string): Promise<void> {
  await prisma.razorpayWebhookEvent.deleteMany({ where: { razorpayEventId } });
}
