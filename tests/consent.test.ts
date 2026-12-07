import { describe, expect, it } from "vitest";
import {
  getConsentLevel,
  isAdvertisingConsentGranted,
  isAnalyticsConsentGranted,
  resolveTrackingConsent,
} from "../consent/consent";

describe("tracking consent resolution", () => {
  it("fails closed for unavailable or missing consent", () => {
    expect(resolveTrackingConsent(undefined)).toEqual({
      consentLevel: "implicit",
      analyticsGranted: false,
      advertisingGranted: false,
    });

    expect(resolveTrackingConsent({ confirmed: false, purposes: {} })).toEqual({
      consentLevel: "implicit",
      analyticsGranted: false,
      advertisingGranted: false,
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

  it("denies Auto by default while keeping the consent level implicit", () => {
    const consent = {
      confirmed: true,
      purposes: { Analytics: "Auto" as const, Advertising: "Auto" as const },
    };

    expect(getConsentLevel(consent)).toBe("implicit");
    expect(resolveTrackingConsent(consent)).toEqual({
      consentLevel: "implicit",
      analyticsGranted: false,
      advertisingGranted: false,
    });
  });

  it("can grant Auto by explicit policy while honoring explicit false", () => {
    const consent = {
      confirmed: true,
      purposes: { Analytics: "Auto" as const, Advertising: false },
    };

    expect(resolveTrackingConsent(consent, undefined, "grant")).toEqual({
      consentLevel: "implicit",
      analyticsGranted: true,
      advertisingGranted: false,
    });
  });

  it("denies Auto by default and supports an explicit grant policy", () => {
    const consent = {
      confirmed: true,
      purposes: { Analytics: "Auto" as const, Advertising: "Auto" as const },
    };

    expect(resolveTrackingConsent(consent).analyticsGranted).toBe(false);
    expect(resolveTrackingConsent(consent, undefined, "grant")).toEqual({
      consentLevel: "implicit",
      analyticsGranted: true,
      advertisingGranted: true,
    });
  });

  it("fails closed when required purpose names are missing", () => {
    expect(resolveTrackingConsent({ confirmed: true, purposes: {} })).toEqual({
      consentLevel: "implicit",
      analyticsGranted: false,
      advertisingGranted: false,
    });

    expect(
      resolveTrackingConsent({
        confirmed: true,
        purposes: { Analytics: true },
      }),
    ).toEqual({
      consentLevel: "implicit",
      analyticsGranted: true,
      advertisingGranted: false,
    });
  });
});
