import { describe, expect, it } from "vitest";
import {
  getConsentLevel,
  isAdvertisingConsentGranted,
  isAnalyticsConsentGranted,
  resolveTrackingConsent,
} from "./analytics-consent";

describe("tracking consent resolution", () => {
  it("treats unavailable consent as implicit and enabled", () => {
    expect(resolveTrackingConsent(undefined)).toEqual({
      consentLevel: "implicit",
      analyticsGranted: true,
      advertisingGranted: true,
    });
  });

  it("derives explicit analytics consent", () => {
    const consent = {
      confirmed: true,
      purposes: { Analytics: true, Advertising: false },
    };

    expect(getConsentLevel(consent)).toBe("explicit_analytics_only");
    expect(isAnalyticsConsentGranted(consent)).toBe(true);
    expect(isAdvertisingConsentGranted(consent)).toBe(false);
  });

  it("derives explicit advertising consent", () => {
    const consent = {
      confirmed: true,
      purposes: { Analytics: false, Advertising: true },
    };

    expect(getConsentLevel(consent)).toBe("explicit_marketing_only");
  });

  it("derives explicit consent for both purposes", () => {
    const consent = {
      confirmed: true,
      purposes: { Analytics: true, Advertising: true },
    };

    expect(getConsentLevel(consent)).toBe("explicit_both");
  });

  it("treats Auto as implicit", () => {
    expect(
      getConsentLevel({
        confirmed: true,
        purposes: { Analytics: "Auto", Advertising: true },
      }),
    ).toBe("implicit");
  });

  it("derives consent_removed when both purposes are false", () => {
    const consent = {
      confirmed: true,
      purposes: { Analytics: false, Advertising: false },
    };

    expect(resolveTrackingConsent(consent)).toEqual({
      consentLevel: "consent_removed",
      analyticsGranted: false,
      advertisingGranted: false,
    });
  });

  it("supports project-specific consent purpose names", () => {
    const consent = {
      confirmed: true,
      purposes: { measurement: true, promotion: false },
    };

    expect(
      resolveTrackingConsent(consent, {
        analytics: "measurement",
        advertising: "promotion",
      }),
    ).toEqual({
      consentLevel: "explicit_analytics_only",
      analyticsGranted: true,
      advertisingGranted: false,
    });
  });
});
