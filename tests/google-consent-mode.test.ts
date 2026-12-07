import { describe, expect, it, vi } from "vitest";
import {
  createGoogleConsentDefaultScript,
  GOOGLE_CONSENT_DEFAULT_SCRIPT,
  updateGoogleConsentMode,
} from "../consent/google-consent-mode";

describe("Google Consent Mode", () => {
  it("uses the framework-independent default bootstrap", () => {
    expect(GOOGLE_CONSENT_DEFAULT_SCRIPT).toContain("window.dataLayer");
    expect(GOOGLE_CONSENT_DEFAULT_SCRIPT).toContain('"consent", "default"');
    expect(GOOGLE_CONSENT_DEFAULT_SCRIPT).not.toContain("developer_id.");
  });

  it("adds a project-specific developer ID only when provided", () => {
    expect(createGoogleConsentDefaultScript("example-id")).toContain(
      'window.gtag("set", "developer_id.example-id", true);',
    );
    expect(createGoogleConsentDefaultScript("</script>")).not.toContain(
      "</script>",
    );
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
