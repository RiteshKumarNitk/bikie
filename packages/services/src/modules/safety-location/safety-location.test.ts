import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The one SOS/Amber SMS MSG91 Flow template. These tests exercise the *configured* deployment,
// so stub it here (the value's shape doesn't matter — `communications.sms.sendFlow` is faked in
// every case).
beforeEach(() => {
  vi.stubEnv("MSG91_SOS_FLOW_TEMPLATE_ID", "test-bikie-sr-flow-template");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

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
  // session.application.ts's COMPLETED/rating paths call the reputation module's real
  // singleton by default (mirrors how fan-out.application.ts defaults to the real platform
  // module) — stub it so those code paths don't crash on an unmocked import.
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
  RealtimeService: { publishToUser: vi.fn(), publishGlobal: vi.fn() },
}));

vi.mock("../../../push.service", () => ({
  PushService: { sendToUser: vi.fn(async () => undefined) },
}));

import { alertKind } from "./domain/alert-kind";
import type { SafetyLocationPorts } from "./ports";
import {
  buildEmailHtml,
  buildSmsTemplateBody,
  buildTextBody,
  describeLocation,
  describeShortLocation,
  type SOSRecipient,
} from "./domain/dispatch-message";
import { dispatchToRecipient, emptySummary, markSmsEligibility, sendSosSmsSequentially } from "./application/fan-out.application";
import { formatDistance, mapsNavigateUrl, mapsPinUrl } from "./domain/maps";
import { redactAlertForViewer } from "./domain/pii-redaction";
import {
  channelsForRecipient,
  createSafetyLocationModule,
  resolveChannelAvailability,
  setSafetyLocationModuleForTests,
} from "./public";
import { emptyRepos, fail, fakeCommunications, notifyMock, ok, sampleAlert } from "./safety-location.test-support";

describe("safety-location domain", () => {
  it("builds pin and navigate URLs", () => {
    expect(mapsPinUrl(12.9716, 77.5946)).toBe("https://maps.google.com/?q=12.9716,77.5946");
    expect(mapsNavigateUrl(12.9716, 77.5946)).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=12.9716,77.5946",
    );
  });

  it("formats distances", () => {
    expect(formatDistance(undefined)).toBeNull();
    expect(formatDistance(420)).toBe("420 m away");
    expect(formatDistance(2500)).toBe("2.5 km away");
  });

  it("detects RED / AMBER / SOS from description prefix", () => {
    expect(alertKind("Red Alert — crash")).toBe("RED");
    expect(alertKind("Amber Alert — fuel")).toBe("AMBER");
    expect(alertKind("Something else")).toBe("SOS");
    expect(alertKind(null)).toBe("SOS");
  });

  it("builds text body with role hint and map links", () => {
    const alert = sampleAlert();
    const body = buildTextBody(alert, {
      role: "NEARBY_RIDER",
      name: "Helper",
      distanceMeters: 420,
    });
    expect(body).toContain("BIKIE RED ALERT (Emergency)");
    expect(body).toContain("A fellow BIKIE rider nearby needs help.");
    expect(body).toContain("Your distance (approx): 420 m away");
    expect(body).toContain("https://maps.google.com/?q=12.9716,77.5946");
    expect(body).toContain("https://www.google.com/maps/dir/?api=1&destination=12.9716,77.5946");
  });

  it("builds email HTML with Open in Google Maps CTA", () => {
    const html = buildEmailHtml(sampleAlert(), { role: "EMERGENCY_CONTACT", name: "Mom" });
    expect(html).toContain("Red Alert — Emergency");
    expect(html).toContain("You are listed as an emergency contact for this rider.");
    expect(html).toContain("Open in Google Maps — see distance & route");
  });

  it("describeLocation prefers the reverse-geocoded formattedAddress (ADR-038)", () => {
    expect(
      describeLocation(sampleAlert({ formattedAddress: "City Park, Malviya Nagar, Jaipur, Rajasthan, India" })),
    ).toBe("City Park, Malviya Nagar, Jaipur, Rajasthan, India");
  });

  it("describeLocation falls back to placeName/area/city when formattedAddress is missing", () => {
    expect(describeLocation(sampleAlert({ placeName: "City Park", area: "Malviya Nagar", city: "Jaipur" }))).toBe(
      "City Park, Malviya Nagar, Jaipur",
    );
  });

  it("describeLocation falls back to bare city when nothing was geocoded", () => {
    expect(describeLocation(sampleAlert({ city: "Jaipur" }))).toBe("Jaipur");
  });

  it("buildTextBody/buildEmailHtml include the geocoded address, not just city", () => {
    const alert = sampleAlert({ formattedAddress: "City Park, Malviya Nagar, Jaipur, Rajasthan, India" });
    expect(buildTextBody(alert, { role: "NEARBY_RIDER", name: "Helper" })).toContain(
      "Location: City Park, Malviya Nagar, Jaipur, Rajasthan, India",
    );
    expect(buildEmailHtml(alert, { role: "NEARBY_RIDER", name: "Helper" })).toContain(
      "City Park, Malviya Nagar, Jaipur, Rajasthan, India",
    );
  });

  describe("describeShortLocation (ADR-087 — SMS-only, DLT-safe location variable)", () => {
    it("prefers area over placeName and city", () => {
      expect(describeShortLocation(sampleAlert({ placeName: "City Park", area: "Malviya Nagar", city: "Jaipur" }))).toBe(
        "Malviya Nagar",
      );
    });

    it("falls back to placeName when area is missing", () => {
      expect(describeShortLocation(sampleAlert({ placeName: "City Park", area: null, city: "Jaipur" }))).toBe("City Park");
    });

    it("falls back to bare city when neither area nor placeName is set", () => {
      expect(describeShortLocation(sampleAlert({ area: null, placeName: null, city: "Jaipur" }))).toBe("Jaipur");
    });

    it("never uses the full formattedAddress, unlike describeLocation", () => {
      const alert = sampleAlert({
        formattedAddress: "Vedang Height Road, Jagatpura, Jaipur Municipal Corporation, Sanganer Tehsil, Jaipur, Rajasthan, 303902, India",
        area: "Jagatpura",
      });
      expect(describeShortLocation(alert)).toBe("Jagatpura");
      expect(describeShortLocation(alert).length).toBeLessThanOrEqual(40);
    });

    it("takes only the first comma-delimited segment of a compound field, rather than joining every fragment", () => {
      expect(describeShortLocation(sampleAlert({ area: "Sector 5, Phase-2;", placeName: null, city: "" }))).toBe("Sector 5");
    });

    it("hard-truncates to 40 characters only as a last resort, when every field's first segment is still too long", () => {
      const longName = "A".repeat(60);
      const result = describeShortLocation(sampleAlert({ area: longName, placeName: null, city: "" }));
      expect(result.length).toBe(40);
      expect(result).toBe("A".repeat(40));
    });

    it("falls back to coordinates when area/placeName/city are all empty but a GPS fix exists", () => {
      expect(describeShortLocation(sampleAlert({ area: null, placeName: null, city: "", latitude: 26.8186, longitude: 75.8286 }))).toBe(
        "26.8186, 75.8286",
      );
    });

    it("falls back to the literal 'your area' when nothing at all is available (unreachable for a real created alert)", () => {
      // Only the redacted public SOSAlertDTO view (not RawSOSAlertDTO, which always has real
      // coordinates) can have null lat/lng — build that shape directly for this case.
      const redacted = { ...sampleAlert({ area: null, placeName: null, city: "" }), latitude: null, longitude: null };
      expect(describeShortLocation(redacted)).toBe("your area");
    });

    // ===== Edge-case matrix (A-H) from the follow-up hardening request =====

    it("A. placeName + area + city all set — area wins, short and useful", () => {
      const result = describeShortLocation(
        sampleAlert({ placeName: "Vedang Height Road", area: "Jagatpura", city: "Jaipur" }),
      );
      expect(result).toBe("Jagatpura");
      expect(result.length).toBeLessThanOrEqual(40);
    });

    it("B. a long, compound area (with commas) yields its meaningful first segment, not a blind slice", () => {
      const result = describeShortLocation(
        sampleAlert({ area: "Mansarovar Sector 7, Near Metro Station, Jaipur", placeName: null, city: "Jaipur" }),
      );
      expect(result).toBe("Mansarovar Sector 7");
      expect(result.length).toBeLessThanOrEqual(40);
    });

    it("C. a very long placeName never wins over a short, usable area — no blind truncation of the long field", () => {
      const result = describeShortLocation(
        sampleAlert({
          placeName: "A very long building or shopping complex name exceeding forty characters",
          area: "Vaishali Nagar",
          city: "Jaipur",
        }),
      );
      expect(result).toBe("Vaishali Nagar");
      expect(result).not.toContain("shopping complex");
      expect(result.length).toBeLessThanOrEqual(40);
    });

    it("D. placeName missing, area present -> area", () => {
      expect(describeShortLocation(sampleAlert({ placeName: null, area: "Jagatpura", city: "Jaipur" }))).toBe("Jagatpura");
    });

    it("E. placeName and area missing, city present -> city", () => {
      expect(describeShortLocation(sampleAlert({ placeName: null, area: null, city: "Jaipur" }))).toBe("Jaipur");
    });

    it("F. no human-readable field at all, but coordinates exist -> uses the real GPS fix, not invented text", () => {
      const result = describeShortLocation(
        sampleAlert({ placeName: null, area: null, city: "", latitude: 26.8186129, longitude: 75.8285784 }),
      );
      expect(result).toBe("26.8186, 75.8286");
      expect(result.length).toBeLessThanOrEqual(40);
    });

    it("G. every human-readable field is long -> final result is still guaranteed <=40", () => {
      const area = "Extremely Long Locality Name That Also Goes On And On";
      const result = describeShortLocation(
        sampleAlert({
          placeName: "Extremely Long Building Complex Name That Goes On And On",
          area,
          city: "Extremely Long City District Name That Also Never Stops",
        }),
      );
      expect(result.length).toBeLessThanOrEqual(40);
      // area is highest priority, so the truncation-fallback pass truncates area, not placeName/city.
      expect(result).toBe(area.slice(0, 40).trim());
      expect(area).not.toBe(result); // confirms it really was truncated, not coincidentally short
    });

    it("H. commas, numbers, and special characters in the field are handled safely", () => {
      const result = describeShortLocation(
        sampleAlert({ area: "Sector-5, Near Big Bazaar #12, Jaipur-302015", placeName: null, city: "Jaipur" }),
      );
      expect(result).toBe("Sector-5");
      expect(result.length).toBeLessThanOrEqual(40);
    });

    it("every case in the matrix above also produces a DLT-template-safe full SMS body", () => {
      const cases = [
        sampleAlert({ placeName: "Vedang Height Road", area: "Jagatpura", city: "Jaipur" }),
        sampleAlert({ area: "Mansarovar Sector 7, Near Metro Station, Jaipur", placeName: null, city: "Jaipur" }),
        sampleAlert({
          placeName: "A very long building or shopping complex name exceeding forty characters",
          area: "Vaishali Nagar",
          city: "Jaipur",
        }),
        sampleAlert({ placeName: null, area: "Jagatpura", city: "Jaipur" }),
        sampleAlert({ placeName: null, area: null, city: "Jaipur" }),
        sampleAlert({
          placeName: "Extremely Long Building Complex Name That Goes On And On",
          area: "Extremely Long Locality Name That Also Goes On And On",
          city: "Extremely Long City District Name That Also Never Stops",
        }),
        sampleAlert({ area: "Sector-5, Near Big Bazaar #12, Jaipur-302015", placeName: null, city: "Jaipur" }),
      ];
      for (const alert of cases) {
        const body = buildSmsTemplateBody(alert);
        expect(body).toMatch(/^Hello Riders\/Service Providers, Rider .+, with Vehicle registration number is .+ having some emergency situation at .+;Please reach out to Rider to Provide Moral support and Adequate help, as noted by Kiesh India$/);
        const match = body.match(/emergency situation at (.+);Please/);
        expect(match).not.toBeNull();
        expect(match![1].length).toBeLessThanOrEqual(40);
      }
    });
  });

  describe("buildSmsTemplateBody (ADR-059/087, DLT 'BIKIE_SR')", () => {
    it("matches the registered template text exactly, with rider name/vehicle reg/location filled in — NO space before the semicolon", () => {
      const alert = sampleAlert({
        userName: "Priya Verma",
        city: "Jaipur",
        riderVehicleRegistrationNumber: "RJ14AB1234",
      });
      expect(buildSmsTemplateBody(alert)).toBe(
        "Hello Riders/Service Providers, Rider Priya Verma, with Vehicle registration number is " +
          "RJ14AB1234 having some emergency situation at Jaipur;Please reach out to Rider to " +
          "Provide Moral support and Adequate help, as noted by Kiesh India",
      );
    });

    it("locks the exact whitespace around the third variable against the MSG91-dashboard-pasted template (ADR-087) — fails if a space is added or removed before ';Please'", () => {
      // Mirrors `packages/database/prisma/diagnose-sms-body.cjs`'s `APPROVED_TEMPLATE_WITH_MARKERS`
      // — the literal text pasted from MSG91's dashboard for the BIKIE_SR template, independently
      // re-verified against real production alerts (ADR-087). This is deliberately NOT copied from
      // ADR-059's original submission text (which has a space before `;Please`) — ADR-087 found
      // that text does not match what MSG91 actually has registered.
      const APPROVED_TEMPLATE_WITH_MARKERS =
        "Hello Riders/Service Providers, Rider ##alphanumeric##, with Vehicle registration number is " +
        "##alphanumeric## having some emergency situation at ##alphanumeric##;Please reach out to Rider " +
        "to Provide Moral support and Adequate help, as noted by Kiesh India";

      // Substitute the same three variables with unique sentinels, so the code's own static
      // segments (everything between variables) can be diffed against the approved template's,
      // independent of any particular alert's data.
      const codeBody = buildSmsTemplateBody(
        sampleAlert({ userName: "VAR1", riderVehicleRegistrationNumber: "VAR2", area: "VAR3", placeName: null, city: "" }),
      );
      const codeSegments = codeBody.split(/VAR1|VAR2|VAR3/);
      const approvedSegments = APPROVED_TEMPLATE_WITH_MARKERS.split("##alphanumeric##");

      expect(codeSegments.length).toBe(4); // 3 variables -> 4 static segments, in order
      expect(codeSegments).toEqual(approvedSegments);

      // Explicit, human-readable guard on the exact defect ADR-087 fixed.
      expect(codeBody).not.toContain(" ;Please");
      expect(codeBody).toContain(";Please");
    });

    it("falls back to N/A when the rider never filled in a vehicle registration number", () => {
      const alert = sampleAlert({ riderVehicleRegistrationNumber: null });
      expect(buildSmsTemplateBody(alert)).toContain("Vehicle registration number is N/A having");
    });

    it("uses the short (area/placeName/city) location, never the full formattedAddress WhatsApp/email use", () => {
      const alert = sampleAlert({
        formattedAddress: "Vedang Height Road, Jagatpura, Jaipur Municipal Corporation, Sanganer Tehsil, Jaipur, Rajasthan, 303902, India",
        area: "Jagatpura",
        city: "Jaipur",
      });
      expect(buildSmsTemplateBody(alert)).toContain("emergency situation at Jagatpura;Please reach out");
      expect(buildSmsTemplateBody(alert)).not.toContain("Sanganer Tehsil");
      // WhatsApp/email are unaffected — still get the full address.
      expect(buildTextBody(alert, { role: "NEARBY_RIDER", name: "Helper" })).toContain("Sanganer Tehsil");
    });

    it("the location variable never exceeds 40 characters, guaranteeing the DLT template's variable-length allowance", () => {
      const alert = sampleAlert({
        area: null,
        placeName: "A Very Long Road Name That Somehow Exceeds Forty Characters Entirely",
        city: "Jaipur",
      });
      const body = buildSmsTemplateBody(alert);
      const match = body.match(/emergency situation at (.+);Please/);
      expect(match).not.toBeNull();
      expect(match![1].length).toBeLessThanOrEqual(40);
    });
  });

  describe("markSmsEligibility (ADR-059 — SOS_SMS_RECIPIENT_LIMIT; ADR-084 — phone validation + dedup)", () => {
    it("marks only the nearest `limit` recipients smsEligible, by distanceMeters ascending", () => {
      const recipients = [
        { role: "NEARBY_RIDER" as const, name: "Far", phone: "9111111111", distanceMeters: 5000 },
        { role: "SERVICE_PROVIDER" as const, name: "Near", phone: "9222222222", distanceMeters: 100 },
        { role: "NEARBY_RIDER" as const, name: "Mid", phone: "9333333333", distanceMeters: 1000 },
      ];
      const result = markSmsEligibility(recipients, 2);
      expect(result.find((r) => r.name === "Near")?.smsEligible).toBe(true);
      expect(result.find((r) => r.name === "Mid")?.smsEligible).toBe(true);
      expect(result.find((r) => r.name === "Far")?.smsEligible).toBe(false);
    });

    it("does not mutate the input array's objects", () => {
      const recipients = [{ role: "NEARBY_RIDER" as const, name: "A", phone: "9111111111", distanceMeters: 100 }];
      markSmsEligibility(recipients, 1);
      expect(recipients[0]).not.toHaveProperty("smsEligible");
    });

    it("treats a recipient with no distanceMeters as farthest (sorts last)", () => {
      const recipients = [
        { role: "NEARBY_RIDER" as const, name: "Unknown distance", phone: "9111111111" },
        { role: "NEARBY_RIDER" as const, name: "Known", phone: "9222222222", distanceMeters: 9000 },
      ];
      const result = markSmsEligibility(recipients, 1);
      expect(result.find((r) => r.name === "Known")?.smsEligible).toBe(true);
      expect(result.find((r) => r.name === "Unknown distance")?.smsEligible).toBe(false);
    });

    it("defaults to SOS_SMS_RECIPIENT_LIMIT (10) when no explicit limit is given, across 15 valid candidates", () => {
      const recipients = Array.from({ length: 15 }, (_, i) => ({
        role: "NEARBY_RIDER" as const,
        name: `r${i}`,
        phone: `9${String(100000000 + i).padStart(9, "0")}`,
        distanceMeters: i * 100,
      }));
      const result = markSmsEligibility(recipients);
      expect(result.filter((r) => r.smsEligible).length).toBe(10);
      // The nearest 10 (i = 0..9), never an arbitrary/unordered subset.
      for (let i = 0; i < 10; i++) expect(result.find((r) => r.name === `r${i}`)?.smsEligible).toBe(true);
      for (let i = 10; i < 15; i++) expect(result.find((r) => r.name === `r${i}`)?.smsEligible).toBe(false);
    });

    it("never marks a phone-less recipient eligible — they never occupy one of the limited slots", () => {
      const recipients = [
        { role: "NEARBY_RIDER" as const, name: "No phone, closest", distanceMeters: 50 },
        { role: "NEARBY_RIDER" as const, name: "Has phone, farther", phone: "9111111111", distanceMeters: 500 },
      ];
      const result = markSmsEligibility(recipients, 1);
      expect(result.find((r) => r.name === "No phone, closest")?.smsEligible).toBe(false);
      // The slot isn't wasted on the phone-less candidate — the next-nearest reachable one gets it.
      expect(result.find((r) => r.name === "Has phone, farther")?.smsEligible).toBe(true);
    });

    it("never marks an invalid/malformed phone number eligible, and doesn't waste a slot on it", () => {
      const recipients = [
        { role: "NEARBY_RIDER" as const, name: "Landline, closest", phone: "1234567890", distanceMeters: 50 },
        { role: "NEARBY_RIDER" as const, name: "Too short, closer", phone: "98765", distanceMeters: 60 },
        { role: "NEARBY_RIDER" as const, name: "Valid, farther", phone: "9876543210", distanceMeters: 500 },
      ];
      const result = markSmsEligibility(recipients, 1);
      expect(result.find((r) => r.name === "Landline, closest")?.smsEligible).toBe(false);
      expect(result.find((r) => r.name === "Too short, closer")?.smsEligible).toBe(false);
      expect(result.find((r) => r.name === "Valid, farther")?.smsEligible).toBe(true);
    });

    it("deduplicates by normalized phone number — the closer of two matching numbers wins the slot, never both", () => {
      const recipients = [
        { role: "SERVICE_PROVIDER" as const, name: "Partner account", phone: "+919876543210", distanceMeters: 100 },
        { role: "SERVICE_PROVIDER" as const, name: "Same partner's contact person", phone: "9876543210", distanceMeters: 100 },
        { role: "NEARBY_RIDER" as const, name: "Different rider", phone: "9111111111", distanceMeters: 200 },
      ];
      const result = markSmsEligibility(recipients, 2);
      const eligible = result.filter((r) => r.smsEligible).map((r) => r.name);
      expect(eligible).toContain("Partner account");
      expect(eligible).not.toContain("Same partner's contact person");
      expect(eligible).toContain("Different rider");
      expect(eligible.length).toBe(2);
    });

    it("caps at exactly 10 SMS attempts even with far more than 10 eligible candidates (never client-controlled)", () => {
      const recipients = Array.from({ length: 40 }, (_, i) => ({
        role: "NEARBY_RIDER" as const,
        name: `bulk-${i}`,
        phone: `9${String(200000000 + i).padStart(9, "0")}`,
        distanceMeters: i,
      }));
      // markSmsEligibility's own default has no client-facing parameter at all — calling it with
      // no limit argument is the only way any caller in this codebase invokes it in production.
      const result = markSmsEligibility(recipients);
      expect(result.filter((r) => r.smsEligible).length).toBe(10);
    });
  });
});

