import { afterEach, describe, expect, it, vi } from "vitest";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyFn = (...args: any[]) => Promise<any>;
const bike = vi.hoisted(() => ({
  findMany: vi.fn<AnyFn>(async () => []),
  count: vi.fn<AnyFn>(async () => 0),
  findFirst: vi.fn<AnyFn>(async () => null),
  groupBy: vi.fn<AnyFn>(async () => []),
}));

vi.mock("../client", () => ({ prisma: { bike } }));
vi.mock("../generated/prisma/client.js", () => ({ Prisma: {} }));

import {
  countBikesByCity,
  findBikeBySlug,
  findBikeForBooking,
  findFeaturedBikes,
  publicBikeWhere,
  searchBikes,
} from "./bike.repository";

afterEach(() => vi.clearAllMocks());

describe("publicBikeWhere — bikes of suspended or unpaid Service Providers are hidden", () => {
  it("allows ownerless and admin-owned bikes, else needs an unsuspended owner with an active membership", () => {
    const now = new Date("2026-12-13T00:00:00Z");
    expect(publicBikeWhere(now)).toEqual({
      // ADR-116: only LIVE listings, and none with an expired insurance, PUC or permit.
      listingStatus: "LIVE",
      documents: { none: { type: { in: ["INSURANCE", "PUC", "PERMIT"] }, expiresAt: { lt: now } } },
      OR: [
        { ownerId: null },
        { owner: { role: "ADMIN" } },
        {
          owner: {
            NOT: { partner: { is: { verificationStatus: "SUSPENDED" } } },
            partnerMembership: { some: { status: "ACTIVE", endDate: { gte: now } } },
          },
        },
      ],
    });
  });

  it("is applied to search (alongside a location search), featured, cities, detail and booking", async () => {
    await searchBikes({ location: "Goa", page: 1, pageSize: 12 });
    const where = bike.findMany.mock.calls[0][0].where;
    expect(where.AND[0].OR).toHaveLength(3);
    expect(where.OR[0]).toEqual({ city: { contains: "Goa", mode: "insensitive" } });

    await findFeaturedBikes(4);
    expect(bike.findMany.mock.calls[1][0].where.OR).toHaveLength(3);

    await countBikesByCity();
    expect(bike.groupBy.mock.calls[0][0].where.OR).toHaveLength(3);

    await findBikeBySlug("x");
    await findBikeForBooking("id-1");
    expect(bike.findFirst.mock.calls[0][0].where).toMatchObject({ slug: "x" });
    expect(bike.findFirst.mock.calls[0][0].where.OR).toHaveLength(3);
    expect(bike.findFirst.mock.calls[1][0].where).toMatchObject({ id: "id-1" });
    expect(bike.findFirst.mock.calls[1][0].where.OR).toHaveLength(3);
  });
});
