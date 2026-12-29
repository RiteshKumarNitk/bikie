import type { NotificationType } from "@bikie/types";
import type { RentalsBookingsPorts } from "../ports";

/** ADR-117 — where a tap on the notification takes the user: a rider's booking, an owner's
 * booking list, or an owner's fleet. */
export type BookingNoticeEntity = "booking" | "partner_booking" | "partner_bike";

/** ADR-117 — sends a rental notification. Never throws: a failed notification must not undo or
 * fail the booking change that caused it. A null user (BIKIE-owned stock has no owner) is skipped. */
export function createBookingTeller(ports: RentalsBookingsPorts) {
  return async function tell(
    userId: string | null,
    type: NotificationType,
    title: string,
    body: string,
    entity: BookingNoticeEntity,
    entityId: string,
  ): Promise<void> {
    if (!userId) return;
    await ports.notifier.notify(userId, type, title, body, entity, entityId).catch((err) =>
      console.error(`BOOKING_NOTIFY_FAILED type=${type} entityId=${entityId} error=${String(err).slice(0, 200)}`),
    );
  };
}