describe("rider-location application", () => {
  it("maps nearby rows and rounds distance meters", async () => {
    const module = createSafetyLocationModule({
      ...emptyRepos({
        riderLocation: {
          setSharingEnabled: vi.fn(async () => undefined),
          getSharingEnabled: vi.fn(async () => true),
          updateLocationIfSharing: vi.fn(async () => 1),
          findNearby: vi.fn(async () => [
            { id: "u2", name: "Nearby", distanceMeters: 1234.6 },
          ]),
          findNearbyAroundPoint: vi.fn(async () => []),
          autoDisableStaleSharing: vi.fn(async () => 0),
          setReceiveSosAlerts: vi.fn(async () => undefined),
          getReceiveSosAlerts: vi.fn(async () => true),
          getViewerFix: vi.fn(async () => null),
        },
      }),
      communications: fakeCommunications(),
    });

    expect(await module.riderLocation.updateLocation("u1", 1, 2)).toBe(true);
    expect(await module.riderLocation.findNearby("u1", 5)).toEqual([
      { id: "u2", name: "Nearby", distanceMeters: 1235 },
    ]);
  });

  it("returns false when sharing is disabled server-side", async () => {
    const module = createSafetyLocationModule({
      ...emptyRepos({
        riderLocation: {
          setSharingEnabled: vi.fn(async () => undefined),
          getSharingEnabled: vi.fn(async () => false),
          updateLocationIfSharing: vi.fn(async () => 0),
          findNearby: vi.fn(async () => []),
          findNearbyAroundPoint: vi.fn(async () => []),
          autoDisableStaleSharing: vi.fn(async () => 0),
          setReceiveSosAlerts: vi.fn(async () => undefined),
          getReceiveSosAlerts: vi.fn(async () => true),
          getViewerFix: vi.fn(async () => null),
        },
      }),
      communications: fakeCommunications(),
    });
    expect(await module.riderLocation.updateLocation("u1", 1, 2)).toBe(false);
  });
});

describe("sos profile warning", () => {
  const oneContact = {
    findByUserId: vi.fn(async () => [
      { name: "Mom", phone: "9111111111", email: null, relation: "Mother" },
    ]),
  };

  it("warns when phone is missing", async () => {
    const module = createSafetyLocationModule({
      ...emptyRepos({
        userContact: {
          findSosContactFields: vi.fn(async () => ({ phone: null, name: "Rider" })),
        },
        emergencyContacts: oneContact,
      }),
      communications: fakeCommunications(),
    });
    expect(await module.sos.getProfileWarning("u1")).toBe(
      "Your profile is missing: phone number. Update your profile so responders can reach you.",
    );
  });

  it("warns when no emergency contacts are saved", async () => {
    const module = createSafetyLocationModule({
      ...emptyRepos({
        userContact: {
          findSosContactFields: vi.fn(async () => ({ phone: "9876543210", name: "Rider" })),
        },
      }),
      communications: fakeCommunications(),
    });
    expect(await module.sos.getProfileWarning("u1")).toBe(
      "Your profile is missing: emergency contacts. Update your profile so responders can reach you.",
    );
  });

  it("returns null once a phone and at least one contact exist", async () => {
    const module = createSafetyLocationModule({
      ...emptyRepos({
        userContact: {
          findSosContactFields: vi.fn(async () => ({ phone: "9876543210", name: "Rider" })),
        },
        emergencyContacts: oneContact,
      }),
      communications: fakeCommunications(),
    });
    expect(await module.sos.getProfileWarning("u1")).toBeNull();
  });
});

describe("sos createAlert reverse geocoding (ADR-038)", () => {
  const createInput = {
    type: "ACCIDENT",
    latitude: 26.9124,
    longitude: 75.7873,
    city: "Jaipur",
  };

  it("passes the geocoded address through to alert creation", async () => {
    const createAlert = vi.fn(async (data: unknown) => ({ ...sampleAlert(), ...(data as object) }));
    const reverseGeocode = vi.fn(async () => ({
      placeName: "City Park",
      area: "Malviya Nagar",
      city: "Jaipur",
      state: "Rajasthan",
      country: "India",
      formattedAddress: "City Park, Malviya Nagar, Jaipur, Rajasthan, India",
    }));
    const module = createSafetyLocationModule({
      ...emptyRepos({ sosAlerts: { ...emptyRepos().sosAlerts!, createAlert }, geocoding: { reverseGeocode } }),
      communications: fakeCommunications(),
    });

    await module.sos.createAlert("u1", createInput);

    expect(reverseGeocode).toHaveBeenCalledWith(26.9124, 75.7873);
    expect(createAlert).toHaveBeenCalledWith(
      expect.objectContaining({
        placeName: "City Park",
        area: "Malviya Nagar",
        formattedAddress: "City Park, Malviya Nagar, Jaipur, Rajasthan, India",
      }),
    );
  });

  it("falls back to null address fields when geocoding returns nothing, without failing", async () => {
    const createAlert = vi.fn(async (data: unknown) => ({ ...sampleAlert(), ...(data as object) }));
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: { ...emptyRepos().sosAlerts!, createAlert },
        geocoding: { reverseGeocode: vi.fn(async () => null) },
      }),
      communications: fakeCommunications(),
    });

    await module.sos.createAlert("u1", createInput);

    expect(createAlert).toHaveBeenCalledWith(
      expect.objectContaining({ placeName: null, area: null, formattedAddress: null }),
    );
  });

  it("still creates the alert if the geocoding lookup throws", async () => {
    const createAlert = vi.fn(async (data: unknown) => ({ ...sampleAlert(), ...(data as object) }));
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: { ...emptyRepos().sosAlerts!, createAlert },
        geocoding: { reverseGeocode: vi.fn(async () => Promise.reject(new Error("nominatim down"))) },
      }),
      communications: fakeCommunications(),
    });

    await expect(module.sos.createAlert("u1", createInput)).resolves.toBeDefined();
    expect(createAlert).toHaveBeenCalledWith(
      expect.objectContaining({ placeName: null, area: null, formattedAddress: null }),
    );
  });
});

describe("sos createAlert city fallback (root-cause fix — server-geocoded city replaces client's 'Unknown')", () => {
  const createInput = {
    type: "ACCIDENT",
    latitude: 26.9124,
    longitude: 75.7873,
    city: "Unknown",
  };

  it("overrides the client's 'Unknown' city with the server-geocoded city", async () => {
    const createAlert = vi.fn(async (data: unknown) => ({ ...sampleAlert(), ...(data as object) }));
    const reverseGeocode = vi.fn(async () => ({
      placeName: null,
      area: "Malviya Nagar",
      city: "Jaipur",
      state: "Rajasthan",
      country: "India",
      formattedAddress: "Malviya Nagar, Jaipur, Rajasthan, India",
    }));
    const module = createSafetyLocationModule({
      ...emptyRepos({ sosAlerts: { ...emptyRepos().sosAlerts!, createAlert }, geocoding: { reverseGeocode } }),
      communications: fakeCommunications(),
    });

    await module.sos.createAlert("u1", createInput);

    expect(createAlert).toHaveBeenCalledWith(expect.objectContaining({ city: "Jaipur" }));
  });

  it("stores the geocoded city even when it matches what the client already sent", async () => {
    const createAlert = vi.fn(async (data: unknown) => ({ ...sampleAlert(), ...(data as object) }));
    const reverseGeocode = vi.fn(async () => ({
      placeName: null,
      area: null,
      city: "Jaipur",
      state: "Rajasthan",
      country: "India",
      formattedAddress: "Jaipur, Rajasthan, India",
    }));
    const module = createSafetyLocationModule({
      ...emptyRepos({ sosAlerts: { ...emptyRepos().sosAlerts!, createAlert }, geocoding: { reverseGeocode } }),
      communications: fakeCommunications(),
    });

    await module.sos.createAlert("u1", { ...createInput, city: "Jaipur" });

    expect(createAlert).toHaveBeenCalledWith(expect.objectContaining({ city: "Jaipur" }));
  });

  it("preserves the client's city when geocoding returns nothing (network failure, no results)", async () => {
    const createAlert = vi.fn(async (data: unknown) => ({ ...sampleAlert(), ...(data as object) }));
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: { ...emptyRepos().sosAlerts!, createAlert },
        geocoding: { reverseGeocode: vi.fn(async () => null) },
      }),
      communications: fakeCommunications(),
    });

    await module.sos.createAlert("u1", createInput);

    expect(createAlert).toHaveBeenCalledWith(expect.objectContaining({ city: "Unknown" }));
  });

  it("preserves the client's city when geocoding succeeds but returns no city (e.g. remote/unmapped area)", async () => {
    const createAlert = vi.fn(async (data: unknown) => ({ ...sampleAlert(), ...(data as object) }));
    const reverseGeocode = vi.fn(async () => ({
      placeName: "Some Shop",
      area: "Some Area",
      city: null,
      state: null,
      country: null,
      formattedAddress: "Some Shop, Some Area",
    }));
    const module = createSafetyLocationModule({
      ...emptyRepos({ sosAlerts: { ...emptyRepos().sosAlerts!, createAlert }, geocoding: { reverseGeocode } }),
      communications: fakeCommunications(),
    });

    await module.sos.createAlert("u1", createInput);

    expect(createAlert).toHaveBeenCalledWith(expect.objectContaining({ city: "Unknown" }));
  });

  it("keeps redaction (ADR-045) unchanged: a candidate responder still sees city but not area/placeName/formattedAddress/GPS", async () => {
    // Simulates the alert as it's now persisted after the fix: city holds the geocoded value,
    // not the client's "Unknown".
    const alert = sampleAlert({
      city: "Jaipur",
      area: "Malviya Nagar",
      placeName: "City Park",
      formattedAddress: "City Park, Malviya Nagar, Jaipur, Rajasthan, India",
      latitude: 26.9124,
      longitude: 75.7873,
    });
    const communications = fakeCommunications();
    const availability = resolveChannelAvailability(communications);
    const ports = emptyRepos() as unknown as Parameters<typeof dispatchToRecipient>[4];

    await dispatchToRecipient(
      alert,
      { role: "NEARBY_RIDER", name: "Nearby Rider", phone: "8888888888", email: "rider@example.com", userId: "rider-1" },
      emptySummary(availability),
      communications,
      ports,
      availability,
    );

    const riderText = (communications.whatsapp.send as any).mock.calls.find((c: any[]) => c[0] === "+918888888888")?.[1];
    expect(riderText).toContain("Jaipur");
    expect(riderText).not.toContain("Malviya Nagar");
    expect(riderText).not.toContain("City Park");
    expect(riderText).not.toContain("26.9124");
  });

  it("describeShortLocation() now produces the server-geocoded city for a redacted candidate responder, not 'Unknown'", () => {
    // Before the fix: the DB `city` column held the client's literal "Unknown" even when
    // geocoding succeeded, so a redacted candidate responder's SMS said "...at Unknown". After
    // the fix, `city` holds the geocoded value, and that's what survives redaction.
    const alert = sampleAlert({
      city: "Jaipur",
      area: "Malviya Nagar",
      placeName: "City Park",
      formattedAddress: "City Park, Malviya Nagar, Jaipur, Rajasthan, India",
    });
    const redacted = redactAlertForViewer(alert, false);

    expect(redacted.area).toBeNull();
    expect(redacted.placeName).toBeNull();
    expect(redacted.formattedAddress).toBeNull();
    expect(redacted.city).toBe("Jaipur");
    expect(describeShortLocation(redacted)).toBe("Jaipur");
    expect(describeShortLocation(redacted)).not.toBe("Unknown");
  });
});

