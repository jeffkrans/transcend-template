import { describe, expect, it } from "vitest";
import { resolveProviderConsentState } from "./provider-registry";

describe("resolveProviderConsentState", () => {
  it("maps analytics and advertising consent independently", () => {
    expect(
      resolveProviderConsentState(
        {
          consentLevel: "explicit_analytics_only",
          analyticsGranted: true,
          advertisingGranted: false,
        },
        {
          segment: "analytics",
          gtm: "advertising",
        },
      ),
    ).toEqual({ segment: true, gtm: false });
  });

  it("supports custom provider registries", () => {
    expect(
      resolveProviderConsentState(
        {
          consentLevel: "explicit_marketing_only",
          analyticsGranted: false,
          advertisingGranted: true,
        },
        {
          measurement: "analytics",
          marketing: "advertising",
        },
      ),
    ).toEqual({ measurement: false, marketing: true });
  });
});
