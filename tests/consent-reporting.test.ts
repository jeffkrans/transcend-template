import { describe, expect, it } from "vitest";
import {
  CONSENT_LEVELS,
  getConsentIdentifyTraits,
  getConsentLevel,
  getConsentReportingErrors,
  isConsentReportEvent,
  PREFERENCES_UPDATED_EVENT,
  shouldReportPreferencesUpdated,
} from "../optional/consent-reporting";

describe("consent level classification", () => {
  it("is implicit for unavailable or unconfirmed consent", () => {
    expect(getConsentLevel(undefined)).toBe("implicit");
    expect(getConsentLevel({ confirmed: false, purposes: {} })).toBe(
      "implicit",
    );
  });

  it("derives explicit analytics consent", () => {
    expect(
      getConsentLevel({
        confirmed: true,
        purposes: { Analytics: true, Advertising: false },
      }),
    ).toBe("explicit_analytics_only");
  });

  it("derives explicit advertising consent", () => {
    expect(
      getConsentLevel({
        confirmed: true,
        purposes: { Analytics: false, Advertising: true },
      }),
    ).toBe("explicit_marketing_only");
  });

  it("derives explicit consent for both purposes", () => {
    expect(
      getConsentLevel({
        confirmed: true,
        purposes: { Analytics: true, Advertising: true },
      }),
    ).toBe("explicit_both");
  });

  it("derives consent_removed when both purposes are false", () => {
    expect(
      getConsentLevel({
        confirmed: true,
        purposes: { Analytics: false, Advertising: false },
      }),
    ).toBe("consent_removed");
  });

  it("treats Auto and missing purposes as implicit", () => {
    expect(
      getConsentLevel({
        confirmed: true,
        purposes: { Analytics: "Auto", Advertising: true },
      }),
    ).toBe("implicit");
    expect(
      getConsentLevel({ confirmed: true, purposes: { Analytics: true } }),
    ).toBe("implicit");
  });

  it("supports project-specific purpose names", () => {
    expect(
      getConsentLevel(
        {
          confirmed: true,
          purposes: { measurement: true, promotion: false },
        },
        { analytics: "measurement", advertising: "promotion" },
      ),
    ).toBe("explicit_analytics_only");
  });
});

describe("consent reporting", () => {
  it("creates consent-level identify traits", () => {
    expect(
      getConsentIdentifyTraits({
        confirmed: true,
        purposes: { Analytics: false, Advertising: false },
      }),
    ).toEqual({ consent_level: "consent_removed" });
  });

  it("reports preference updates only for confirmed live changes", () => {
    expect(
      shouldReportPreferencesUpdated(
        { confirmed: true, purposes: { Analytics: true } },
        true,
      ),
    ).toBe(true);

    expect(
      shouldReportPreferencesUpdated(
        { confirmed: true, purposes: { Analytics: true } },
        false,
      ),
    ).toBe(false);
  });

  it("exposes the preferences-updated event name", () => {
    expect(PREFERENCES_UPDATED_EVENT).toBe("preferences_updated");
  });
});

describe("consent report event validation", () => {
  it("accepts a consent_level identify for every known level", () => {
    for (const level of CONSENT_LEVELS) {
      expect(
        isConsentReportEvent({
          type: "identify",
          traits: { consent_level: level },
        }),
      ).toBe(true);
    }
  });

  it("accepts a bare preferences_updated track", () => {
    expect(
      isConsentReportEvent({ type: "track", event: PREFERENCES_UPDATED_EVENT }),
    ).toBe(true);
  });

  it("rejects unknown levels, extra traits, extra properties and other events", () => {
    expect(
      isConsentReportEvent({
        type: "identify",
        traits: { consent_level: "unknown_level" },
      }),
    ).toBe(false);
    expect(
      isConsentReportEvent({
        type: "identify",
        traits: { consent_level: "implicit", email: "person@example.com" },
      }),
    ).toBe(false);
    expect(
      isConsentReportEvent({
        type: "track",
        event: PREFERENCES_UPDATED_EVENT,
        properties: { source: "preference-center" },
      }),
    ).toBe(false);
    expect(isConsentReportEvent({ type: "track", event: "button_clicked" })).toBe(
      false,
    );
    expect(isConsentReportEvent({ type: "page" })).toBe(false);
  });
});

describe("consent reporting policy validation", () => {
  it("accepts the default and a custom distinct mapping", () => {
    expect(getConsentReportingErrors({})).toEqual([]);
    expect(
      getConsentReportingErrors({
        purposeMapping: { analytics: "measurement", advertising: "promotion" },
      }),
    ).toEqual([]);
  });

  it("rejects identical or empty purpose names", () => {
    expect(
      getConsentReportingErrors({
        purposeMapping: { analytics: "same", advertising: "same" },
      }),
    ).toEqual(["Analytics and advertising purpose mappings must be distinct."]);
    expect(
      getConsentReportingErrors({
        purposeMapping: { analytics: " ", advertising: "" },
      }),
    ).toEqual([
      "Analytics consent purpose mapping is required.",
      "Advertising consent purpose mapping is required.",
    ]);
  });
});
