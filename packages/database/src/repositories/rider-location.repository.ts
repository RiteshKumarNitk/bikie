import { prisma } from "../client";

// `location` (Unsupported("geography(Point, 4326)")) is invisible to the normal Prisma Client
// API — every read/write against it goes through $queryRaw/$executeRaw here. Plain columns
// (sharingEnabled) still go through the normal Client. See ADR-016 in .docs/DECISIONS.md.

export async function setSharingEnabled(userId: string, enabled: boolean) {
  await prisma.riderLocation.upsert({
    where: { userId },
    create: { userId, sharingEnabled: enabled },
    update: { sharingEnabled: enabled },
  });
}

export async function getSharingEnabled(userId: string): Promise<boolean> {
  const row = await prisma.riderLocation.findUnique({
    where: { userId },
    select: { sharingEnabled: true },
  });
  return row?.sharingEnabled ?? false;
}

/** ADR-045 — independent of `sharingEnabled`: whether this rider should be paged as an SOS
 * dispatch candidate at all. Defaults `true` for a rider with no row yet (never touched either
 * toggle) — opt-out, not opt-in, since every existing rider already receives SOS pings today. */
export async function setReceiveSosAlerts(userId: string, enabled: boolean) {
  await prisma.riderLocation.upsert({
    where: { userId },
    create: { userId, receiveSosAlerts: enabled },
    update: { receiveSosAlerts: enabled },
  });
}

export async function getReceiveSosAlerts(userId: string): Promise<boolean> {
  const row = await prisma.riderLocation.findUnique({
    where: { userId },
    select: { receiveSosAlerts: true },
  });
  return row?.receiveSosAlerts ?? true;
}

/** ADR-123 — the caller's own saved fix plus both SOS toggles, for the read-side SOS visibility
 * rule (who may see an alert outside dispatch). `null` when the rider has never touched either
 * toggle or shared a fix. Latitude/longitude come out of the PostGIS point the same way every
 * other read here gets at it — via raw SQL, since Prisma can't see the `location` column. */
export async function getViewerFix(userId: string): Promise<{
  sharingEnabled: boolean;
  receiveSosAlerts: boolean;
  latitude: number | null;
  longitude: number | null;
  updatedAt: Date;
} | null> {
  const rows = await prisma.$queryRaw<
    Array<{ sharingEnabled: boolean; receiveSosAlerts: boolean; latitude: number | null; longitude: number | null; updatedAt: Date }>
  >`
    SELECT rl."sharingEnabled" AS "sharingEnabled",
           rl."receiveSosAlerts" AS "receiveSosAlerts",
           ST_Y(rl."location"::geometry) AS "latitude",
           ST_X(rl."location"::geometry) AS "longitude",
           rl."updatedAt" AS "updatedAt"
    FROM "rider_location" rl
    WHERE rl."userId" = ${userId}
    LIMIT 1
  `;
  return rows[0] ?? null;
}

/**
 * Updates the GPS fix. Requires sharing to already be enabled — returns the affected row
 * count so the caller can reject if consent isn't on, rather than trusting the client to only
 * call this while opted in. NOTE: ST_MakePoint takes longitude first, then latitude.
 */
export async function updateLocationIfSharing(userId: string, lat: number, lng: number): Promise<number> {
  const result = await prisma.$executeRaw`
    UPDATE "rider_location"
    SET "location" = ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography,
        "updatedAt" = now()
    WHERE "userId" = ${userId} AND "sharingEnabled" = true
  `;
  return result;
}

export interface NearbyRiderRow {
  id: string;
  name: string;
  distanceMeters: number;
}

export interface NearbyRiderContactRow extends NearbyRiderRow {
  phone: string | null;
  email: string;
}

/**
 * Nearby riders around the CALLER's own last known fix (a self-join, not an externally passed
 * lat/lng) — this makes "you must have a fix on file to search" a natural side effect of the
 * query rather than a separate check: if `self.location` is null, `ST_DWithin`/`ST_Distance`
 * against it evaluate to null and every row is filtered out. Only riders with sharing on, a
 * fix on record, and a fix newer than `staleMinutes` are returned — an opted-in-but-abandoned
 * row must never render as "nearby" indefinitely.
 */
