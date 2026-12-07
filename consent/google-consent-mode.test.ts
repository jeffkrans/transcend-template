import { describe, expect, it, vi } from "vitest";
import {
  GOOGLE_CONSENT_DEFAULT_SCRIPT,
  updateGoogleConsentMode,
} from "./google-consent-mode";

describe("Google Consent Mode", () => {
  it("uses the framework-independent default bootstrap", () => {
    expect(GOOGLE_CONSENT_DEFAULT_SCRIPT).toContain("window.dataLayer");
    expect(GOOGLE_CONSENT_DEFAULT_SCRIPT).toContain('"consent", "default"');
  });

  it("grants analytics and denies advertising", () => {
    const gtag = vi.fn();

    updateGoogleConsentMode(
      { gtag },
      {
        consentLevel: "explicit_analytics_only",
        analyticsGranted: true,
        advertisingGranted: false,
      },
    );

    expect(gtag).toHaveBeenCalledWith("consent", "update", {
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
  });

  it("does nothing before gtag is available", () => {
    expect(() =>
      updateGoogleConsentMode(
        {},
        {
          consentLevel: "implicit",
          analyticsGranted: true,
          advertisingGranted: true,
        },
      ),
    ).not.toThrow();
  });
});
