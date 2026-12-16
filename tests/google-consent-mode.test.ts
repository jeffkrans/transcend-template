import { describe, expect, it, vi } from "vitest";
import { resolveTrackingConsent } from "../consent/consent";
import {
  ANALYTICS_ADVERTISING_SIGNAL_MAPPING,
  createGoogleConsentDefaultScript,
  GOOGLE_CONSENT_DEFAULT_SCRIPT,
  updateGoogleConsentMode,
} from "../consent/google-consent-mode";

function stateFor(purposes: Record<string, boolean>) {
  return resolveTrackingConsent({ confirmed: true, purposes });
}

function defaultsFrom(script: string): Record<string, string> {
  const match = script.match(/"consent", "default", (\{.*\})\);/);
  expect(match).not.toBeNull();
  return JSON.parse(match![1]);
}

describe("Google Consent Mode defaults", () => {
  it("uses the framework-independent default bootstrap", () => {
    expect(GOOGLE_CONSENT_DEFAULT_SCRIPT).toContain("window.dataLayer");
    expect(GOOGLE_CONSENT_DEFAULT_SCRIPT).toContain('"consent", "default"');
    expect(GOOGLE_CONSENT_DEFAULT_SCRIPT).not.toContain("developer_id.");
  });

  it("denies all seven signals by default", () => {
    expect(defaultsFrom(GOOGLE_CONSENT_DEFAULT_SCRIPT)).toEqual({
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
      functionality_storage: "denied",
      personalization_storage: "denied",
      security_storage: "denied",
    });
  });

  it("adds a project-specific developer ID only when provided", () => {
    expect(
      createGoogleConsentDefaultScript({ developerId: "example-id" }),
    ).toContain('window.gtag("set", "developer_id.example-id", true);');
    expect(
      createGoogleConsentDefaultScript({ developerId: "</script>" }),
    ).not.toContain("</script>");
  });

  it("allows individual defaults to be overridden", () => {
    const defaults = defaultsFrom(
      createGoogleConsentDefaultScript({
        defaults: { security_storage: "granted" },
      }),
    );

    expect(defaults.security_storage).toBe("granted");
    expect(defaults.analytics_storage).toBe("denied");
    expect(defaults.ad_storage).toBe("denied");
  });

  it("fails closed for unexpected default values", () => {
    const defaults = defaultsFrom(
      createGoogleConsentDefaultScript({
        defaults: {
          analytics_storage: "yes" as never,
          ad_storage: "GRANTED" as never,
          unknown_signal: "granted",
        } as never,
      }),
    );

    expect(defaults.analytics_storage).toBe("denied");
    expect(defaults.ad_storage).toBe("denied");
    expect(defaults).not.toHaveProperty("unknown_signal");
  });
});

describe("manual Google Consent Mode updates", () => {
  it("grants analytics and denies advertising for the standard mapping", () => {
    const gtag = vi.fn();

    updateGoogleConsentMode(
      { gtag },
      stateFor({ Analytics: true, Advertising: false }),
      ANALYTICS_ADVERTISING_SIGNAL_MAPPING,
    );

    expect(gtag).toHaveBeenCalledWith("consent", "update", {
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
  });

  it("only updates signals that are explicitly mapped", () => {
    const gtag = vi.fn();

    updateGoogleConsentMode(
      { gtag },
      stateFor({ Functional: true, Analytics: true }),
      { functionality_storage: "Functional" },
    );

    expect(gtag).toHaveBeenCalledTimes(1);
    expect(gtag).toHaveBeenCalledWith("consent", "update", {
      functionality_storage: "granted",
    });
  });

  it("supports project-specific purpose names", () => {
    const gtag = vi.fn();

    updateGoogleConsentMode(
      { gtag },
      stateFor({ measurement: true, promotion: false }),
      { analytics_storage: "measurement", ad_storage: "promotion" },
    );

    expect(gtag).toHaveBeenCalledWith("consent", "update", {
      analytics_storage: "granted",
      ad_storage: "denied",
    });
  });

  it("denies a mapped signal when its purpose was not reported", () => {
    const gtag = vi.fn();

    updateGoogleConsentMode({ gtag }, stateFor({ Analytics: true }), {
      analytics_storage: "Analytics",
      ad_storage: "Advertising",
    });

    expect(gtag).toHaveBeenCalledWith("consent", "update", {
      analytics_storage: "granted",
      ad_storage: "denied",
    });
  });

  it("denies everything for unavailable consent", () => {
    const gtag = vi.fn();

    updateGoogleConsentMode(
      { gtag },
      resolveTrackingConsent(undefined),
      ANALYTICS_ADVERTISING_SIGNAL_MAPPING,
    );

    expect(gtag).toHaveBeenCalledWith("consent", "update", {
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
  });

  it("sends nothing when no signals are mapped", () => {
    const gtag = vi.fn();

    updateGoogleConsentMode({ gtag }, stateFor({ Analytics: true }), {});

    expect(gtag).not.toHaveBeenCalled();
  });

  it("does nothing before gtag is available", () => {
    expect(() =>
      updateGoogleConsentMode(
        {},
        stateFor({ Analytics: true, Advertising: true }),
        ANALYTICS_ADVERTISING_SIGNAL_MAPPING,
      ),
    ).not.toThrow();
  });
});