export async function findNearby(
  userId: string,
  radiusMeters: number,
  staleMinutes = 15,
): Promise<NearbyRiderRow[]> {
  return prisma.$queryRaw<NearbyRiderRow[]>`
    SELECT u."id" AS "id", u."name" AS "name",
           ST_Distance(rl."location", self."location") AS "distanceMeters"
    FROM "rider_location" rl
    JOIN "user" u ON u."id" = rl."userId"
    JOIN "rider_location" self ON self."userId" = ${userId}
    WHERE rl."sharingEnabled" = true
      AND rl."location" IS NOT NULL
      AND rl."userId" != ${userId}
      AND rl."updatedAt" > now() - (${staleMinutes} || ' minutes')::interval
      AND ST_DWithin(rl."location", self."location", ${radiusMeters})
    ORDER BY "distanceMeters" ASC
    LIMIT 50
  `;
}

/**
 * Nearby riders around an arbitrary GPS fix (used by SOS dispatch). Unlike `findNearby`, this
 * does NOT require the reporter to have opted into live sharing — SOS alerts carry their own
 * lat/lng from the panic button's one-shot geolocation. `receiveSosAlerts = true` (ADR-045) is a
 * second, independent gate from `sharingEnabled` — a rider can stay findable/browsable
 * (`sharingEnabled`) while opting out of being paged as an SOS candidate, or the reverse.
 *
 * `COALESCE("phoneNumber", "phone")` (ADR-080): `phoneNumber` is Better Auth's phone-plugin
 * field, set at every OTP verification and `@unique` — the number that's actually authoritative.
 * `phone` is a secondary mirror synced by a verification callback (`packages/auth/src/server.ts`)
 * and only kept for accounts predating that sync. Selecting bare `phone` risked resolving a
 * `null` contact number for an otherwise-eligible nearby rider — a silent SMS no-op with no
 * error anywhere (`channelsForRecipient` just sees `hasPhone: false` and skips the channel).
 */
export async function findNearbyAroundPoint(
  latitude: number,
  longitude: number,
  excludeUserId: string,
  radiusMeters: number,
  staleMinutes = 30,
): Promise<NearbyRiderContactRow[]> {
  return prisma.$queryRaw<NearbyRiderContactRow[]>`
    SELECT u."id" AS "id", u."name" AS "name",
           COALESCE(u."phoneNumber", u."phone") AS "phone",
           u."email" AS "email",
           ST_Distance(
             rl."location",
             ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography
           ) AS "distanceMeters"
    FROM "rider_location" rl
    JOIN "user" u ON u."id" = rl."userId"
    WHERE rl."sharingEnabled" = true
      AND rl."receiveSosAlerts" = true
      AND rl."location" IS NOT NULL
      AND rl."userId" != ${excludeUserId}
      AND rl."updatedAt" > now() - (${staleMinutes} || ' minutes')::interval
      AND ST_DWithin(
        rl."location",
        ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography,
        ${radiusMeters}
      )
    ORDER BY "distanceMeters" ASC
    LIMIT 50
  `;
}

/** Cron-only, now a deliberate no-op (root cause of a real bug: a Rider's "Be findable"
 * preference silently flipped to OFF any time the app stayed closed past `minutes`, since this
 * used to overwrite the same `sharingEnabled` column the Flutter toggle reads as the user's saved
 * preference — indistinguishable, from the Rider's side, from the setting never having persisted
 * at all). `sharingEnabled` must mean exactly one thing: whether the Rider wants to be findable,
 * set only by their own explicit toggle (`setSharingEnabled` above) — mirrors how Service
 * Provider's `Partner.isAvailable` already works (packages/database/src/repositories/
 * partner.repository.ts's `setAvailability`), with no equivalent auto-reset.
 *
 * "Stale" is a separate, already-solved concept, enforced independently at query time wherever it
 * actually matters: `findNearby` and `findNearbyAroundPoint` below both already filter on
 * `"updatedAt" > now() - staleMinutes` directly, so a Rider whose app has been closed for a while
 * is correctly excluded from nearby/SOS-dispatch results without this function ever needing to
 * touch their saved preference. Kept as a function (not deleted) so the existing cron route/
 * schedule/tests stay valid — intentionally does nothing now that writes would conflict with the
 * invariant above. Returns 0 to match its old "rows affected" contract. */
export async function autoDisableStaleSharing(_minutes: number): Promise<number> {
  return 0;
}