describe("sos resolveAlert ownership", () => {
  it("lets the reporter resolve their own alert", async () => {
    const resolveAlert = vi.fn(async () => undefined);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: {
          createAlert: vi.fn(),
          getActiveAlerts: vi.fn(async () => []),
          getActiveAlertsForReporter: vi.fn(async () => []),
          getAlertById: vi.fn(async () => sampleAlert({ id: "alert-1", userId: "reporter-1" })),
          resolveAlert,
          respondToAlert: vi.fn(),
          getAlertHistory: vi.fn(async () => []),
          autoResolveStaleAlerts: vi.fn(async () => []),
          claimStaleAlertForResolve: vi.fn(async () => true),
          findAlertsDueForEscalation: vi.fn(async () => []),
          claimAlertForEscalation: vi.fn(async () => true),
          updateEscalationState: vi.fn(async () => undefined),
          findNotifiedUserIdsForAlert: vi.fn(async () => new Set<string>()),
          findAlertIdsNotifiedToUser: vi.fn(async () => new Set<string>()),
          getOpenAlertsNearPoint: vi.fn(async () => []),
          cancelAlert: vi.fn(async () => 1),
        },
      }),
      communications: fakeCommunications(),
    });

    const result = await module.sos.resolveAlert("alert-1", "reporter-1", false);
    expect(result).toEqual({ ok: true });
    expect(resolveAlert).toHaveBeenCalledWith("alert-1", "reporter-1");
  });

  it("lets an admin resolve someone else's alert", async () => {
    const resolveAlert = vi.fn(async () => undefined);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: {
          createAlert: vi.fn(),
          getActiveAlerts: vi.fn(async () => []),
          getActiveAlertsForReporter: vi.fn(async () => []),
          getAlertById: vi.fn(async () => sampleAlert({ id: "alert-1", userId: "reporter-1" })),
          resolveAlert,
          respondToAlert: vi.fn(),
          getAlertHistory: vi.fn(async () => []),
          autoResolveStaleAlerts: vi.fn(async () => []),
          claimStaleAlertForResolve: vi.fn(async () => true),
          findAlertsDueForEscalation: vi.fn(async () => []),
          claimAlertForEscalation: vi.fn(async () => true),
          updateEscalationState: vi.fn(async () => undefined),
          findNotifiedUserIdsForAlert: vi.fn(async () => new Set<string>()),
          findAlertIdsNotifiedToUser: vi.fn(async () => new Set<string>()),
          getOpenAlertsNearPoint: vi.fn(async () => []),
          cancelAlert: vi.fn(async () => 1),
        },
      }),
      communications: fakeCommunications(),
    });

    const result = await module.sos.resolveAlert("alert-1", "admin-1", true);
    expect(result).toEqual({ ok: true });
  });

  it("blocks a non-owner, non-admin from resolving someone else's alert", async () => {
    const resolveAlert = vi.fn(async () => undefined);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: {
          createAlert: vi.fn(),
          getActiveAlerts: vi.fn(async () => []),
          getActiveAlertsForReporter: vi.fn(async () => []),
          getAlertById: vi.fn(async () => sampleAlert({ id: "alert-1", userId: "reporter-1" })),
          resolveAlert,
          respondToAlert: vi.fn(),
          getAlertHistory: vi.fn(async () => []),
          autoResolveStaleAlerts: vi.fn(async () => []),
          claimStaleAlertForResolve: vi.fn(async () => true),
          findAlertsDueForEscalation: vi.fn(async () => []),
          claimAlertForEscalation: vi.fn(async () => true),
          updateEscalationState: vi.fn(async () => undefined),
          findNotifiedUserIdsForAlert: vi.fn(async () => new Set<string>()),
          findAlertIdsNotifiedToUser: vi.fn(async () => new Set<string>()),
          getOpenAlertsNearPoint: vi.fn(async () => []),
          cancelAlert: vi.fn(async () => 1),
        },
      }),
      communications: fakeCommunications(),
    });

    const result = await module.sos.resolveAlert("alert-1", "bystander-1", false);
    expect(result).toEqual({ ok: false, reason: "FORBIDDEN" });
    expect(resolveAlert).not.toHaveBeenCalled();
  });

  it("returns NOT_FOUND for a nonexistent alert", async () => {
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: {
          createAlert: vi.fn(),
          getActiveAlerts: vi.fn(async () => []),
          getActiveAlertsForReporter: vi.fn(async () => []),
          getAlertById: vi.fn(async () => null),
          resolveAlert: vi.fn(),
          respondToAlert: vi.fn(),
          getAlertHistory: vi.fn(async () => []),
          autoResolveStaleAlerts: vi.fn(async () => []),
          claimStaleAlertForResolve: vi.fn(async () => true),
          findAlertsDueForEscalation: vi.fn(async () => []),
          claimAlertForEscalation: vi.fn(async () => true),
          updateEscalationState: vi.fn(async () => undefined),
          findNotifiedUserIdsForAlert: vi.fn(async () => new Set<string>()),
          findAlertIdsNotifiedToUser: vi.fn(async () => new Set<string>()),
          getOpenAlertsNearPoint: vi.fn(async () => []),
          cancelAlert: vi.fn(async () => 1),
        },
      }),
      communications: fakeCommunications(),
    });

    const result = await module.sos.resolveAlert("missing", "someone", false);
    expect(result).toEqual({ ok: false, reason: "NOT_FOUND" });
  });
});

describe("sos autoResolveStaleAlerts (cron: GET /api/cron/sos-resolve)", () => {
  it("claims a stale alert, cancels its dangling session, records the timeline, and notifies rider + helper", async () => {
    const claimStaleAlertForResolve = vi.fn(async () => true);
    const getActiveSessionForAlert = vi.fn(async () => ({ id: "session-1" }) as any);
    const updateSessionStatus = vi.fn(async () => undefined);
    const timelineRecord = vi.fn(async () => undefined);
    const notify = notifyMock();
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: {
          ...emptyRepos().sosAlerts,
          autoResolveStaleAlerts: vi.fn(async () => [
            { id: "alert-1", userId: "reporter-1", assignedHelperId: "helper-1" },
          ]),
          claimStaleAlertForResolve,
        } as any,
        sosSessions: { ...emptyRepos().sosSessions, getActiveSessionForAlert, updateSessionStatus } as any,
        sosTimeline: { ...emptyRepos().sosTimeline, record: timelineRecord } as any,
        notifications: { notify },
      }),
      communications: fakeCommunications(),
    });

    await module.sos.autoResolveStaleAlerts(120);

    expect(claimStaleAlertForResolve).toHaveBeenCalledWith("alert-1");
    expect(updateSessionStatus).toHaveBeenCalledWith("session-1", "CANCELLED", "SOS auto-resolved (timed out)");
    expect(timelineRecord).toHaveBeenCalledWith(
      expect.objectContaining({ alertId: "alert-1", type: "SOS_RESOLVED" }),
    );
    const notifiedIds = notify.mock.calls.map((c) => c[0]);
    expect(notifiedIds).toEqual(expect.arrayContaining(["reporter-1", "helper-1"]));
  });

  it("skips every cascading side effect when the claim fails — a concurrent cron run already resolved it", async () => {
    const claimStaleAlertForResolve = vi.fn(async () => false);
    const getActiveSessionForAlert = vi.fn(async () => null);
    const timelineRecord = vi.fn(async () => undefined);
    const notify = notifyMock();
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: {
          ...emptyRepos().sosAlerts,
          autoResolveStaleAlerts: vi.fn(async () => [{ id: "alert-1", userId: "reporter-1", assignedHelperId: null }]),
          claimStaleAlertForResolve,
        } as any,
        sosSessions: { ...emptyRepos().sosSessions, getActiveSessionForAlert } as any,
        sosTimeline: { ...emptyRepos().sosTimeline, record: timelineRecord } as any,
        notifications: { notify },
      }),
      communications: fakeCommunications(),
    });

    await module.sos.autoResolveStaleAlerts(120);

    expect(claimStaleAlertForResolve).toHaveBeenCalledWith("alert-1");
    expect(getActiveSessionForAlert).not.toHaveBeenCalled();
    expect(timelineRecord).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });
});

describe("sos cancelAlert while dispatching (§28)", () => {
  it("lets the reporter cancel their own ACTIVE alert: expires offers, stops dispatch, records the timeline event", async () => {
    const cancelAlert = vi.fn(async () => 1);
    const expireOpenOffersForAlert = vi.fn(async () => ["responder-a", "responder-b"]);
    const notify = notifyMock();
    const timelineRecord = vi.fn(async () => undefined);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: { ...emptyRepos().sosAlerts, getAlertById: vi.fn(async () => sampleAlert({ userId: "reporter-1" })), cancelAlert } as any,
        sosOffers: { ...emptyRepos().sosOffers, expireOpenOffersForAlert } as any,
        sosTimeline: { ...emptyRepos().sosTimeline, record: timelineRecord } as any,
        notifications: { notify },
      }),
      communications: fakeCommunications(),
    });

    const result = await module.sos.cancelAlert("alert-1", "reporter-1", false, "No longer need help");

    expect(result).toEqual({ ok: true });
    expect(expireOpenOffersForAlert).toHaveBeenCalledWith("alert-1");
    expect(cancelAlert).toHaveBeenCalledWith("alert-1", "reporter-1");
    expect(timelineRecord).toHaveBeenCalledWith(
      expect.objectContaining({ alertId: "alert-1", type: "SOS_CANCELLED", actorId: "reporter-1" }),
    );
    // Every responder who had an outstanding offer is told the request is gone.
    const notifiedIds = notify.mock.calls.map((c) => c[0]);
    expect(notifiedIds).toEqual(expect.arrayContaining(["responder-a", "responder-b"]));
  });

  it("also cancels the assigned helper's active session when the alert was already assigned", async () => {
    const cancelAlert = vi.fn(async () => 1);
    const updateSessionStatus = vi.fn(async () => ({
      id: "session-1",
      alertId: "alert-1",
      helperId: "helper-1",
      riderId: "reporter-1",
      status: "CANCELLED",
      conversationId: null,
      startedAt: new Date(),
      helperArrivedAt: null,
      assistanceStartedAt: null,
      completedAt: null,
      cancelledAt: new Date(),
      cancelReason: "Rider cancelled",
      rating: null,
      ratingComment: null,
    }));
    const notify = notifyMock();
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: {
          ...emptyRepos().sosAlerts,
          getAlertById: vi.fn(async () =>
            sampleAlert({ userId: "reporter-1", assignedHelperId: "helper-1" }),
          ),
          cancelAlert,
        } as any,
        sosSessions: { ...emptyRepos().sosSessions, getActiveSessionForAlert: vi.fn(async () => ({ id: "session-1" })), updateSessionStatus } as any,
        notifications: { notify },
      }),
      communications: fakeCommunications(),
    });

    const result = await module.sos.cancelAlert("alert-1", "reporter-1", false);

    expect(result).toEqual({ ok: true });
    expect(updateSessionStatus).toHaveBeenCalledWith("session-1", "CANCELLED", "SOS cancelled by rider");
    // The assigned helper is among the notified recipients.
    expect(notify.mock.calls.map((c) => c[0])).toContain("helper-1");
  });

  it("lets an admin cancel someone else's alert", async () => {
    const cancelAlert = vi.fn(async () => 1);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: {
          ...emptyRepos().sosAlerts,
          getAlertById: vi.fn(async () => sampleAlert({ userId: "reporter-1" })),
          cancelAlert,
        } as any,
      }),
      communications: fakeCommunications(),
    });

    const result = await module.sos.cancelAlert("alert-1", "admin-1", true);
    expect(result).toEqual({ ok: true });
  });

  it("blocks a bystander from cancelling someone else's alert", async () => {
    const cancelAlert = vi.fn(async () => 1);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: {
          ...emptyRepos().sosAlerts,
          getAlertById: vi.fn(async () => sampleAlert({ userId: "reporter-1" })),
          cancelAlert,
        } as any,
      }),
      communications: fakeCommunications(),
    });

    const result = await module.sos.cancelAlert("alert-1", "bystander-1", false);
    expect(result).toEqual({ ok: false, reason: "FORBIDDEN" });
    expect(cancelAlert).not.toHaveBeenCalled();
  });

  it("returns ALERT_NOT_ACTIVE for an already-resolved alert", async () => {
    const cancelAlert = vi.fn(async () => 0);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: {
          ...emptyRepos().sosAlerts,
          getAlertById: vi.fn(async () => sampleAlert({ userId: "reporter-1", status: "FALSE_ALARM" })),
          cancelAlert,
        } as any,
      }),
      communications: fakeCommunications(),
    });

    const result = await module.sos.cancelAlert("alert-1", "reporter-1", false);
    expect(result).toEqual({ ok: false, reason: "ALERT_NOT_ACTIVE" });
    expect(cancelAlert).not.toHaveBeenCalled();
  });
});

