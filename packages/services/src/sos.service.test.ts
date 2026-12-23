import { describe, expect, it } from "vitest";
import type { SOSAlertDTO } from "@bikie/types";
import { SOSService } from "./sos.service";

const alert: SOSAlertDTO = {
  id: "alert-1",
  userId: "reporter-1",
  userName: "Reporter One",
  userPhone: "+91-9999999999",
  userEmail: "reporter@bikie.app",
  type: "ACCIDENT",
  description: null,
  latitude: 26.9,
  longitude: 75.8,
  city: "Jaipur",
  status: "ACTIVE",
  severity: "EMERGENCY",
  escalationTier: "NEARBY_RIDERS_GENERAL",
  currentRadiusMeters: 5000,
  assignedHelperId: null,
  resolvedAt: null,
  createdAt: "2026-12-22T00:00:00.000Z",
  placeName: "MI Road",
  area: "C-Scheme",
  formattedAddress: "MI Road, C-Scheme, Jaipur",
  riderVehicleType: null,
  riderVehicleBrand: null,
  riderVehicleModel: null,
  riderVehicleRegistrationNumber: null,
};

describe("SOSService.redactAlertForRealtimeViewer", () => {
  it("redacts contact info and exact location for an unrelated viewer", () => {
    const redacted = SOSService.redactAlertForRealtimeViewer(alert, { userId: "bystander-1", isAdmin: false });

    expect(redacted.userPhone).toBeNull();
    expect(redacted.userEmail).toBeNull();
    expect(redacted.latitude).toBeNull();
    expect(redacted.longitude).toBeNull();
    expect(redacted.formattedAddress).toBeNull();
    expect(redacted.userName).toBe("Reporter One");
    expect(redacted.city).toBe("Jaipur");
  });

  it("keeps the alert intact for its own reporter", () => {
    const result = SOSService.redactAlertForRealtimeViewer(alert, { userId: "reporter-1", isAdmin: false });
    expect(result).toEqual(alert);
  });

  it("keeps the alert intact for the assigned helper", () => {
    const assigned = { ...alert, assignedHelperId: "helper-1" };
    const result = SOSService.redactAlertForRealtimeViewer(assigned, { userId: "helper-1", isAdmin: false });
    expect(result.userPhone).toBe("+91-9999999999");
    expect(result.latitude).toBe(26.9);
  });

  it("keeps the alert intact for an admin", () => {
    const result = SOSService.redactAlertForRealtimeViewer(alert, { userId: "admin-1", isAdmin: true });
    expect(result).toEqual(alert);
  });
});
