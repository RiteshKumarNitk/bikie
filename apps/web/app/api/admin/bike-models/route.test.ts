/** ADR-120 — the shared bike model list: public active list, admin list/add/edit with audit. */
import { afterEach, describe, expect, it, vi } from "vitest";

const { listBikeModels, addBikeModel, updateBikeModel, requireRole, logAdminAction, enforceRateLimit } = vi.hoisted(() => ({
  listBikeModels: vi.fn(),
  addBikeModel: vi.fn(),
  updateBikeModel: vi.fn(),
  requireRole: vi.fn(),
  logAdminAction: vi.fn(),
  enforceRateLimit: vi.fn(async () => null),
}));

vi.mock("@bikie/services", () => ({
  getRentalsBookingsModule: () => ({ fleet: { listBikeModels, addBikeModel, updateBikeModel } }),
}));
vi.mock("@/lib/require-role", () => ({ requireRole }));
vi.mock("@/lib/audit", () => ({ logAdminAction }));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit }));

import { GET as publicList } from "../../bike-models/route";
import { GET as adminList, POST as addModel } from "./route";
import { PATCH as editModel } from "./[id]/route";

const activa = {
  id: "bm-1",
  brand: "Honda",
  name: "Activa 6G",
  category: "SCOOTER",
  engineCc: 110,
  fuelType: "PETROL",
  transmission: "GEARLESS",
  imageUrl: null,
  isActive: true,
};
const json = (body: unknown, method = "POST") =>
  new Request("http://localhost", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const params = { params: Promise.resolve({ id: "bm-1" }) };
const asAdmin = () => requireRole.mockResolvedValue({ session: { user: { id: "admin-1" } }, error: null });

afterEach(() => vi.clearAllMocks());

describe("GET /api/bike-models", () => {
  it("lists active models only, without a login", async () => {
    listBikeModels.mockResolvedValueOnce([activa]);
    const res = await publicList();
    expect(await res.json()).toEqual({ models: [activa] });
    expect(listBikeModels).toHaveBeenCalledWith(false);
    expect(requireRole).not.toHaveBeenCalled();
  });
});

describe("/api/admin/bike-models", () => {
  it("admin-only, and the admin list includes switched-off models", async () => {
    requireRole.mockResolvedValueOnce({ session: null, error: new Response(null, { status: 403 }) });
    expect((await adminList()).status).toBe(403);
    expect(listBikeModels).not.toHaveBeenCalled();

    asAdmin();
    listBikeModels.mockResolvedValueOnce([activa, { ...activa, id: "bm-2", isActive: false }]);
    expect((await (await adminList()).json()).models).toHaveLength(2);
    expect(listBikeModels).toHaveBeenCalledWith(true);
  });

  it("adds a model, audits it, and refuses a duplicate with 409", async () => {
    asAdmin();
    addBikeModel.mockResolvedValueOnce({ ok: true, model: activa });
    const res = await addModel(json({ brand: "Honda", name: "Activa 6G", category: "SCOOTER", engineCc: 110, fuelType: "PETROL" }));
    expect(res.status).toBe(201);
    expect(logAdminAction).toHaveBeenCalledWith(expect.objectContaining({ action: "CREATE_BIKE_MODEL", entity: "BikeModel", entityId: "bm-1" }));

    addBikeModel.mockResolvedValueOnce({ ok: false, reason: "DUPLICATE" });
    expect((await addModel(json({ brand: "Honda", name: "Activa 6G", category: "SCOOTER" }))).status).toBe(409);
    expect(logAdminAction).toHaveBeenCalledTimes(1);
  });

  it("rejects an unknown category, a blank name or a silly cc before calling the service", async () => {
    asAdmin();
    expect((await addModel(json({ brand: "Honda", name: "X", category: "TRUCK" }))).status).toBe(400);
    expect((await addModel(json({ brand: "Honda", name: "  ", category: "SCOOTER" }))).status).toBe(400);
    expect((await addModel(json({ brand: "Honda", name: "X", category: "SCOOTER", engineCc: 5 }))).status).toBe(400);
    expect(addBikeModel).not.toHaveBeenCalled();
  });

  it("edits or switches off a model; unknown is 404, a clash is 409, an empty edit is 400", async () => {
    asAdmin();
    updateBikeModel.mockResolvedValueOnce({ ok: true, model: { ...activa, isActive: false } });
    const res = await editModel(json({ isActive: false }, "PATCH"), params);
    expect(res.status).toBe(200);
    expect(updateBikeModel).toHaveBeenCalledWith("bm-1", { isActive: false });
    expect(logAdminAction).toHaveBeenCalledWith(expect.objectContaining({ action: "UPDATE_BIKE_MODEL", entityId: "bm-1" }));

    updateBikeModel.mockResolvedValueOnce({ ok: false, reason: "NOT_FOUND" });
    expect((await editModel(json({ name: "Dio" }, "PATCH"), params)).status).toBe(404);
    updateBikeModel.mockResolvedValueOnce({ ok: false, reason: "DUPLICATE" });
    expect((await editModel(json({ name: "Dio" }, "PATCH"), params)).status).toBe(409);
    expect((await editModel(json({}, "PATCH"), params)).status).toBe(400);
  });

  it("sets or removes a model's one common photo; only https links", async () => {
    asAdmin();
    const photo = "https://res.cloudinary.com/demo/image/upload/activa.jpg";
    updateBikeModel.mockResolvedValueOnce({ ok: true, model: { ...activa, imageUrl: photo } });
    const res = await editModel(json({ imageUrl: photo }, "PATCH"), params);
    expect(res.status).toBe(200);
    expect(updateBikeModel).toHaveBeenLastCalledWith("bm-1", { imageUrl: photo });
    expect((await res.json()).model.imageUrl).toBe(photo);

    updateBikeModel.mockResolvedValueOnce({ ok: true, model: activa });
    expect((await editModel(json({ imageUrl: "" }, "PATCH"), params)).status).toBe(200);
    expect(updateBikeModel).toHaveBeenLastCalledWith("bm-1", { imageUrl: "" });
    updateBikeModel.mockResolvedValueOnce({ ok: true, model: activa });
    expect((await editModel(json({ imageUrl: null }, "PATCH"), params)).status).toBe(200);

    const calls = updateBikeModel.mock.calls.length;
    expect((await editModel(json({ imageUrl: "http://example.com/a.jpg" }, "PATCH"), params)).status).toBe(400);
    expect((await editModel(json({ imageUrl: "not a link" }, "PATCH"), params)).status).toBe(400);
    expect((await addModel(json({ brand: "Honda", name: "Dio", category: "SCOOTER", imageUrl: "javascript:alert(1)" }))).status).toBe(400);
    expect(updateBikeModel.mock.calls.length).toBe(calls);
  });

  it("is rate limited for writes", async () => {
    asAdmin();
    enforceRateLimit.mockResolvedValueOnce(new Response(null, { status: 429 }) as never);
    expect((await addModel(json({ brand: "Honda", name: "X", category: "SCOOTER" }))).status).toBe(429);
    expect(addBikeModel).not.toHaveBeenCalled();
  });
});