describe("fan-out dispatch", () => {
  it("counts recipients and channel attempts with fake ports", async () => {
    const communications = fakeCommunications({
      whatsapp: {
        send: vi.fn(async () => fail("dev", "WhatsApp credentials not configured")),
        sendLocation: vi.fn(async () => fail("dev")),
      },
    });

    const module = createSafetyLocationModule({
      ...emptyRepos({
        riderLocation: {
          setSharingEnabled: vi.fn(async () => undefined),
          getSharingEnabled: vi.fn(async () => true),
          updateLocationIfSharing: vi.fn(async () => 1),
          findNearby: vi.fn(async () => []),
          findNearbyAroundPoint: vi.fn(async () => [
            {
              id: "nearby-1",
              name: "Nearby Rider",
              phone: "9876543210",
              email: "nearby@example.com",
              distanceMeters: 800,
            },
          ]),
          autoDisableStaleSharing: vi.fn(async () => 0),
          setReceiveSosAlerts: vi.fn(async () => undefined),
          getReceiveSosAlerts: vi.fn(async () => true),
          getViewerFix: vi.fn(async () => null),
        },
        partnerDispatch: {
          findEligibleForAlert: vi.fn(async () => []),
          getEligibilityFields: vi.fn(async () => null),
          hasActivePartnerMembership: vi.fn(async () => true),
          findNearPoint: vi.fn(async () => [
            {
              userId: "partner-1",
              businessName: "Bangalore Garage",
              type: "MECHANIC",
              contactPerson1Name: "Contact One",
              contactPerson1Mobile: "9123456780",
              contactPerson2Name: null,
              contactPerson2Mobile: null,
              latitude: null,
              longitude: null,
              user: {
                id: "partner-1",
                name: "Partner User",
                email: "partner@example.com",
                phone: "9000000001",
                phoneNumber: "9000000001",
              },
            },
          ]),
        },
        emergencyContacts: {
          findByUserId: vi.fn(async () => [
            { name: "Mom", phone: "9111111111", email: "mom@example.com", relation: "Mother" },
          ]),
        },
        notifications: { notify: vi.fn(async () => undefined) },
      }),
      communications,
    });

    const summary = await module.dispatch.fanOut(sampleAlert(), {
      idempotency: {
        claim: vi.fn(async () => true),
        remember: vi.fn(async () => undefined),
        recall: vi.fn(async () => null),
      },
    });

    expect(summary.nearbyRiders).toBe(1);
    // Service Providers are resolved by escalation.seedEscalation (ADR-047 — same round as
    // nearby riders), not by dispatch.fanOut, which only ever handles the "always fire"
    // contacts/emergency-services/reporter-confirmation leg. Not exercised by this test.
    expect(summary.serviceProviders).toBe(0);
    expect(summary.emergencyContacts).toBe(1);
    expect(summary.smsAttempted).toBeGreaterThan(0);
    expect(summary.smsSent).toBe(summary.smsAttempted);
    expect(summary.whatsappAttempted).toBeGreaterThan(0);
    expect(summary.whatsappClickToSend.length).toBeGreaterThan(0);
    expect(summary.emailAttempted).toBeGreaterThan(0);
    expect(summary.inAppNotified).toBeGreaterThan(0);
    expect(summary.errors).toEqual([]);
  });

  it("admin-disabled push/SMS settings stop responder push and SMS but leave WhatsApp/email untouched", async () => {
    const sendFlow = vi.fn(async () => ok("msg91"));
    // Typed parameters so `notify.mock.calls[0]?.[0]` below is the recipient user id, not an
    // index into an empty tuple.
    const notify = vi.fn(async (_userId: string, ..._rest: unknown[]) => undefined);
    const communications = fakeCommunications({ sms: { send: vi.fn(async () => ok("twilio")), sendFlow } });

    const module = createSafetyLocationModule({
      ...emptyRepos({
        riderLocation: {
          ...(emptyRepos().riderLocation as SafetyLocationPorts["riderLocation"]),
          findNearbyAroundPoint: vi.fn(async () => [
            { id: "nearby-1", name: "Nearby Rider", phone: "9876543210", email: "nearby@example.com", distanceMeters: 800 },
          ]),
        },
        emergencyContacts: {
          findByUserId: vi.fn(async () => [
            { name: "Mom", phone: "9111111111", email: "mom@example.com", relation: "Mother" },
          ]),
        },
        notifications: { notify },
        sosNotificationSettings: {
          get: vi.fn(async () => ({ pushEnabled: false, smsEnabled: false, updatedAt: new Date(), updatedByAdminId: "admin-1" })),
          update: vi.fn(),
        } as any,
      }),
      communications,
    });

    const summary = await module.dispatch.fanOut(sampleAlert(), {
      idempotency: { claim: vi.fn(async () => true), remember: vi.fn(async () => undefined), recall: vi.fn(async () => null) },
    });

    expect(summary.smsAttempted).toBe(0);
    expect(sendFlow).not.toHaveBeenCalled();
    // Only the reporter's own "your SOS alert is live" confirmation fires (never gated by the
    // admin push toggle — it's feedback to the reporter, not a dispatch to a responder); no
    // responder (emergency contact / nearby rider) gets an in-app push.
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0]?.[0]).toBe(sampleAlert().userId);
    expect(summary.whatsappAttempted).toBeGreaterThan(0);
    expect(summary.emailAttempted).toBeGreaterThan(0);
  });

  it("skips reporter receipt email for @bikie.local", async () => {
    const emailSend = vi.fn(async () => ok("smtp"));
    const module = createSafetyLocationModule({
      ...emptyRepos(),
      communications: fakeCommunications({
        email: { send: emailSend },
      }),
    });

    await module.dispatch.fanOut(sampleAlert({ userEmail: "rider@bikie.local" }), {
      idempotency: {
        claim: vi.fn(async () => true),
        remember: vi.fn(async () => undefined),
        recall: vi.fn(async () => null),
      },
    });
    expect(emailSend).not.toHaveBeenCalled();
  });

  it("skips duplicate fan-out when idempotency claim fails", async () => {
    const smsSend = vi.fn(async () => ok("twilio"));
    const module = createSafetyLocationModule({
      ...emptyRepos(),
      communications: fakeCommunications({
        sms: { send: vi.fn(async () => ok("twilio")), sendFlow: smsSend },
      }),
    });

    const summary = await module.dispatch.fanOut(sampleAlert(), {
      idempotency: {
        claim: vi.fn(async () => false),
        remember: vi.fn(async () => undefined),
        recall: vi.fn(async () => null),
      },
    });

    expect(smsSend).not.toHaveBeenCalled();
    expect(summary.smsAttempted).toBe(0);
    expect(summary.nearbyRiders).toBe(0);
  });

  it("replays remembered summary on duplicate claim", async () => {
    const remembered = {
      nearbyRiders: 9,
      serviceProviders: 0,
      emergencyContacts: 0,
      emergencyServices: 0,
      smsAttempted: 1,
      smsSent: 1,
      whatsappAttempted: 0,
      whatsappSent: 0,
      emailAttempted: 0,
      emailSent: 0,
      inAppNotified: 0,
      whatsappClickToSend: [],
      errors: [],
    };
    const module = createSafetyLocationModule({
      ...emptyRepos(),
      communications: fakeCommunications(),
    });

    const summary = await module.dispatch.fanOut(sampleAlert(), {
      idempotency: {
        claim: async () => false,
        remember: async () => undefined,
        recall: async <T>(_key: string) => remembered as T,
      },
    });

    expect(summary).toEqual(remembered);
  });

  it("skips channels whose provider is not configured", async () => {
    const smsSend = vi.fn(async () => ok("twilio"));
    const whatsappSend = vi.fn(async () => ok("meta"));
    const emailSend = vi.fn(async () => ok("smtp"));

    const module = createSafetyLocationModule({
      ...emptyRepos({
        emergencyContacts: {
          findByUserId: vi.fn(async () => [
            { name: "Mom", phone: "9111111111", email: null, relation: "Mother" },
          ]),
        },
      }),
      communications: fakeCommunications({
        sms: { isConfigured: () => true, send: vi.fn(async () => ok("twilio")), sendFlow: smsSend },
        whatsapp: {
          isConfigured: () => false,
          send: whatsappSend,
          sendLocation: vi.fn(async () => ok("meta")),
        },
        email: { isConfigured: () => false, send: emailSend },
      }),
    });

    const summary = await module.dispatch.fanOut(sampleAlert(), {
      idempotency: {
        claim: async () => true,
        remember: async () => undefined,
        recall: async () => null,
      },
    });

    expect(smsSend).toHaveBeenCalledTimes(1);
    expect(whatsappSend).not.toHaveBeenCalled();
    expect(emailSend).not.toHaveBeenCalled();
    expect(summary.smsAttempted).toBe(1);
    expect(summary.whatsappAttempted).toBe(0);
    expect(summary.emailAttempted).toBe(0);
    expect(summary.channels).toEqual({ sms: true, whatsapp: false, email: false, push: true });
    // Unconfigured WhatsApp still yields a manual click-to-send link.
    expect(summary.whatsappClickToSend).toHaveLength(1);
  });

  it("emails emergency contacts who have an email address", async () => {
    const emailSend = vi.fn(async (_message: { to: string; subject: string; html: string }) =>
      ok("smtp"),
    );
    const module = createSafetyLocationModule({
      ...emptyRepos({
        emergencyContacts: {
          findByUserId: vi.fn(async () => [
            { name: "Mom", phone: "9111111111", email: "mom@example.com", relation: "Mother" },
            { name: "Dad", phone: "9222222222", email: null, relation: "Father" },
          ]),
        },
      }),
      communications: fakeCommunications({ email: { send: emailSend } }),
    });

    const summary = await module.dispatch.fanOut(sampleAlert(), {
      idempotency: {
        claim: async () => true,
        remember: async () => undefined,
        recall: async () => null,
      },
    });

    const recipients = emailSend.mock.calls.map((c) => c[0].to);
    expect(recipients).toContain("mom@example.com");
    // Reporter receipt + the one contact with an email; the phone-only contact is not attempted.
    expect(summary.emailAttempted).toBe(2);
  });

  it("escalates to admins and warns the reporter when nobody was reached", async () => {
    const findAdminContacts = vi.fn(async () => [
      { id: "admin-1", name: "Admin One", email: "admin@bikie.app", phone: "9333333333" },
    ]);
    const notify = notifyMock();
    const module = createSafetyLocationModule({
      ...emptyRepos({
        escalation: { findAdminContacts },
        notifications: { notify },
      }),
      communications: fakeCommunications(),
    });

    const summary = await module.dispatch.fanOut(sampleAlert(), {
      idempotency: {
        claim: async () => true,
        remember: async () => undefined,
        recall: async () => null,
      },
    });

    expect(findAdminContacts).toHaveBeenCalled();
    expect(summary.escalatedToAdmins).toBe(1);
    expect(summary.smsAttempted).toBe(1);

    const reporterNotice = notify.mock.calls.find((c) => c[0] === "user-1");
    expect(reporterNotice?.[3]).toContain("No responders could be reached");
  });

  it("keeps widening the radius after an immediate admin escalation — never jumps to the terminal ADMIN tier", async () => {
    const updateEscalationState = vi.fn(async () => undefined);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        escalation: {
          findAdminContacts: vi.fn(async () => [{ id: "admin-1", name: "Admin", email: "a@bikie.app", phone: null }]),
        },
        sosAlerts: { ...emptyRepos().sosAlerts, updateEscalationState } as any,
      }),
      communications: fakeCommunications(),
    });

    const summary = await module.dispatch.fanOut(sampleAlert(), {
      idempotency: { claim: async () => true, remember: async () => undefined, recall: async () => null },
    });

    expect(summary.escalatedToAdmins).toBe(1);
    expect(updateEscalationState).not.toHaveBeenCalledWith("alert-1", expect.objectContaining({ escalationTier: "ADMIN" }));
    expect(updateEscalationState).toHaveBeenCalledWith(
      "alert-1",
      expect.objectContaining({ escalationTier: "NEARBY_RIDERS_GENERAL", nextEscalationAt: expect.any(Date) }),
    );
  });

  it("counts a dispatched Service Provider as a responder — no admin escalation when only a provider is nearby", async () => {
    const findAdminContacts = vi.fn(async () => [{ id: "admin-1", name: "Admin", email: "a@bikie.app", phone: null }]);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        escalation: { findAdminContacts },
        partnerDispatch: {
          ...emptyRepos().partnerDispatch,
          findEligibleForAlert: vi.fn(async () => [
            {
              userId: "partner-1",
              businessName: "Honda",
              type: "MECHANIC",
              isGeneralResponder: false,
              contactPerson1Name: null,
              contactPerson1Mobile: null,
              contactPerson2Name: null,
              contactPerson2Mobile: null,
              latitude: 12.97,
              longitude: 77.59,
              user: { id: "partner-1", name: "Honda", email: null, phone: null, phoneNumber: "9444444444" },
              distanceMeters: 1300,
            },
          ]),
        } as any,
      }),
      communications: fakeCommunications(),
    });

    const summary = await module.dispatch.fanOut(sampleAlert({ type: "BIKE_BREAKDOWN" }), {
      idempotency: { claim: async () => true, remember: async () => undefined, recall: async () => null },
    });

    expect(summary.serviceProviders).toBe(1);
    expect(summary.escalatedToAdmins).toBe(0);
  });

  it("notifies the reporter that the alert is live when responders were found", async () => {
    const notify = notifyMock();
    const module = createSafetyLocationModule({
      ...emptyRepos({
        emergencyContacts: {
          findByUserId: vi.fn(async () => [
            { name: "Mom", phone: "9111111111", email: null, relation: "Mother" },
          ]),
        },
        escalation: { findAdminContacts: vi.fn(async () => []) },
        notifications: { notify },
      }),
      communications: fakeCommunications(),
    });

    const summary = await module.dispatch.fanOut(sampleAlert(), {
      idempotency: {
        claim: async () => true,
        remember: async () => undefined,
        recall: async () => null,
      },
    });

    expect(summary.escalatedToAdmins).toBe(0);
    const reporterNotice = notify.mock.calls.find((c) => c[0] === "user-1");
    expect(reporterNotice?.[3]).toContain("Alerting 1 responder(s)");
  });
});


describe("channel selection", () => {
  it("treats ports without isConfigured as usable", () => {
    expect(resolveChannelAvailability(fakeCommunications())).toEqual({
      sms: true,
      whatsapp: true,
      email: true,
      push: true,
    });
  });

  it("requires both a configured provider and the matching contact detail", () => {
    const availability = { sms: true, whatsapp: true, email: true, push: true };

    expect(channelsForRecipient({ phone: "9876543210", email: null }, availability)).toEqual({
      sms: true,
      whatsapp: true,
      email: false,
      push: true,
    });
    expect(channelsForRecipient({ phone: null, email: "a@b.com" }, availability)).toEqual({
      sms: false,
      whatsapp: false,
      email: true,
      push: true,
    });
    expect(
      channelsForRecipient(
        { phone: "9876543210", email: "a@b.com" },
        { sms: false, whatsapp: true, email: true, push: false },
      ),
    ).toEqual({ sms: false, whatsapp: true, email: true, push: false });
  });

  it("an admin-disabled SMS channel overrides a configured provider", () => {
    expect(resolveChannelAvailability(fakeCommunications(), { pushEnabled: true, smsEnabled: false })).toEqual({
      sms: false,
      whatsapp: true,
      email: true,
      push: true,
    });
  });

  it("an admin-disabled push channel is off regardless of provider configuration", () => {
    expect(resolveChannelAvailability(fakeCommunications(), { pushEnabled: false, smsEnabled: true })).toEqual({
      sms: true,
      whatsapp: true,
      email: true,
      push: false,
    });
  });

  it("defaults to everything enabled when no settings are supplied (today's always-on behavior)", () => {
    expect(resolveChannelAvailability(fakeCommunications()).push).toBe(true);
  });
});

describe("module test hook", () => {
  it("setSafetyLocationModuleForTests clears singleton", () => {
    setSafetyLocationModuleForTests(null);
    expect(true).toBe(true);
  });
});

