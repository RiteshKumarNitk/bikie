/**
 * ADR-123 — an SOS is visible outside dispatch only to people the dispatch itself would reach:
 * the reporter, the assigned helper (while the alert is open), admins, anyone who was paged or
 * already offered/declined, and active riders whose SAVED location is inside the alert's
 * current radius. Covers the nearby list, detail by ID, the distance rounding, and the helper
 * losing contact details once the SOS is over.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@bikie/database", () => ({
  sosRepository: {},
  sosSessionRepository: { AlreadyAssignedError: class extends Error {}, OfferNotAvailableError: class extends Error {} },
  sosTimelineRepository: {},
  communityRepository: {},
  riderLocationRepository: {},
  partnerRepository: {},
  riderProfileRepository: {},
  userRepository: {},
  notificationRepository: {},
  reputationRepository: {
    recordAssist: vi.fn(async () => undefined),
    recordRating: vi.fn(async () => undefined),
    getStats: vi.fn(async () => null),
  },
}));
vi.mock("../../../notification.service", () => ({
  NotificationService: { notify: vi.fn(async () => undefined) },
}));
vi.mock("../../../lib/realtime", () => ({
  RealtimeService: { publishToUser: vi.fn(), publishGlobal: vi.fn(), publishToAdmins: vi.fn() },
}));
vi.mock("../../../push.service", () => ({
  PushService: { sendToUser: vi.fn(async () => undefined) },
}));

import type { RawSOSAlertDTO } from "./domain/pii-redaction";
import { isPrivilegedViewer } from "./domain/pii-redaction";
import {
  evaluateViewerFix,
  roundDistanceForViewer,
  sosRadiusMaxMeters,
  sosRadiusStartMeters,
  type SosViewerFix,
} from "./domain/sos-visibility";
import { createSafetyLocationModule } from "./public";
import { emptyRepos, fakeCommunications, sampleAlert } from "./safety-location.test-support";

afterEach(() => {
  vi.unstubAllEnvs();
});

// Alert in Jaipur. 0.01° of latitude is about 1.11 km.
const ALERT_LAT = 26.9;
const ALERT_LNG = 75.8;
const kmNorth = (km: number) => ALERT_LAT + km / 111.2;

const rider = { userId: "viewer-1", isAdmin: false, isServiceProvider: false };

function fix(overrides: Partial<SosViewerFix> = {}): SosViewerFix {
  return {
    sharingEnabled: true,
    receiveSosAlerts: true,
    latitude: kmNorth(3),
    longitude: ALERT_LNG,
    updatedAt: new Date(),
    ...overrides,
  };
}

function buildModule(opts: {
  alerts?: RawSOSAlertDTO[];
  viewerFix?: SosViewerFix | null;
  notified?: string[];
  responded?: string[];
  updateLocationIfSharing?: ReturnType<typeof vi.fn>;
}) {
  const alerts = opts.alerts ?? [sampleAlert({ userId: "reporter-1", type: "BIKE_BREAKDOWN", latitude: ALERT_LAT, longitude: ALERT_LNG })];
  const base = emptyRepos();
  const findAlertIdsNotifiedToUser = vi.fn(async () => new Set(opts.notified ?? []));
  const module = createSafetyLocationModule({
    ...emptyRepos({
      sosAlerts: {
        ...base.sosAlerts,
        getActiveAlerts: vi.fn(async () => alerts.filter((a) => a.status === "ACTIVE")),
        getAlertById: vi.fn(async (id: string) => alerts.find((a) => a.id === id) ?? null),
        findAlertIdsNotifiedToUser,
      } as any,
      riderLocation: {
        ...base.riderLocation,
        getViewerFix: vi.fn(async () => (opts.viewerFix === undefined ? fix() : opts.viewerFix)),
        updateLocationIfSharing: opts.updateLocationIfSharing ?? vi.fn(async () => 1),
      } as any,
      sosOffers: {
        ...base.sosOffers,
        findRespondedAlertIds: vi.fn(async () => new Set(opts.responded ?? [])),
      } as any,
    }),
    communications: fakeCommunications(),
  });
  return { module, findAlertIdsNotifiedToUser };
}

describe("sos-visibility domain", () => {
  it("treats a viewer as active only with sharing on, SOS alerts on and a fix under 30 minutes old", () => {
    expect(evaluateViewerFix(fix())).toMatchObject({ ok: true });
    expect(evaluateViewerFix(null)).toEqual({ ok: false, reason: "LOCATION_SHARING_OFF" });
    expect(evaluateViewerFix(fix({ sharingEnabled: false }))).toEqual({ ok: false, reason: "LOCATION_SHARING_OFF" });
    expect(evaluateViewerFix(fix({ receiveSosAlerts: false }))).toEqual({ ok: false, reason: "SOS_ALERTS_OFF" });
    expect(evaluateViewerFix(fix({ latitude: null, longitude: null }))).toEqual({ ok: false, reason: "LOCATION_STALE" });
    const old = new Date(Date.now() - 31 * 60_000);
    expect(evaluateViewerFix(fix({ updatedAt: old }))).toEqual({ ok: false, reason: "LOCATION_STALE" });
  });

  it("rounds distances to 500 m steps, never below 500 m", () => {
    expect(roundDistanceForViewer(12)).toBe(500);
    expect(roundDistanceForViewer(740)).toBe(500);
    expect(roundDistanceForViewer(760)).toBe(1000);
    expect(roundDistanceForViewer(2_812)).toBe(3000);
  });

  it("reads the start and max radius from SOS_RADIUS_START_KM / SOS_RADIUS_MAX_KM, with 5 and 20 km defaults", () => {
    expect(sosRadiusStartMeters()).toBe(5_000);
    expect(sosRadiusMaxMeters()).toBe(20_000);
    vi.stubEnv("SOS_RADIUS_START_KM", "10");
    vi.stubEnv("SOS_RADIUS_MAX_KM", "30");
    expect(sosRadiusStartMeters()).toBe(10_000);
    expect(sosRadiusMaxMeters()).toBe(30_000);
    vi.stubEnv("SOS_RADIUS_START_KM", "not-a-number");
    expect(sosRadiusStartMeters()).toBe(5_000);
  });

  it("keeps the assigned helper privileged only while the alert is ACTIVE", () => {
    const viewer = { userId: "helper-1", isAdmin: false };
    expect(isPrivilegedViewer({ userId: "r", assignedHelperId: "helper-1", status: "ACTIVE" }, viewer)).toBe(true);
    expect(isPrivilegedViewer({ userId: "r", assignedHelperId: "helper-1", status: "RESOLVED" }, viewer)).toBe(false);
    expect(isPrivilegedViewer({ userId: "r", assignedHelperId: "helper-1", status: "FALSE_ALARM" }, viewer)).toBe(false);
    expect(isPrivilegedViewer({ userId: "r", assignedHelperId: "helper-1", status: "RESOLVED" }, { userId: "r", isAdmin: false })).toBe(true);
  });
});

describe("sos.getNearbyAlertsForViewer", () => {
  it("shows an alert to an active rider inside its current radius, with a rounded distance and redacted contact info", async () => {
    const { module } = buildModule({ viewerFix: fix({ latitude: kmNorth(3) }) });
    const { alerts, reason } = await module.sos.getNearbyAlertsForViewer(rider);

    expect(reason).toBeNull();
    expect(alerts).toHaveLength(1);
    expect(alerts[0].distanceMeters).toBe(3000);
    expect(alerts[0].userPhone).toBeNull();
    expect(alerts[0].latitude).toBeNull();
  });

  it("hides an alert from an active rider outside its current radius until the radius widens", async () => {
    const at5km = sampleAlert({ userId: "reporter-1", type: "BIKE_BREAKDOWN", latitude: ALERT_LAT, longitude: ALERT_LNG, currentRadiusMeters: 5_000 });
    const at10km = { ...at5km, currentRadiusMeters: 10_000 };

    const before = await buildModule({ alerts: [at5km], viewerFix: fix({ latitude: kmNorth(8) }) }).module.sos.getNearbyAlertsForViewer(rider);
    expect(before.alerts).toHaveLength(0);

    const after = await buildModule({ alerts: [at10km], viewerFix: fix({ latitude: kmNorth(8) }) }).module.sos.getNearbyAlertsForViewer(rider);
    expect(after.alerts).toHaveLength(1);
  });

  it.each([
    ["LOCATION_SHARING_OFF", fix({ sharingEnabled: false })],
    ["SOS_ALERTS_OFF", fix({ receiveSosAlerts: false })],
    ["LOCATION_STALE", fix({ updatedAt: new Date(Date.now() - 31 * 60_000) })],
  ] as const)("returns no nearby alerts and reason %s for a viewer who isn't an active rider", async (expected, viewerFix) => {
    const { module } = buildModule({ viewerFix });
    const { alerts, reason } = await module.sos.getNearbyAlertsForViewer(rider);
    expect(alerts).toHaveLength(0);
    expect(reason).toBe(expected);
  });

  it("keeps showing an alert to a rider who was paged for it, even after they moved out of range", async () => {
    const { module } = buildModule({ viewerFix: fix({ latitude: kmNorth(12) }), notified: ["alert-1"] });
    const { alerts } = await module.sos.getNearbyAlertsForViewer(rider);
    expect(alerts.map((a) => a.id)).toEqual(["alert-1"]);
  });

  it("keeps showing an alert to a rider who already offered or declined on it", async () => {
    const { module } = buildModule({ viewerFix: null, responded: ["alert-1"] });
    const { alerts, reason } = await module.sos.getNearbyAlertsForViewer(rider);
    expect(alerts).toHaveLength(1);
    expect(reason).toBe("LOCATION_SHARING_OFF");
  });

  it("always shows the reporter their own alert, unredacted", async () => {
    const { module } = buildModule({ viewerFix: null });
    const { alerts } = await module.sos.getNearbyAlertsForViewer({ ...rider, userId: "reporter-1" });
    expect(alerts).toHaveLength(1);
    expect(alerts[0].userPhone).not.toBeNull();
  });

  it("saves a client-sent fix through updateLocationIfSharing before reading the saved location", async () => {
    const updateLocationIfSharing = vi.fn(async () => 1);
    const { module } = buildModule({ updateLocationIfSharing });
    await module.sos.getNearbyAlertsForViewer(rider, { latitude: 1, longitude: 2 });
    expect(updateLocationIfSharing).toHaveBeenCalledWith("viewer-1", 1, 2);
  });

  it("still hides a RED alert from a Service Provider viewer (ADR-064)", async () => {
    const red = sampleAlert({ userId: "reporter-1", type: "ACCIDENT", latitude: ALERT_LAT, longitude: ALERT_LNG });
    const { module } = buildModule({ alerts: [red] });
    const { alerts } = await module.sos.getNearbyAlertsForViewer({ ...rider, isServiceProvider: true });
    expect(alerts).toHaveLength(0);
  });
});

describe("sos.getAlertByIdForViewer", () => {
  it("returns null for a rider who is far away and was never paged", async () => {
    const { module } = buildModule({ viewerFix: fix({ latitude: kmNorth(12) }) });
    expect(await module.sos.getAlertByIdForViewer("alert-1", rider)).toBeNull();
  });

  it("returns null for a rider with no saved location who was never paged", async () => {
    const { module } = buildModule({ viewerFix: null });
    expect(await module.sos.getAlertByIdForViewer("alert-1", rider)).toBeNull();
  });

  it("returns the redacted alert to a rider who was paged for it", async () => {
    const { module } = buildModule({ viewerFix: null, notified: ["alert-1"] });
    const alert = await module.sos.getAlertByIdForViewer("alert-1", rider);
    expect(alert).not.toBeNull();
    expect(alert?.userPhone).toBeNull();
  });

  it("returns the alert to an active rider inside its current radius", async () => {
    const { module } = buildModule({ viewerFix: fix({ latitude: kmNorth(2) }) });
    const alert = await module.sos.getAlertByIdForViewer("alert-1", rider);
    expect(alert?.distanceMeters).toBe(2000);
  });

  it("returns the full alert to an admin and to the reporter", async () => {
    const { module } = buildModule({ viewerFix: null });
    expect((await module.sos.getAlertByIdForViewer("alert-1", { ...rider, isAdmin: true }))?.userPhone).not.toBeNull();
    expect((await module.sos.getAlertByIdForViewer("alert-1", { ...rider, userId: "reporter-1" }))?.userPhone).not.toBeNull();
  });

  it("gives the assigned helper contact details while ACTIVE, and only the redacted alert once it's RESOLVED", async () => {
    const base = { userId: "reporter-1", type: "BIKE_BREAKDOWN", latitude: ALERT_LAT, longitude: ALERT_LNG, assignedHelperId: "helper-1" };
    const helper = { ...rider, userId: "helper-1" };

    const open = await buildModule({ alerts: [sampleAlert(base)], viewerFix: null }).module.sos.getAlertByIdForViewer("alert-1", helper);
    expect(open?.userPhone).not.toBeNull();

    const closed = await buildModule({ alerts: [sampleAlert({ ...base, status: "RESOLVED" })], viewerFix: null }).module.sos.getAlertByIdForViewer(
      "alert-1",
      helper,
    );
    expect(closed).not.toBeNull();
    expect(closed?.userPhone).toBeNull();
    expect(closed?.latitude).toBeNull();
  });

  it("leaves Service Provider viewers on the existing rule: Amber visible, Red hidden", async () => {
    const sp = { ...rider, isServiceProvider: true };
    const amber = await buildModule({ viewerFix: null }).module.sos.getAlertByIdForViewer("alert-1", sp);
    expect(amber).not.toBeNull();

    const red = sampleAlert({ userId: "reporter-1", type: "MEDICAL", latitude: ALERT_LAT, longitude: ALERT_LNG });
    expect(await buildModule({ alerts: [red], viewerFix: null }).module.sos.getAlertByIdForViewer("alert-1", sp)).toBeNull();
  });
});
