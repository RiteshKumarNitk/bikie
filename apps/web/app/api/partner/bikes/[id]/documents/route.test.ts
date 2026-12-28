/**
 * ADR-116 — transport checks for bike papers: the file's real content decides the type, the
 * expiry day becomes "next midnight in India", and someone else's bike is a 404. The fleet
 * application itself is covered in packages/services (fleet.test.ts).
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const { uploadDocument, listDocuments, requirePartnerCapability } = vi.hoisted(() => ({
  uploadDocument: vi.fn(),
  listDocuments: vi.fn(),
  requirePartnerCapability: vi.fn(),
}));

vi.mock("@bikie/services", async () => {
  const blockDates = await import("../../../../../../../../packages/services/src/modules/rentals-bookings/domain/block-dates");
  return {
    getRentalsBookingsModule: () => ({ fleet: { uploadDocument, listDocuments } }),
    istDayEnd: blockDates.istDayEnd,
  };
});
vi.mock("@/lib/require-role", () => ({ requirePartnerCapability }));

import { GET, POST } from "./route";

const params = { params: Promise.resolve({ id: "bike-1" }) };
const PDF = Buffer.from("%PDF-1.7\n...");
const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

function upload(fields: Record<string, string>, file?: { bytes: Buffer; type: string }) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  if (file) form.set("file", new File([new Uint8Array(file.bytes)], "paper", { type: file.type }));
  return new Request("http://localhost", { method: "POST", body: form });
}

afterEach(() => vi.clearAllMocks());

describe("POST /api/partner/bikes/[id]/documents", () => {
  it("uploads a PDF with its expiry as the next India midnight", async () => {
    requirePartnerCapability.mockResolvedValueOnce({ session: { user: { id: "u1" } }, error: null });
    uploadDocument.mockResolvedValueOnce({ ok: true, document: { type: "INSURANCE" } });

    const res = await POST(upload({ type: "INSURANCE", expiresOn: "2027-03-31" }, { bytes: PDF, type: "application/pdf" }), params);

    expect(res.status).toBe(201);
    expect(uploadDocument).toHaveBeenCalledWith("u1", "bike-1", {
      type: "INSURANCE",
      expiresAt: new Date("2027-03-31T18:30:00Z"),
      file: PDF,
      mimeType: "application/pdf",
    });
  });

  it("trusts the bytes, not the label: a text file called a PDF is refused", async () => {
    requirePartnerCapability.mockResolvedValueOnce({ session: { user: { id: "u1" } }, error: null });
    const res = await POST(upload({ type: "RC" }, { bytes: Buffer.from("hello"), type: "application/pdf" }), params);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("UNSUPPORTED_FILE");
    expect(uploadDocument).not.toHaveBeenCalled();
  });

  it("refuses an impossible expiry day and a missing file", async () => {
    requirePartnerCapability.mockResolvedValue({ session: { user: { id: "u1" } }, error: null });
    const bad = await POST(upload({ type: "PUC", expiresOn: "2027-02-30" }, { bytes: PNG_HEADER, type: "image/png" }), params);
    expect((await bad.json()).error).toBe("INVALID_DATE");
    const none = await POST(upload({ type: "RC" }), params);
    expect((await none.json()).error).toBe("NO_FILE");
    expect(uploadDocument).not.toHaveBeenCalled();
  });

  it("maps the service's answers: someone else's bike is 404, a missing expiry is 400", async () => {
    requirePartnerCapability.mockResolvedValue({ session: { user: { id: "u1" } }, error: null });
    uploadDocument.mockResolvedValueOnce({ ok: false, reason: "NOT_FOUND" });
    expect((await POST(upload({ type: "RC" }, { bytes: PNG_HEADER, type: "image/png" }), params)).status).toBe(404);
    uploadDocument.mockResolvedValueOnce({ ok: false, reason: "EXPIRY_REQUIRED" });
    const res = await POST(upload({ type: "PERMIT" }, { bytes: PNG_HEADER, type: "image/png" }), params);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("EXPIRY_REQUIRED");
  });

  it("never reaches the service for a caller who isn't a Service Provider", async () => {
    requirePartnerCapability.mockResolvedValueOnce({ session: null, error: new Response(null, { status: 403 }) });
    expect((await POST(upload({ type: "RC" }, { bytes: PDF, type: "application/pdf" }), params)).status).toBe(403);
    expect(uploadDocument).not.toHaveBeenCalled();
  });
});

describe("GET /api/partner/bikes/[id]/documents", () => {
  it("404s for a bike the caller doesn't own", async () => {
    requirePartnerCapability.mockResolvedValueOnce({ session: { user: { id: "u1" } }, error: null });
    listDocuments.mockResolvedValueOnce({ ok: false, reason: "NOT_FOUND" });
    expect((await GET(new Request("http://localhost"), params)).status).toBe(404);
  });
});