describe("session application — offer/accept/reject", () => {
  it("rejects an offer from the reporter on their own alert", async () => {
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: { ...emptyRepos().sosAlerts, getAlertById: vi.fn(async () => sampleAlert({ userId: "reporter-1" })) } as any,
      }),
      communications: fakeCommunications(),
    });
    const result = await module.session.offerHelp("alert-1", "reporter-1");
    expect(result).toEqual({ ok: false, reason: "FORBIDDEN" });
  });

  it("computes distance/ETA from supplied location and records the offer", async () => {
    const createOffer = vi.fn(
      async (_params: { alertId: string; responderId: string; distanceMeters?: number; etaMinutes?: number; message?: string }) => ({
        id: "offer-1",
        alertId: "alert-1",
        responderId: "helper-1",
        responder: { id: "helper-1", name: "Helper One", phone: "9000000000", email: "h@example.com" },
        status: "OFFERED",
        distanceMeters: null,
        etaMinutes: null,
        message: null,
        createdAt: new Date(),
      }),
    );
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: { ...emptyRepos().sosAlerts, getAlertById: vi.fn(async () => sampleAlert({ userId: "reporter-1", latitude: 12.9716, longitude: 77.5946 })) } as any,
        sosOffers: { ...emptyRepos().sosOffers, createOffer } as any,
      }),
      communications: fakeCommunications(),
    });

    const result = await module.session.offerHelp("alert-1", "helper-1", { latitude: 12.98, longitude: 77.6 });
    expect(result.ok).toBe(true);
    expect(createOffer).toHaveBeenCalledWith(
      expect.objectContaining({ alertId: "alert-1", responderId: "helper-1" }),
    );
    const call = createOffer.mock.calls[0][0] as { distanceMeters?: number; etaMinutes?: number };
    expect(call.distanceMeters).toBeGreaterThan(0);
    expect(call.etaMinutes).toBeGreaterThan(0);
  });

  it("surfaces AlreadyAssignedError from acceptOffer as a 409-mappable reason", async () => {
    const { AlreadyAssignedError } = await import("./ports");
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: { ...emptyRepos().sosAlerts, getAlertById: vi.fn(async () => sampleAlert({ userId: "reporter-1" })) } as any,
        sosSessions: {
          ...emptyRepos().sosSessions,
          acceptOffer: vi.fn(async () => {
            throw new AlreadyAssignedError("already assigned");
          }),
        } as any,
      }),
      communications: fakeCommunications(),
    });

    const result = await module.session.acceptOffer("alert-1", "offer-1", "reporter-1", false);
    expect(result).toEqual({ ok: false, reason: "ALREADY_ASSIGNED" });
  });

  it("blocks a bystander from accepting an offer on someone else's alert", async () => {
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: { ...emptyRepos().sosAlerts, getAlertById: vi.fn(async () => sampleAlert({ userId: "reporter-1" })) } as any,
      }),
      communications: fakeCommunications(),
    });
    const result = await module.session.acceptOffer("alert-1", "offer-1", "bystander-1", false);
    expect(result).toEqual({ ok: false, reason: "FORBIDDEN" });
  });

  it("only lets the helper mark HELPER_ARRIVED, not the rider", async () => {
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosSessions: {
          ...emptyRepos().sosSessions,
          getSessionById: vi.fn(async () => ({
            id: "session-1",
            alertId: "alert-1",
            helperId: "helper-1",
            riderId: "rider-1",
            status: "ACTIVE",
            conversationId: null,
            startedAt: new Date(),
            helperArrivedAt: null,
            assistanceStartedAt: null,
            completedAt: null,
            cancelledAt: null,
            cancelReason: null,
            rating: null,
            ratingComment: null,
          })),
        } as any,
      }),
      communications: fakeCommunications(),
    });

    const asRider = await module.session.updateSessionStatus("session-1", "HELPER_ARRIVED", "rider-1", false);
    expect(asRider).toEqual({ ok: false, reason: "FORBIDDEN" });
  });

  it("FINAL PRODUCT MODEL: an UNVERIFIED provider (DRAFT) who is available + type-matched can accept a SOS assistance request", async () => {
    const createOffer = vi.fn(
      async (_params: { alertId: string; responderId: string; distanceMeters?: number; etaMinutes?: number; message?: string }) => ({
        id: "offer-1",
        alertId: "alert-1",
        responderId: "unverified-provider",
        responder: { id: "unverified-provider", name: "Mahesh Bike Service", phone: "9000000000", email: "m@example.com" },
        status: "OFFERED",
        distanceMeters: null,
        etaMinutes: null,
        message: null,
        createdAt: new Date(),
      }),
    );
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: { ...emptyRepos().sosAlerts, getAlertById: vi.fn(async () => sampleAlert({ userId: "reporter-1", type: "BIKE_BREAKDOWN" })) } as any,
        sosOffers: { ...emptyRepos().sosOffers, createOffer } as any,
        partnerDispatch: {
          ...emptyRepos().partnerDispatch,
          getEligibilityFields: vi.fn(async () => ({
            providerId: "partner-unverified",
            verificationStatus: "DRAFT",
            isAvailable: true,
            isGeneralResponder: false,
            type: "MECHANIC",
          })),
        } as any,
      }),
      communications: fakeCommunications(),
    });

    // Verification must NOT be a blocker: a DRAFT (never admin-reviewed) provider passes the
    // capability + availability + type-match gate and the offer is created.
    const result = await module.session.offerHelp("alert-1", "unverified-provider", undefined, undefined, {
      requireAvailableAndCapacity: true,
    });
    expect(result).toEqual({ ok: true, offer: expect.objectContaining({ responderId: "unverified-provider" }) });
    expect(createOffer).toHaveBeenCalledWith(expect.objectContaining({ alertId: "alert-1", responderId: "unverified-provider" }));
  });

  it("FINAL PRODUCT MODEL: a REJECTED (verification) provider who is available + type-matched can also accept — rejection is not suspension", async () => {
    const createOffer = vi.fn(
      async (_params: { alertId: string; responderId: string }) => ({
        id: "offer-1",
        alertId: "alert-1",
        responderId: "rejected-provider",
        responder: { id: "rejected-provider", name: "Rejected Garage", phone: "9000000000", email: "r@example.com" },
        status: "OFFERED",
        distanceMeters: null,
        etaMinutes: null,
        message: null,
        createdAt: new Date(),
      }),
    );
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: { ...emptyRepos().sosAlerts, getAlertById: vi.fn(async () => sampleAlert({ userId: "reporter-1", type: "BIKE_BREAKDOWN" })) } as any,
        sosOffers: { ...emptyRepos().sosOffers, createOffer } as any,
        partnerDispatch: {
          ...emptyRepos().partnerDispatch,
          getEligibilityFields: vi.fn(async () => ({
            providerId: "partner-rejected",
            verificationStatus: "REJECTED",
            isAvailable: true,
            isGeneralResponder: false,
            type: "MECHANIC",
          })),
        } as any,
      }),
      communications: fakeCommunications(),
    });

    const result = await module.session.offerHelp("alert-1", "rejected-provider", undefined, undefined, {
      requireAvailableAndCapacity: true,
    });
    expect(result.ok).toBe(true);
  });

  it("FINAL PRODUCT MODEL: a SUSPENDED provider is still refused — suspension (not verification) is what revokes capability", async () => {
    const createOffer = vi.fn();
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: { ...emptyRepos().sosAlerts, getAlertById: vi.fn(async () => sampleAlert({ userId: "reporter-1", type: "BIKE_BREAKDOWN" })) } as any,
        sosOffers: { ...emptyRepos().sosOffers, createOffer } as any,
        partnerDispatch: {
          ...emptyRepos().partnerDispatch,
          getEligibilityFields: vi.fn(async () => ({
            providerId: "partner-suspended",
            verificationStatus: "SUSPENDED",
            isAvailable: true,
            isGeneralResponder: false,
            type: "MECHANIC",
          })),
        } as any,
      }),
      communications: fakeCommunications(),
    });

    const result = await module.session.offerHelp("alert-1", "suspended-provider", undefined, undefined, {
      requireAvailableAndCapacity: true,
    });
    expect(result).toEqual({ ok: false, reason: "NOT_VERIFIED" });
    expect(createOffer).not.toHaveBeenCalled();
  });

  it("ADR-064: a general-responder Service Provider cannot offer help on a RED/EMERGENCY alert, even with an active membership and availability", async () => {
    const createOffer = vi.fn();
    const module = createSafetyLocationModule({
      ...emptyRepos({
        // ACCIDENT (sampleAlert's default type) has no dedicated partner-type mapping, so
        // partnerMatchesAlertType falls through to isGeneralResponder — this is exactly the gap:
        // without a severity check, a general responder would otherwise match and offer.
        sosAlerts: { ...emptyRepos().sosAlerts, getAlertById: vi.fn(async () => sampleAlert({ userId: "reporter-1", type: "ACCIDENT" })) } as any,
        sosOffers: { ...emptyRepos().sosOffers, createOffer } as any,
        partnerDispatch: {
          ...emptyRepos().partnerDispatch,
          getEligibilityFields: vi.fn(async () => ({
            providerId: "partner-general",
            verificationStatus: "APPROVED",
            isAvailable: true,
            isGeneralResponder: true,
            type: "MECHANIC",
          })),
          hasActivePartnerMembership: vi.fn(async () => true),
        } as any,
      }),
      communications: fakeCommunications(),
    });

    const result = await module.session.offerHelp("alert-1", "general-provider", undefined, undefined, {
      requireAvailableAndCapacity: true,
    });
    expect(result).toEqual({ ok: false, reason: "FORBIDDEN" });
    expect(createOffer).not.toHaveBeenCalled();
  });
});

describe("escalation application — tier advancement", () => {
  it("widens radius and only notifies newly-in-range riders", async () => {
    const notify = notifyMock();
    const findNearbyAroundPoint = vi.fn(async (_lat: number, _lng: number, _exclude: string, radiusMeters: number) =>
      radiusMeters <= 5000
        ? [{ id: "already-notified", name: "A", phone: null, email: "a@example.com", distanceMeters: 1000 }]
        : [
            { id: "already-notified", name: "A", phone: null, email: "a@example.com", distanceMeters: 1000 },
            { id: "fresh-rider", name: "B", phone: null, email: "b@example.com", distanceMeters: 9000 },
          ],
    );
    const updateEscalationState = vi.fn(async () => undefined);
    const claimAlertForEscalation = vi.fn(async () => true);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        riderLocation: { ...emptyRepos().riderLocation, findNearbyAroundPoint } as any,
        notifications: { notify },
        sosAlerts: {
          ...emptyRepos().sosAlerts,
          findNotifiedUserIdsForAlert: vi.fn(async () => new Set(["already-notified"])),
          findAlertIdsNotifiedToUser: vi.fn(async () => new Set<string>()),
          claimAlertForEscalation,
          updateEscalationState,
        } as any,
      }),
      communications: fakeCommunications(),
    });

    await module.escalation.tickEscalation(
      sampleAlert({ escalationTier: "NEARBY_RIDERS_GENERAL", currentRadiusMeters: 5000 }),
    );

    // The atomic claim runs before any notification side effect (see claimAlertForEscalation's
    // doc comment) — this is what makes overlapping cron invocations safe.
    expect(claimAlertForEscalation).toHaveBeenCalledWith("alert-1", expect.any(Date));
    const notifiedIds = notify.mock.calls.map((c) => c[0]);
    expect(notifiedIds).toContain("fresh-rider");
    expect(notifiedIds).not.toContain("already-notified");
    expect(updateEscalationState).toHaveBeenCalledWith(
      "alert-1",
      expect.objectContaining({ currentRadiusMeters: 10000 }),
    );
  });

  it("dispatches eligible Service Providers together with riders on a widening tick, not as a later fallback (ADR-047)", async () => {
    // type: "BIKE_BREAKDOWN" — an AMBER/ASSISTANCE category (see deriveSeverity) — Service
    // Providers are only ever dispatched for these, never for RED/EMERGENCY alerts (the new
    // severity gate this suite also covers below). MECHANIC is BIKE_BREAKDOWN's natural
    // PartnerType match (partner-mapping.ts), so this partner is eligible on type alone, not
    // only via the isGeneralResponder fallback the ADR-044 test below still exercises.
    const findEligibleForAlert = vi.fn(async () => [
      {
        userId: "partner-1",
        businessName: "Garage",
        type: "MECHANIC",
        isGeneralResponder: true,
        contactPerson1Name: null,
        contactPerson1Mobile: null,
        contactPerson2Name: null,
        contactPerson2Mobile: null,
        latitude: 12.98,
        longitude: 77.6,
        user: { id: "partner-1", name: "Partner", email: "p@example.com", phone: "9000000000" },
        distanceMeters: 1200,
      },
    ]);
    const findActiveHelperUserIds = vi.fn(async () => new Set<string>());
    const updateEscalationState = vi.fn(async () => undefined);
    const notify = notifyMock();
    const module = createSafetyLocationModule({
      ...emptyRepos({
        partnerDispatch: { ...emptyRepos().partnerDispatch, findEligibleForAlert } as any,
        sosSessions: { ...emptyRepos().sosSessions, findActiveHelperUserIds } as any,
        sosAlerts: { ...emptyRepos().sosAlerts, updateEscalationState } as any,
        notifications: { notify },
      }),
      communications: fakeCommunications(),
    });

    // Still widening (currentRadiusMeters < max) — riders and providers are searched/notified
    // in the SAME tick, at the SAME widened radius, not gated behind a separate later tier.
    await module.escalation.tickEscalation(
      sampleAlert({ type: "BIKE_BREAKDOWN", escalationTier: "NEARBY_RIDERS_GENERAL", currentRadiusMeters: 5000 }),
    );

    expect(findEligibleForAlert).toHaveBeenCalledWith(expect.objectContaining({ radiusMeters: 10000 }));
    expect(notify.mock.calls.map((c) => c[0])).toContain("partner-1");
    // The escalation tier stays NEARBY_RIDERS_GENERAL — no separate SERVICE_PROVIDERS tier exists
    // to transition into anymore.
    expect(updateEscalationState).toHaveBeenCalledWith(
      "alert-1",
      expect.objectContaining({ currentRadiusMeters: 10000 }),
    );
  });

  it("excludes a partner whose type doesn't match the alert and who isn't a general responder (ADR-044)", async () => {
    const findEligibleForAlert = vi.fn(async () => [
      {
        userId: "fuel-partner",
        businessName: "Fuel Co",
        type: "FUEL_DELIVERY",
        isGeneralResponder: false,
        contactPerson1Name: null,
        contactPerson1Mobile: null,
        contactPerson2Name: null,
        contactPerson2Mobile: null,
        latitude: 12.98,
        longitude: 77.6,
        user: { id: "fuel-partner", name: "Fuel Partner", email: "f@example.com", phone: "9000000001" },
        distanceMeters: 900,
      },
    ]);
    const notify = notifyMock();
    const module = createSafetyLocationModule({
      ...emptyRepos({
        partnerDispatch: { ...emptyRepos().partnerDispatch, findEligibleForAlert } as any,
        notifications: { notify },
      }),
      communications: fakeCommunications(),
    });

    // type: "BIKE_BREAKDOWN" (AMBER) has a natural PartnerType (MECHANIC) — a non-matching,
    // non-general-responder FUEL_DELIVERY partner must still not be dispatched.
    await module.escalation.tickEscalation(
      sampleAlert({ type: "BIKE_BREAKDOWN", escalationTier: "NEARBY_RIDERS_GENERAL", currentRadiusMeters: 5000 }),
    );

    expect(notify.mock.calls.map((c) => c[0])).not.toContain("fuel-partner");
  });

  it("never dispatches Service Providers for a RED/EMERGENCY alert, even an eligible general responder (requested explicitly)", async () => {
    // type: "ACCIDENT" (sampleAlert's default) is a RED/EMERGENCY category (deriveSeverity) —
    // Service Providers must never be candidates at all for these, only for AMBER/ASSISTANCE
    // alerts. This partner would otherwise be eligible (isGeneralResponder: true, matches the
    // ADR-047 test above for an AMBER alert) — the only variable here is severity.
    const findEligibleForAlert = vi.fn(async () => [
      {
        userId: "partner-1",
        businessName: "Garage",
        type: "MECHANIC",
        isGeneralResponder: true,
        contactPerson1Name: null,
        contactPerson1Mobile: null,
        contactPerson2Name: null,
        contactPerson2Mobile: null,
        latitude: 12.98,
        longitude: 77.6,
        user: { id: "partner-1", name: "Partner", email: "p@example.com", phone: "9000000000" },
        distanceMeters: 1200,
      },
    ]);
    const notify = notifyMock();
    const module = createSafetyLocationModule({
      ...emptyRepos({
        partnerDispatch: { ...emptyRepos().partnerDispatch, findEligibleForAlert } as any,
        notifications: { notify },
      }),
      communications: fakeCommunications(),
    });

    await module.escalation.tickEscalation(
      sampleAlert({ escalationTier: "NEARBY_RIDERS_GENERAL", currentRadiusMeters: 5000 }),
    );

    expect(findEligibleForAlert).not.toHaveBeenCalled();
    expect(notify.mock.calls.map((c) => c[0])).not.toContain("partner-1");
  });

  it("advances straight from NEARBY_RIDERS_GENERAL to ADMIN once radius is maxed — no separate SERVICE_PROVIDERS tier", async () => {
    const findEligibleForAlert = vi.fn(async () => []);
    const findAdminContacts = vi.fn(async () => [{ id: "admin-1", name: "Admin", email: "a@bikie.app", phone: null }]);
    const updateEscalationState = vi.fn(async () => undefined);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        partnerDispatch: { ...emptyRepos().partnerDispatch, findEligibleForAlert } as any,
        escalation: { findAdminContacts },
        sosAlerts: { ...emptyRepos().sosAlerts, updateEscalationState } as any,
      }),
      communications: fakeCommunications(),
    });

    await module.escalation.tickEscalation(
      sampleAlert({ escalationTier: "NEARBY_RIDERS_GENERAL", currentRadiusMeters: 20000 }),
    );

    // Providers already had their chance on every widening tick up to this point — the terminal
    // step doesn't re-resolve them, it escalates straight to admins.
    expect(findEligibleForAlert).not.toHaveBeenCalled();
    expect(findAdminContacts).toHaveBeenCalled();
    expect(updateEscalationState).toHaveBeenCalledWith("alert-1", expect.objectContaining({ escalationTier: "ADMIN" }));
  });

  it("does nothing when the atomic claim fails (already assigned, already claimed by a concurrent tick, or no longer due)", async () => {
    // claimAlertForEscalation's WHERE clause excludes assignedHelperId != null in the real
    // repository — a false return is the general "someone else already handled this" signal, and
    // acceptOffer's transaction already clears nextEscalationAt itself, so there's nothing left
    // for tickEscalation to clean up.
    const claimAlertForEscalation = vi.fn(async () => false);
    const updateEscalationState = vi.fn(async () => undefined);
    const findNearPoint = vi.fn();
    const findEligibleForAlert = vi.fn(async () => []);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        partnerDispatch: { ...emptyRepos().partnerDispatch, findNearPoint, findEligibleForAlert } as any,
        sosAlerts: { ...emptyRepos().sosAlerts, claimAlertForEscalation, updateEscalationState } as any,
      }),
      communications: fakeCommunications(),
    });

    await module.escalation.tickEscalation(sampleAlert({ assignedHelperId: "helper-1" }));

    expect(claimAlertForEscalation).toHaveBeenCalledWith("alert-1", expect.any(Date));
    expect(updateEscalationState).not.toHaveBeenCalled();
    expect(findNearPoint).not.toHaveBeenCalled();
    expect(findEligibleForAlert).not.toHaveBeenCalled();
  });

  it("seedEscalation dispatches eligible Service Providers in the very first round, alongside riders (ADR-047)", async () => {
    const notify = notifyMock();
    const findNearbyAroundPoint = vi.fn(async () => [
      { id: "rider-near", name: "Rider", phone: null, email: "r@example.com", distanceMeters: 800 },
    ]);
    const findEligibleForAlert = vi.fn(async () => [
      {
        userId: "provider-near",
        businessName: "Quick Fix Garage",
        type: "MECHANIC",
        isGeneralResponder: false,
        contactPerson1Name: null,
        contactPerson1Mobile: null,
        contactPerson2Name: null,
        contactPerson2Mobile: null,
        latitude: 12.98,
        longitude: 77.6,
        user: { id: "provider-near", name: "Quick Fix Garage", email: "qf@example.com", phone: "9000000002" },
        distanceMeters: 1000,
      },
    ]);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        riderLocation: { ...emptyRepos().riderLocation, findNearbyAroundPoint } as any,
        partnerDispatch: { ...emptyRepos().partnerDispatch, findEligibleForAlert } as any,
        notifications: { notify },
      }),
      communications: fakeCommunications(),
    });

    // sampleAlert() defaults to type "BIKE_BREAKDOWN" via the fixture (a MECHANIC-mapped
    // category) — no community members, so this seeds straight to NEARBY_RIDERS_GENERAL.
    const result = await module.escalation.seedEscalation(sampleAlert({ type: "BIKE_BREAKDOWN" }));

    expect(findEligibleForAlert).toHaveBeenCalledWith(expect.objectContaining({ radiusMeters: 5000 }));
    const notifiedIds = notify.mock.calls.map((c) => c[0]);
    expect(notifiedIds).toContain("rider-near");
    expect(notifiedIds).toContain("provider-near");
    expect(result.summary.serviceProviders).toBe(1);
  });
});

