/** ADR-117 — the bike page calendar: busy spans only, 404 for a bike riders can't see. */
import { describe, expect, it, vi } from "vitest";

const { availability } = vi.hoisted(() => ({ availability: vi.fn() }));
vi.mock("@bikie/services", () => ({ BookingService: { availability } }));

import { GET } from "./route";

const params = (slug: string) => ({ params: Promise.resolve({ slug }) });

describe("GET /api/bikes/:slug/availability", () => {
  it("returns the busy spans", async () => {
    const data = { bikeId: "b1", from: "f", to: "t", busy: [{ start: "s", end: "e" }] };
    availability.mockResolvedValueOnce(data);
    const res = await GET(new Request("http://localhost"), params("classic"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ availability: data });
    expect(availability).toHaveBeenCalledWith("classic");
  });

  it("404 when the bike isn't public", async () => {
    availability.mockResolvedValueOnce(null);
    expect((await GET(new Request("http://localhost"), params("hidden"))).status).toBe(404);
  });
});