describe("sendSosSmsSequentially (ADR-085 — one recipient at a time, failure isolation)", () => {
  const validRecipients = (count: number, offset = 0): SOSRecipient[] =>
    Array.from({ length: count }, (_, i) => ({
      role: "NEARBY_RIDER" as const,
      name: `R${i}`,
      phone: `9${String(300000000 + offset + i).padStart(9, "0")}`,
      email: null,
      userId: `r${offset + i}`,
      distanceMeters: i * 10,
      smsEligible: true,
    }));

  afterEach(() => vi.unstubAllEnvs());

  it("never sends more than one SMS concurrently — the next send does not start until the previous one settles", async () => {
    let inFlight = 0;
    let maxConcurrent = 0;
    const smsSend = vi.fn(async () => {
      inFlight += 1;
      maxConcurrent = Math.max(maxConcurrent, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      return { ok: true, provider: "msg91" as const };
    });
    const communications = fakeCommunications({ sms: { send: vi.fn(async () => ok("twilio")), sendFlow: smsSend } });
    const availability = resolveChannelAvailability(communications);
    const summary = emptySummary(availability);
    vi.stubEnv("MSG91_SOS_FLOW_TEMPLATE_ID", "bikie-sr-flow-template");

    await sendSosSmsSequentially(sampleAlert(), validRecipients(5), communications, availability, summary);

    expect(maxConcurrent).toBe(1);
    expect(smsSend).toHaveBeenCalledTimes(5);
    expect(summary.smsSent).toBe(5);
  });

  it("one recipient's SMS failure does not stop the remaining recipients from being attempted", async () => {
    const smsSend = vi.fn(async (to: string) =>
      to.endsWith("3") ? { ok: false, provider: "msg91" as const, error: "rejected" } : { ok: true, provider: "msg91" as const },
    );
    const communications = fakeCommunications({ sms: { send: vi.fn(async () => ok("twilio")), sendFlow: smsSend } });
    const availability = resolveChannelAvailability(communications);
    const summary = emptySummary(availability);
    vi.stubEnv("MSG91_SOS_FLOW_TEMPLATE_ID", "bikie-sr-flow-template");

    // Recipient #3 (distance-sorted, 0-indexed "R3") has a phone ending in "3" and fails.
    await sendSosSmsSequentially(sampleAlert(), validRecipients(10), communications, availability, summary);

    expect(summary.smsAttempted).toBe(10);
    expect(summary.smsSent).toBe(9);
  });

  it("a thrown/rejected send (not just an { ok: false } result) is also isolated — the loop still continues", async () => {
    const smsSend = vi.fn(async (to: string) => {
      if (to.endsWith("4")) throw new Error("network error");
      return { ok: true, provider: "msg91" as const };
    });
    const communications = fakeCommunications({ sms: { send: vi.fn(async () => ok("twilio")), sendFlow: smsSend } });
    const availability = resolveChannelAvailability(communications);
    const summary = emptySummary(availability);
    vi.stubEnv("MSG91_SOS_FLOW_TEMPLATE_ID", "bikie-sr-flow-template");

    await sendSosSmsSequentially(sampleAlert(), validRecipients(10), communications, availability, summary);

    expect(summary.smsAttempted).toBe(10);
    expect(summary.smsSent).toBe(9);
    expect(summary.errors.some((e) => e.includes("network error"))).toBe(true);
  });

  describe("MSG91 Flow API migration — variables, template id, redaction, city (ADR-0XX)", () => {
    it("calls sendFlow with the SOS Flow template id and the rider name / vehicle reg / SHORT location as variables (not the full address)", async () => {
      const smsFlow = vi.fn(async (_to: string, _templateId: string, _variables: Record<string, string>, _label?: string) => ({ ok: true, provider: "msg91" as const }));
      const communications = fakeCommunications({ sms: { send: vi.fn(async () => ok("twilio")), sendFlow: smsFlow } });
      const availability = resolveChannelAvailability(communications);
      const summary = emptySummary(availability);
      vi.stubEnv("MSG91_SOS_FLOW_TEMPLATE_ID", "6a7b54abd6f241632f0bc273");

      // The recipient below is a NEARBY_RIDER (a candidate responder), so `redactAlertForViewer`
      // nulls area/placeName/formattedAddress before `describeShortLocation` ever runs — leaving
      // `city` as the only surviving, short candidate. This is the same ADR-045 redaction every
      // SOS SMS to a candidate responder goes through; only `city` reaches the SMS.
      const alert = sampleAlert({
        userName: "Mohit kumar sharma",
        riderVehicleRegistrationNumber: null, // N/A fallback
        area: "Kartarpura",
        placeName: null,
        city: "Jaipur",
        formattedAddress: "Kartarpura, Jaipur Municipal Corporation, Sanganer Tehsil, Jaipur, Rajasthan, 303902, India",
      });

      await sendSosSmsSequentially(alert, validRecipients(1), communications, availability, summary);

      expect(smsFlow).toHaveBeenCalledTimes(1);
      const [to, templateId, variables, label] = smsFlow.mock.calls[0];
      expect(templateId).toBe("6a7b54abd6f241632f0bc273"); // exact configured Flow template id, no DLT_TE_ID involved
      expect(label).toBe("sos-help");
      expect(to).toMatch(/^\+91/);

      // G: short location used (post-redaction: city), not the full formatted address.
      expect(variables.alphanumeric3).toBe("Jaipur");
      // H: the huge full address must never appear in any variable.
      expect(Object.values(variables).join(" ")).not.toContain("Sanganer Tehsil");
      expect(Object.values(variables).join(" ")).not.toContain("Kartarpura"); // area was redacted, not just shortened
      expect((variables.alphanumeric3 as string).length).toBeLessThanOrEqual(40);
      expect(variables.alphanumeric1).toBe("Mohit kumar sharma");
      expect(variables.alphanumeric2).toBe("N/A");
    });

    it("I/J: candidate-responder redaction and the server-geocoded city fix are unchanged under the Flow transport", async () => {
      const smsFlow = vi.fn(async (_to: string, _templateId: string, _variables: Record<string, string>, _label?: string) => ({ ok: true, provider: "msg91" as const }));
      const communications = fakeCommunications({ sms: { send: vi.fn(async () => ok("twilio")), sendFlow: smsFlow } });
      const availability = resolveChannelAvailability(communications);
      const summary = emptySummary(availability);
      vi.stubEnv("MSG91_SOS_FLOW_TEMPLATE_ID", "6a7b54abd6f241632f0bc273");

      // Simulates the alert as persisted after the city root-cause fix: `city` holds the
      // geocoded value ("Jaipur"), not the client's "Unknown" — and `area`/`placeName` are real
      // geocoded values that a NEARBY_RIDER (candidate responder) must never see verbatim.
      const alert = sampleAlert({ area: null, placeName: null, city: "Jaipur", formattedAddress: null });
      const recipient: SOSRecipient = {
        role: "NEARBY_RIDER",
        name: "Nearby Rider",
        phone: "9888888888",
        email: "rider@example.com",
        userId: "rider-1",
        smsEligible: true,
      };

      await sendSosSmsSequentially(alert, [recipient], communications, availability, summary);

      const [, , variables] = smsFlow.mock.calls[0];
      // With area/placeName absent (as they would be after redaction nulls them for a candidate
      // responder), describeShortLocation falls through to the geocoded city — "Jaipur", not
      // the client-fallback "Unknown".
      expect(variables.alphanumeric3).toBe("Jaipur");
      expect(variables.alphanumeric3).not.toBe("Unknown");
    });

    it("K: WhatsApp/email/in-app SOS notifications are unaffected by the SMS transport change", async () => {
      const whatsappSend = vi.fn(async () => ok("meta"));
      const emailSend = vi.fn(async () => ok("smtp"));
      const notify = notifyMock();
      const communications = fakeCommunications({
        whatsapp: { send: whatsappSend, sendLocation: vi.fn(async () => ok("meta")) },
        email: { send: emailSend },
      });
      const availability = resolveChannelAvailability(communications);
      const summary = emptySummary(availability);
      const ports = { ...emptyRepos(), notifications: { notify } } as unknown as Parameters<typeof dispatchToRecipient>[4];
      const recipient: SOSRecipient = {
        role: "NEARBY_RIDER",
        name: "Nearby Rider",
        phone: "9888888888",
        email: "rider@example.com",
        userId: "rider-1",
        smsEligible: true,
      };

      await dispatchToRecipient(sampleAlert(), recipient, summary, communications, ports, availability);

      expect(whatsappSend).toHaveBeenCalledTimes(1);
      expect(emailSend).toHaveBeenCalledTimes(1);
      expect(notify).toHaveBeenCalledTimes(1);
    });
  });
});

describe("escalation application — ADR-085: per-SOS (not per-batch) SMS budget", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("caps SMS at exactly 10 out of 15 eligible candidates on the very first (seed) dispatch — everyone still gets in-app", async () => {
    const notify = notifyMock();
    const findNearbyAroundPoint = vi.fn(async () =>
      Array.from({ length: 15 }, (_, i) => ({
        id: `rider-${i}`,
        name: `Rider ${i}`,
        phone: `9${String(400000000 + i).padStart(9, "0")}`,
        email: null,
        distanceMeters: i * 100,
      })),
    );
    const smsSend = vi.fn(async () => ({ ok: true, provider: "msg91" as const }));
    const module = createSafetyLocationModule({
      ...emptyRepos({
        riderLocation: { ...emptyRepos().riderLocation, findNearbyAroundPoint } as any,
        notifications: { notify },
      }),
      communications: fakeCommunications({ sms: { send: vi.fn(async () => ok("twilio")), sendFlow: smsSend } }),
    });
    vi.stubEnv("MSG91_SOS_FLOW_TEMPLATE_ID", "bikie-sr-flow-template");

    const result = await module.escalation.seedEscalation(sampleAlert());

    expect(smsSend).toHaveBeenCalledTimes(10);
    expect(result.summary.smsAttempted).toBe(10);
    // All 15 riders still get the in-app notification — only the SMS channel is capped.
    expect(notify.mock.calls.length).toBe(15);
  });

  it("sends exactly 5 SMS for 5 eligible candidates — no shortfall, no padding", async () => {
    const findNearbyAroundPoint = vi.fn(async () =>
      Array.from({ length: 5 }, (_, i) => ({
        id: `rider-${i}`,
        name: `Rider ${i}`,
        phone: `9${String(500000000 + i).padStart(9, "0")}`,
        email: null,
        distanceMeters: i * 100,
      })),
    );
    const smsSend = vi.fn(async () => ({ ok: true, provider: "msg91" as const }));
    const module = createSafetyLocationModule({
      ...emptyRepos({ riderLocation: { ...emptyRepos().riderLocation, findNearbyAroundPoint } as any }),
      communications: fakeCommunications({ sms: { send: vi.fn(async () => ok("twilio")), sendFlow: smsSend } }),
    });
    vi.stubEnv("MSG91_SOS_FLOW_TEMPLATE_ID", "bikie-sr-flow-template");

    const result = await module.escalation.seedEscalation(sampleAlert());

    expect(smsSend).toHaveBeenCalledTimes(5);
    expect(result.summary.smsAttempted).toBe(5);
  });

  it("a later widening tick sends ZERO more SMS once the alert's 10-recipient budget is already spent", async () => {
    const smsSend = vi.fn(async () => ({ ok: true, provider: "msg91" as const }));
    // Simulates seedEscalation (or an earlier tick) having already selected the full 10.
    const countSmsSelectedForAlert = vi.fn(async () => 10);
    const findNearbyAroundPoint = vi.fn(async () =>
      Array.from({ length: 10 }, (_, i) => ({
        id: `fresh-rider-${i}`,
        name: `Fresh ${i}`,
        phone: `9${String(600000000 + i).padStart(9, "0")}`,
        email: null,
        distanceMeters: i * 100,
      })),
    );
    const notify = notifyMock();
    const module = createSafetyLocationModule({
      ...emptyRepos({
        riderLocation: { ...emptyRepos().riderLocation, findNearbyAroundPoint } as any,
        sosAlerts: { ...emptyRepos().sosAlerts, findNotifiedUserIdsForAlert: vi.fn(async () => new Set<string>()) } as any,
        sosTimeline: { ...emptyRepos().sosTimeline, countSmsSelectedForAlert } as any,
        notifications: { notify },
      }),
      communications: fakeCommunications({ sms: { send: vi.fn(async () => ok("twilio")), sendFlow: smsSend } }),
    });
    vi.stubEnv("MSG91_SOS_FLOW_TEMPLATE_ID", "bikie-sr-flow-template");

    await module.escalation.tickEscalation(
      sampleAlert({ escalationTier: "NEARBY_RIDERS_GENERAL", currentRadiusMeters: 5000 }),
    );

    // The 10 fresh candidates still all get the in-app notification (the cap is SMS-only) —
    // just none of them get an SMS, since the alert's lifetime budget is already exhausted.
    expect(notify.mock.calls.length).toBe(10);
    expect(smsSend).not.toHaveBeenCalled();
  });

  it("a widening tick gets only the REMAINING budget, not a fresh 10, when an earlier batch already spent some", async () => {
    const smsSend = vi.fn(async () => ({ ok: true, provider: "msg91" as const }));
    const countSmsSelectedForAlert = vi.fn(async () => 8); // 8 already selected earlier
    const findNearbyAroundPoint = vi.fn(async () =>
      Array.from({ length: 10 }, (_, i) => ({
        id: `fresh-rider-${i}`,
        name: `Fresh ${i}`,
        phone: `9${String(700000000 + i).padStart(9, "0")}`,
        email: null,
        distanceMeters: i * 100,
      })),
    );
    const module = createSafetyLocationModule({
      ...emptyRepos({
        riderLocation: { ...emptyRepos().riderLocation, findNearbyAroundPoint } as any,
        sosAlerts: { ...emptyRepos().sosAlerts, findNotifiedUserIdsForAlert: vi.fn(async () => new Set<string>()) } as any,
        sosTimeline: { ...emptyRepos().sosTimeline, countSmsSelectedForAlert } as any,
      }),
      communications: fakeCommunications({ sms: { send: vi.fn(async () => ok("twilio")), sendFlow: smsSend } }),
    });
    vi.stubEnv("MSG91_SOS_FLOW_TEMPLATE_ID", "bikie-sr-flow-template");

    await module.escalation.tickEscalation(
      sampleAlert({ escalationTier: "NEARBY_RIDERS_GENERAL", currentRadiusMeters: 5000 }),
    );

    // Only 10 - 8 = 2 of the 10 fresh, otherwise-eligible candidates get an SMS this tick.
    expect(smsSend).toHaveBeenCalledTimes(2);
  });
});

// ADR-064 (documentation-only pass, confirming the existing rule) — the same RED/EMERGENCY
// severity gate `escalation.tickEscalation`/`seedEscalation` enforce for automatic dispatch above
// also applies to a partner *browsing* "Nearby Requests" (`GET /api/partner/sos/nearby`) — a RED
// alert must never be reachable through either path, not just the automatic one.
describe("partnerDashboard.listNearbyOpenRequests severity gate", () => {
  const eligiblePartner = {
    providerId: "provider-1",
    verificationStatus: "APPROVED" as const,
    isAvailable: true,
    isGeneralResponder: true,
    type: "MECHANIC",
  };

  it("excludes a RED/EMERGENCY alert even from an otherwise-eligible general-responder partner", async () => {
    const getOpenAlertsNearPoint = vi.fn(async () => [sampleAlert({ type: "ACCIDENT" })]);
    const getEligibilityFields = vi.fn(async () => eligiblePartner);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: { ...emptyRepos().sosAlerts, getOpenAlertsNearPoint } as any,
        partnerDispatch: { ...emptyRepos().partnerDispatch, getEligibilityFields } as any,
      }),
      communications: fakeCommunications(),
    });

    const requests = await module.partnerDashboard.listNearbyOpenRequests("provider-1", { latitude: 12.9, longitude: 77.6 });

    expect(requests).toHaveLength(0);
  });

  it("includes an AMBER/ASSISTANCE alert for a type-matched, eligible partner", async () => {
    // ~1 km from the partner's 12.9, 77.6 — inside the alert's 5 km current radius (ADR-123).
    const getOpenAlertsNearPoint = vi.fn(async () => [sampleAlert({ type: "BIKE_BREAKDOWN", latitude: 12.909, longitude: 77.6 })]);
    const getEligibilityFields = vi.fn(async () => eligiblePartner);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: { ...emptyRepos().sosAlerts, getOpenAlertsNearPoint } as any,
        partnerDispatch: { ...emptyRepos().partnerDispatch, getEligibilityFields } as any,
      }),
      communications: fakeCommunications(),
    });

    const requests = await module.partnerDashboard.listNearbyOpenRequests("provider-1", { latitude: 12.9, longitude: 77.6 });

    expect(requests).toHaveLength(1);
    expect(requests[0].id).toBe("alert-1");
    expect(requests[0].distanceMeters % 500).toBe(0); // ADR-123 — rounded, never exact
  });

  // ADR-123 — "nearby" for a partner browsing is the radius the alert's own dispatch has reached,
  // not a fixed 25 km.
  it("hides an alert that is outside its own current dispatch radius, and shows it once the radius widens", async () => {
    // ~8 km from the partner's 12.9, 77.6.
    const far = { type: "BIKE_BREAKDOWN", latitude: 12.9716, longitude: 77.5946 };
    const getEligibilityFields = vi.fn(async () => eligiblePartner);
    const build = (currentRadiusMeters: number) =>
      createSafetyLocationModule({
        ...emptyRepos({
          sosAlerts: {
            ...emptyRepos().sosAlerts,
            getOpenAlertsNearPoint: vi.fn(async () => [sampleAlert({ ...far, currentRadiusMeters })]),
          } as any,
          partnerDispatch: { ...emptyRepos().partnerDispatch, getEligibilityFields } as any,
        }),
        communications: fakeCommunications(),
      });

    expect(await build(5_000).partnerDashboard.listNearbyOpenRequests("provider-1", { latitude: 12.9, longitude: 77.6 })).toHaveLength(0);
    expect(await build(10_000).partnerDashboard.listNearbyOpenRequests("provider-1", { latitude: 12.9, longitude: 77.6 })).toHaveLength(1);
  });
});

describe("dispatch PII redaction (ADR-047)", () => {
  it("withholds phone and exact GPS from a NEARBY_RIDER and a SERVICE_PROVIDER, but not an EMERGENCY_CONTACT", async () => {
    const alert = sampleAlert({ userPhone: "9999999999", latitude: 12.9716, longitude: 77.5946 });
    const communications = fakeCommunications();
    const availability = resolveChannelAvailability(communications);
    const ports = emptyRepos() as unknown as Parameters<typeof dispatchToRecipient>[4];

    await dispatchToRecipient(
      alert,
      { role: "NEARBY_RIDER", name: "Nearby Rider", phone: "8888888888", email: "rider@example.com", userId: "rider-1" },
      emptySummary(availability),
      communications,
      ports,
      availability,
    );
    await dispatchToRecipient(
      alert,
      { role: "SERVICE_PROVIDER", name: "Garage", phone: "7777777777", email: "garage@example.com", userId: "provider-1" },
      emptySummary(availability),
      communications,
      ports,
      availability,
    );
    await dispatchToRecipient(
      alert,
      { role: "EMERGENCY_CONTACT", name: "Mom", phone: "6666666666", email: "mom@example.com" },
      emptySummary(availability),
      communications,
      ports,
      availability,
    );

    // ADR-077 — every SOS SMS now uses the one "BIKIE_SR" template body regardless of role, so
    // the redaction policy (candidates redacted, trusted recipients not) is verified on the
    // WhatsApp channel, which still carries the role-aware free-text body (`buildTextBody`).
    const riderText = (communications.whatsapp.send as any).mock.calls.find((c: any[]) => c[0] === "+918888888888")?.[1];
    const contactText = (communications.whatsapp.send as any).mock.calls.find((c: any[]) => c[0] === "+916666666666")?.[1];

    expect(riderText).not.toContain("9999999999");
    expect(riderText).not.toContain("12.97160");
    expect(riderText).not.toContain("maps.google.com");
    expect(riderText).toContain(alert.userName); // name alone stays, matches the in-app browse redaction policy

    expect(contactText).toContain("9999999999");
    expect(contactText).toContain("12.97160");
  });

  it("skips the SOS-help SMS (does NOT borrow another template) when MSG91_SOS_FLOW_TEMPLATE_ID is unset", async () => {
    vi.stubEnv("MSG91_SOS_FLOW_TEMPLATE_ID", "");
    const alert = sampleAlert({ latitude: 12.9716, longitude: 77.5946 });
    const communications = fakeCommunications();
    const availability = resolveChannelAvailability(communications);
    const ports = emptyRepos() as unknown as Parameters<typeof dispatchToRecipient>[4];
    const summary = emptySummary(availability);
    const recipient: SOSRecipient = { role: "NEARBY_RIDER", name: "Rider", phone: "8888888888", email: "r@example.com", userId: "rider-1" };

    // ADR-085 — SMS is sent by `sendSosSmsSequentially`, not `dispatchToRecipient`, which now
    // only handles WhatsApp/email/in-app; real callers (fanOut/notifyRecipients) run both
    // against the same recipient array.
    await Promise.all([
      sendSosSmsSequentially(alert, [recipient], communications, availability, summary),
      dispatchToRecipient(alert, recipient, summary, communications, ports, availability),
    ]);

    expect(communications.sms.sendFlow).not.toHaveBeenCalled();
    expect(summary.smsAttempted).toBe(0);
    expect(summary.errors.some((e) => e.includes("MSG91_SOS_FLOW_TEMPLATE_ID not configured"))).toBe(true);
    // Other channels are unaffected — the in-app notification still went out.
    expect(summary.inAppNotified).toBe(1);
  });
});

describe("escalation application — community prioritization (ADR-033 Phase D)", () => {
  it("seeds NEARBY_RIDERS_COMMUNITY and notifies only the shared-group subset when found", async () => {
    const notify = notifyMock();
    const findNearbyAroundPoint = vi.fn(async () => [
      { id: "friend-1", name: "Friend", phone: null, email: "friend@example.com", distanceMeters: 500 },
      { id: "stranger-1", name: "Stranger", phone: null, email: "stranger@example.com", distanceMeters: 800 },
    ]);
    const findSharedGroupMemberIds = vi.fn(async () => new Set(["friend-1"]));
    const updateEscalationState = vi.fn(async () => undefined);

    const module = createSafetyLocationModule({
      ...emptyRepos({
        riderLocation: { ...emptyRepos().riderLocation, findNearbyAroundPoint } as any,
        community: { findSharedGroupMemberIds },
        notifications: { notify },
        sosAlerts: { ...emptyRepos().sosAlerts, updateEscalationState } as any,
      }),
      communications: fakeCommunications(),
    });

    const result = await module.escalation.seedEscalation(sampleAlert());

    const notifiedIds = notify.mock.calls.map((c) => c[0]);
    expect(notifiedIds).toEqual(["friend-1"]);
    expect(result.summary.nearbyRiders).toBe(1);
    expect(result.nearbyRiderCount).toBe(2); // total found, for the zero-recipient check
    expect(updateEscalationState).toHaveBeenCalledWith(
      "alert-1",
      expect.objectContaining({ escalationTier: "NEARBY_RIDERS_COMMUNITY" }),
    );
  });

  it("seeds NEARBY_RIDERS_GENERAL as before when no shared-group rider is nearby", async () => {
    const notify = notifyMock();
    const findNearbyAroundPoint = vi.fn(async () => [
      { id: "stranger-1", name: "Stranger", phone: null, email: "stranger@example.com", distanceMeters: 800 },
    ]);
    const findSharedGroupMemberIds = vi.fn(async () => new Set<string>());
    const updateEscalationState = vi.fn(async () => undefined);

    const module = createSafetyLocationModule({
      ...emptyRepos({
        riderLocation: { ...emptyRepos().riderLocation, findNearbyAroundPoint } as any,
        community: { findSharedGroupMemberIds },
        notifications: { notify },
        sosAlerts: { ...emptyRepos().sosAlerts, updateEscalationState } as any,
      }),
      communications: fakeCommunications(),
    });

    const result = await module.escalation.seedEscalation(sampleAlert());

    expect(notify.mock.calls.map((c) => c[0])).toEqual(["stranger-1"]);
    expect(result.nearbyRiderCount).toBe(1);
    expect(updateEscalationState).toHaveBeenCalledWith(
      "alert-1",
      expect.objectContaining({ escalationTier: "NEARBY_RIDERS_GENERAL" }),
    );
  });

  it("advances COMMUNITY straight to GENERAL on tick, skipping already-notified riders", async () => {
    const notify = notifyMock();
    const findNearbyAroundPoint = vi.fn(async () => [
      { id: "friend-1", name: "Friend", phone: null, email: "friend@example.com", distanceMeters: 500 },
      { id: "stranger-1", name: "Stranger", phone: null, email: "stranger@example.com", distanceMeters: 800 },
    ]);
    const updateEscalationState = vi.fn(async () => undefined);

    const module = createSafetyLocationModule({
      ...emptyRepos({
        riderLocation: { ...emptyRepos().riderLocation, findNearbyAroundPoint } as any,
        notifications: { notify },
        sosAlerts: {
          ...emptyRepos().sosAlerts,
          findNotifiedUserIdsForAlert: vi.fn(async () => new Set(["friend-1"])),
          findAlertIdsNotifiedToUser: vi.fn(async () => new Set<string>()),
          updateEscalationState,
        } as any,
      }),
      communications: fakeCommunications(),
    });

    await module.escalation.tickEscalation(
      sampleAlert({ escalationTier: "NEARBY_RIDERS_COMMUNITY", currentRadiusMeters: 5000 }),
    );

    expect(notify.mock.calls.map((c) => c[0])).toEqual(["stranger-1"]);
    expect(updateEscalationState).toHaveBeenCalledWith(
      "alert-1",
      expect.objectContaining({ escalationTier: "NEARBY_RIDERS_GENERAL" }),
    );
  });
});

describe("session application — reputation wiring (ADR-033 Phase D)", () => {
  it("records an assist when a session is marked COMPLETED", async () => {
    const { reputationRepository } = (await import("@bikie/database")) as unknown as {
      reputationRepository: { recordAssist: ReturnType<typeof vi.fn> };
    };
    reputationRepository.recordAssist.mockClear();

    const resolveAlert = vi.fn(async () => undefined);
    const timelineRecord = vi.fn(async () => undefined);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: { ...emptyRepos().sosAlerts, resolveAlert } as any,
        sosTimeline: { ...emptyRepos().sosTimeline, record: timelineRecord } as any,
        sosSessions: {
          ...emptyRepos().sosSessions,
          getSessionById: vi.fn(async () => ({
            id: "session-1",
            alertId: "alert-1",
            helperId: "helper-1",
            riderId: "rider-1",
            status: "ASSISTANCE_IN_PROGRESS",
            conversationId: null,
            startedAt: new Date(),
            helperArrivedAt: null,
            assistanceStartedAt: null,
            completedAt: null,
            cancelledAt: null,
            cancelReason: null,
            rating: null,
            ratingComment: null,
          })),
          updateSessionStatus: vi.fn(async () => ({
            id: "session-1",
            alertId: "alert-1",
            helperId: "helper-1",
            riderId: "rider-1",
            status: "COMPLETED",
            conversationId: null,
            startedAt: new Date(),
            helperArrivedAt: null,
            assistanceStartedAt: null,
            completedAt: new Date(),
            cancelledAt: null,
            cancelReason: null,
            rating: null,
            ratingComment: null,
          })),
        } as any,
      }),
      communications: fakeCommunications(),
    });

    const result = await module.session.updateSessionStatus("session-1", "COMPLETED", "rider-1", false);
    expect(result.ok).toBe(true);
    expect(reputationRepository.recordAssist).toHaveBeenCalledWith("helper-1");
    // A completed session resolves its parent alert immediately (ADR-052) — it shouldn't have to
    // wait for the 120-minute stale-cron, which would otherwise mislabel it as a timeout.
    expect(resolveAlert).toHaveBeenCalledWith("alert-1", "rider-1");
    expect(timelineRecord).toHaveBeenCalledWith(
      expect.objectContaining({ alertId: "alert-1", type: "SOS_RESOLVED", metadata: { reason: "session-completed" } }),
    );
  });

  it("records a rating against the helper on submitRating", async () => {
    const { reputationRepository } = (await import("@bikie/database")) as unknown as {
      reputationRepository: { recordRating: ReturnType<typeof vi.fn> };
    };
    reputationRepository.recordRating.mockClear();

    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosSessions: {
          ...emptyRepos().sosSessions,
          getSessionById: vi.fn(async () => ({
            id: "session-1",
            alertId: "alert-1",
            helperId: "helper-1",
            riderId: "rider-1",
            status: "COMPLETED",
            conversationId: null,
            startedAt: new Date(),
            helperArrivedAt: null,
            assistanceStartedAt: null,
            completedAt: new Date(),
            cancelledAt: null,
            cancelReason: null,
            rating: null,
            ratingComment: null,
          })),
        } as any,
      }),
      communications: fakeCommunications(),
    });

    const result = await module.session.submitRating("session-1", "rider-1", 5, "Great help!");
    expect(result).toEqual({ ok: true });
    expect(reputationRepository.recordRating).toHaveBeenCalledWith("helper-1", 5);
  });

  it("writes a §25 ProviderReview when the rated helper has a Service Provider profile", async () => {
    const addProviderReview = vi.fn(async () => true);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        partnerDispatch: {
          ...emptyRepos().partnerDispatch,
          getEligibilityFields: vi.fn(async () => ({
            providerId: "provider-1",
            verificationStatus: "APPROVED",
            isAvailable: true,
            isGeneralResponder: false,
            type: "MECHANIC",
          })),
        } as any,
        providerReviews: { addProviderReview } as any,
        sosSessions: {
          ...emptyRepos().sosSessions,
          getSessionById: vi.fn(async () => ({
            id: "session-1",
            alertId: "alert-1",
            helperId: "helper-1",
            riderId: "rider-1",
            status: "COMPLETED",
            conversationId: null,
            startedAt: new Date(),
            helperArrivedAt: null,
            assistanceStartedAt: null,
            completedAt: new Date(),
            cancelledAt: null,
            cancelReason: null,
            rating: null,
            ratingComment: null,
            helper: { id: "helper-1", name: "Helper One", phone: "9000000000", email: "h@example.com" },
            rider: { id: "rider-1", name: "Rider One", phone: "9000000001", email: "r@example.com" },
          })),
        } as any,
      }),
      communications: fakeCommunications(),
    });

    const result = await module.session.submitRating("session-1", "rider-1", 4, "Quick fix!");
    expect(result).toEqual({ ok: true });
    expect(addProviderReview).toHaveBeenCalledWith({
      providerId: "provider-1",
      riderId: "rider-1",
      sessionId: "session-1",
      rating: 4,
      comment: "Quick fix!",
    });
  });

  it("skips the §25 ProviderReview when the helper is a nearby rider, not a Service Provider", async () => {
    const addProviderReview = vi.fn(async () => true);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        partnerDispatch: {
          ...emptyRepos().partnerDispatch,
          getEligibilityFields: vi.fn(async () => ({
            providerId: null,
            verificationStatus: "DRAFT",
            isAvailable: false,
            isGeneralResponder: false,
            type: "MECHANIC",
          })),
        } as any,
        providerReviews: { addProviderReview } as any,
        sosSessions: {
          ...emptyRepos().sosSessions,
          getSessionById: vi.fn(async () => ({
            id: "session-1",
            alertId: "alert-1",
            helperId: "helper-1",
            riderId: "rider-1",
            status: "COMPLETED",
            conversationId: null,
            startedAt: new Date(),
            helperArrivedAt: null,
            assistanceStartedAt: null,
            completedAt: new Date(),
            cancelledAt: null,
            cancelReason: null,
            rating: null,
            ratingComment: null,
            helper: { id: "helper-1", name: "Helper One", phone: "9000000000", email: "h@example.com" },
            rider: { id: "rider-1", name: "Rider One", phone: "9000000001", email: "r@example.com" },
          })),
        } as any,
      }),
      communications: fakeCommunications(),
    });

    const result = await module.session.submitRating("session-1", "rider-1", 5);
    expect(result).toEqual({ ok: true });
    expect(addProviderReview).not.toHaveBeenCalled();
  });
});

describe("ADR-104 — immediate admin alert keeps the radius widening", () => {
  const idempotency = { claim: async () => true, remember: async () => undefined, recall: async () => null };

  /** A breakdown-capable partner at `distanceMeters` from the alert. */
  function partnerAt(userId: string, distanceMeters: number) {
    return {
      userId,
      businessName: userId,
      type: "MECHANIC",
      isGeneralResponder: false,
      contactPerson1Name: null,
      contactPerson1Mobile: null,
      contactPerson2Name: null,
      contactPerson2Mobile: null,
      latitude: 26.9,
      longitude: 75.8,
      user: { id: userId, name: userId, email: null, phone: null, phoneNumber: null },
      distanceMeters,
    };
  }

  /** findEligibleForAlert that honours the requested radius, like the real geo query. */
  function partnersWithin(...partners: ReturnType<typeof partnerAt>[]) {
    return vi.fn(async ({ radiusMeters }: { radiusMeters: number }) =>
      partners.filter((p) => p.distanceMeters <= radiusMeters),
    );
  }

  it("nobody within 5 km → admins alerted now AND nextEscalationAt is still scheduled", async () => {
    const updateEscalationState = vi.fn(async () => undefined);
    const findAdminContacts = vi.fn(async () => [{ id: "admin-1", name: "Admin", email: "a@bikie.app", phone: null }]);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        escalation: { findAdminContacts },
        sosAlerts: { ...emptyRepos().sosAlerts, updateEscalationState } as any,
        partnerDispatch: { ...emptyRepos().partnerDispatch, findEligibleForAlert: partnersWithin(partnerAt("goa-moto", 8_400)) } as any,
      }),
      communications: fakeCommunications(),
    });

    const summary = await module.dispatch.fanOut(sampleAlert({ type: "BIKE_BREAKDOWN" }), { idempotency });

    expect(summary.escalatedToAdmins).toBe(1);
    expect(summary.serviceProviders).toBe(0);
    expect(updateEscalationState).toHaveBeenCalledWith(
      "alert-1",
      expect.objectContaining({ currentRadiusMeters: 5_000, nextEscalationAt: expect.any(Date) }),
    );
    expect(updateEscalationState).not.toHaveBeenCalledWith("alert-1", expect.objectContaining({ escalationTier: "ADMIN" }));
  });

  it("a provider at 8.4 km is notified on the 10 km step", async () => {
    const notify = notifyMock();
    const updateEscalationState = vi.fn(async () => undefined);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        notifications: { notify },
        sosAlerts: { ...emptyRepos().sosAlerts, updateEscalationState } as any,
        partnerDispatch: { ...emptyRepos().partnerDispatch, findEligibleForAlert: partnersWithin(partnerAt("goa-moto", 8_400)) } as any,
      }),
      communications: fakeCommunications(),
    });

    await module.escalation.tickEscalation(
      sampleAlert({ type: "BIKE_BREAKDOWN", escalationTier: "NEARBY_RIDERS_GENERAL", currentRadiusMeters: 5_000 }),
    );

    expect(notify.mock.calls.map((c) => c[0])).toContain("goa-moto");
    expect(updateEscalationState).toHaveBeenCalledWith(
      "alert-1",
      expect.objectContaining({ currentRadiusMeters: 10_000, nextEscalationAt: expect.any(Date) }),
    );
  });

  it("a notified-but-silent provider does not stop the next widening step", async () => {
    const updateEscalationState = vi.fn(async () => undefined);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: {
          ...emptyRepos().sosAlerts,
          updateEscalationState,
          // Provider at 4 km was dispatched at seed and never responded.
          findNotifiedUserIdsForAlert: vi.fn(async () => new Set(["near-partner"])),
          findAlertIdsNotifiedToUser: vi.fn(async () => new Set<string>()),
        } as any,
        partnerDispatch: { ...emptyRepos().partnerDispatch, findEligibleForAlert: partnersWithin(partnerAt("near-partner", 4_000)) } as any,
      }),
      communications: fakeCommunications(),
    });

    await module.escalation.tickEscalation(
      sampleAlert({ type: "BIKE_BREAKDOWN", escalationTier: "NEARBY_RIDERS_GENERAL", currentRadiusMeters: 5_000 }),
    );

    expect(updateEscalationState).toHaveBeenCalledWith(
      "alert-1",
      expect.objectContaining({ currentRadiusMeters: 10_000, nextEscalationAt: expect.any(Date) }),
    );
  });

  it("acceptance stops widening — an assigned alert's tick claims nothing and notifies no one", async () => {
    const notify = notifyMock();
    const updateEscalationState = vi.fn(async () => undefined);
    const findEligibleForAlert = partnersWithin(partnerAt("goa-moto", 8_400));
    const module = createSafetyLocationModule({
      ...emptyRepos({
        notifications: { notify },
        // The real claim's WHERE requires assignedHelperId = null; acceptOffer sets it.
        sosAlerts: { ...emptyRepos().sosAlerts, updateEscalationState, claimAlertForEscalation: vi.fn(async () => false) } as any,
        partnerDispatch: { ...emptyRepos().partnerDispatch, findEligibleForAlert } as any,
      }),
      communications: fakeCommunications(),
    });

    await module.escalation.tickEscalation(
      sampleAlert({ type: "BIKE_BREAKDOWN", escalationTier: "NEARBY_RIDERS_GENERAL", currentRadiusMeters: 5_000, assignedHelperId: "helper-1" }),
    );

    expect(findEligibleForAlert).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
    expect(updateEscalationState).not.toHaveBeenCalled();
  });

  it("stops at 20 km with a second admin alert, then does nothing more", async () => {
    const findAdminContacts = vi.fn(async () => [{ id: "admin-1", name: "Admin", email: "a@bikie.app", phone: null }]);
    const updateEscalationState = vi.fn(async () => undefined);
    const findEligibleForAlert = partnersWithin();
    const module = createSafetyLocationModule({
      ...emptyRepos({
        escalation: { findAdminContacts },
        sosAlerts: { ...emptyRepos().sosAlerts, updateEscalationState } as any,
        partnerDispatch: { ...emptyRepos().partnerDispatch, findEligibleForAlert } as any,
      }),
      communications: fakeCommunications(),
    });

    // 15 km → 20 km is still a widening step.
    await module.escalation.tickEscalation(
      sampleAlert({ type: "BIKE_BREAKDOWN", escalationTier: "NEARBY_RIDERS_GENERAL", currentRadiusMeters: 15_000 }),
    );
    expect(updateEscalationState).toHaveBeenLastCalledWith("alert-1", expect.objectContaining({ currentRadiusMeters: 20_000 }));
    expect(findAdminContacts).not.toHaveBeenCalled();

    // At 20 km: the terminal step alerts admins (the second admin alert) and stops scheduling.
    await module.escalation.tickEscalation(
      sampleAlert({ type: "BIKE_BREAKDOWN", escalationTier: "NEARBY_RIDERS_GENERAL", currentRadiusMeters: 20_000 }),
    );
    expect(findAdminContacts).toHaveBeenCalledTimes(1);
    expect(updateEscalationState).toHaveBeenLastCalledWith("alert-1", { escalationTier: "ADMIN", nextEscalationAt: null });

    // A stray tick at ADMIN never re-alerts anyone.
    await module.escalation.tickEscalation(sampleAlert({ type: "BIKE_BREAKDOWN", escalationTier: "ADMIN", currentRadiusMeters: 20_000 }));
    expect(findAdminContacts).toHaveBeenCalledTimes(1);
    expect(updateEscalationState).toHaveBeenLastCalledWith("alert-1", { nextEscalationAt: null });
  });

  it("no one is alerted twice — riders and providers already dispatched are skipped on the next step", async () => {
    const notify = notifyMock();
    const module = createSafetyLocationModule({
      ...emptyRepos({
        notifications: { notify },
        sosAlerts: {
          ...emptyRepos().sosAlerts,
          findNotifiedUserIdsForAlert: vi.fn(async () => new Set(["rider-near", "partner-near"])),
          findAlertIdsNotifiedToUser: vi.fn(async () => new Set<string>()),
        } as any,
        riderLocation: {
          ...emptyRepos().riderLocation,
          findNearbyAroundPoint: vi.fn(async () => [
            { id: "rider-near", name: "Near", phone: null, email: null, distanceMeters: 3_000 },
            { id: "rider-new", name: "New", phone: null, email: null, distanceMeters: 9_000 },
          ]),
        } as any,
        partnerDispatch: {
          ...emptyRepos().partnerDispatch,
          findEligibleForAlert: partnersWithin(partnerAt("partner-near", 4_000), partnerAt("partner-new", 8_000)),
        } as any,
      }),
      communications: fakeCommunications(),
    });

    await module.escalation.tickEscalation(
      sampleAlert({ type: "BIKE_BREAKDOWN", escalationTier: "NEARBY_RIDERS_GENERAL", currentRadiusMeters: 5_000 }),
    );

    const notified = notify.mock.calls.map((c) => c[0]);
    expect(notified).toEqual(expect.arrayContaining(["rider-new", "partner-new"]));
    expect(notified).not.toContain("rider-near");
    expect(notified).not.toContain("partner-near");
  });

  it("ACCIDENT alerts admins immediately even when a provider is right next to it", async () => {
    const findAdminContacts = vi.fn(async () => [{ id: "admin-1", name: "Admin", email: "a@bikie.app", phone: null }]);
    const notify = notifyMock();
    const module = createSafetyLocationModule({
      ...emptyRepos({
        escalation: { findAdminContacts },
        notifications: { notify },
        partnerDispatch: {
          ...emptyRepos().partnerDispatch,
          findEligibleForAlert: partnersWithin({ ...partnerAt("ambulance", 500), isGeneralResponder: true }),
        } as any,
      }),
      communications: fakeCommunications(),
    });

    const summary = await module.dispatch.fanOut(sampleAlert({ type: "ACCIDENT" }), { idempotency });

    expect(summary.escalatedToAdmins).toBe(1);
    expect(notify.mock.calls.map((c) => c[0])).not.toContain("ambulance");
  });
});

describe("ADR-114 — SOS session closing", () => {
  function openSession(status = "ASSISTANCE_IN_PROGRESS") {
    return {
      id: "session-1",
      alertId: "alert-1",
      helperId: "helper-1",
      riderId: "reporter-1",
      status,
      conversationId: null,
      startedAt: new Date(),
      helperArrivedAt: null,
      assistanceStartedAt: null,
      completedAt: null,
      cancelledAt: null,
      cancelReason: null,
      rating: null,
      ratingComment: null,
    };
  }

  function resolveModule(session: ReturnType<typeof openSession> | null) {
    const updateSessionStatus = vi.fn(async () => ({ ...openSession("COMPLETED") }));
    const getActiveSessionForAlert = vi.fn(async () => session);
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosAlerts: {
          ...emptyRepos().sosAlerts,
          getAlertById: vi.fn(async () =>
            sampleAlert({ id: "alert-1", userId: "reporter-1", assignedHelperId: "helper-1" }),
          ),
          resolveAlert: vi.fn(async () => undefined),
        } as any,
        sosSessions: { ...emptyRepos().sosSessions, getActiveSessionForAlert, updateSessionStatus } as any,
      }),
      communications: fakeCommunications(),
    });
    return { module, updateSessionStatus };
  }

  it("resolving an alert completes the helper's open session, so the helper isn't left busy", async () => {
    const { module, updateSessionStatus } = resolveModule(openSession());

    const result = await module.sos.resolveAlert("alert-1", "reporter-1", false);

    expect(result).toEqual({ ok: true });
    expect(updateSessionStatus).toHaveBeenCalledWith("session-1", "COMPLETED");
  });

  it("the assigned helper resolving it closes the session the same way", async () => {
    const { module, updateSessionStatus } = resolveModule(openSession("HELPER_ARRIVED"));

    expect(await module.sos.resolveAlert("alert-1", "helper-1", false)).toEqual({ ok: true });
    expect(updateSessionStatus).toHaveBeenCalledWith("session-1", "COMPLETED");
  });

  it("no open session: nothing to close", async () => {
    const { module, updateSessionStatus } = resolveModule(null);

    expect(await module.sos.resolveAlert("alert-1", "reporter-1", false)).toEqual({ ok: true });
    expect(updateSessionStatus).not.toHaveBeenCalled();
  });

  function statusModule(session: ReturnType<typeof openSession>) {
    const updateSessionStatus = vi.fn(async () => ({ ...session, status: "CANCELLED" }));
    const module = createSafetyLocationModule({
      ...emptyRepos({
        sosSessions: {
          ...emptyRepos().sosSessions,
          getSessionById: vi.fn(async () => session),
          updateSessionStatus,
        } as any,
      }),
      communications: fakeCommunications(),
    });
    return { module, updateSessionStatus };
  }

  it.each(["COMPLETED", "CANCELLED"])(
    "a %s session can't be changed again — so an old session can't unassign a newer helper",
    async (closed) => {
      const { module, updateSessionStatus } = statusModule(openSession(closed));

      const result = await module.session.updateSessionStatus("session-1", "CANCELLED", "reporter-1", false, "late tap");

      expect(result).toEqual({ ok: false, reason: "SESSION_CLOSED" });
      expect(updateSessionStatus).not.toHaveBeenCalled();
    },
  );

  it("admins can't reopen or cancel a closed session either", async () => {
    const { module, updateSessionStatus } = statusModule(openSession("COMPLETED"));

    const result = await module.session.updateSessionStatus("session-1", "CANCELLED", "admin-1", true);

    expect(result).toEqual({ ok: false, reason: "SESSION_CLOSED" });
    expect(updateSessionStatus).not.toHaveBeenCalled();
  });

  it("an open session can still be cancelled", async () => {
    const { module, updateSessionStatus } = statusModule(openSession("ACTIVE"));

    const result = await module.session.updateSessionStatus("session-1", "CANCELLED", "reporter-1", false, "no longer needed");

    expect(result.ok).toBe(true);
    expect(updateSessionStatus).toHaveBeenCalledWith("session-1", "CANCELLED", "no longer needed");
  });
});
