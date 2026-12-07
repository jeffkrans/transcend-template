import { describe, expect, it } from "vitest";
import {
  validateConsentPurposeMapping,
  validateGtmConfig,
  validateTemplateStartupConfig,
  validateReportedConsentPurposes,
} from "./startup-validation";

describe("startup validation", () => {
  it("rejects blank and duplicate purpose mappings", () => {
    expect(
      validateConsentPurposeMapping({
        analytics: "",
        advertising: "Marketing",
      }),
    ).toContain("Analytics consent purpose mapping is required.");
    expect(
      validateConsentPurposeMapping({
        analytics: "Analytics",
        advertising: "Analytics",
      }),
    ).toContain("Analytics and advertising purpose mappings must be distinct.");
  });

  it("requires GTM preview credentials as a pair", () => {
    expect(validateGtmConfig("GTM-TEST", "preview", undefined)).toContain(
      "GTM preview ID and auth token must be supplied together.",
    );
  });

  it("validates the GTM ID format", () => {
    expect(validateGtmConfig("NOT-A-GTM-ID", undefined, undefined)).toContain(
      "GTM ID must use the GTM-XXXXXX format.",
    );
  });

  it("returns a fail-closed startup result for invalid config", () => {
    expect(
      validateTemplateStartupConfig({
        consentPurposeMapping: {
          analytics: "Analytics",
          advertising: "Analytics",
        },
        gtmId: "bad",
        consentFailurePolicy: "fail_closed",
      }).valid,
    ).toBe(false);
  });

  it("validates reported consent purposes", () => {
    expect(
      validateReportedConsentPurposes(
        { Analytics: true, Advertising: false },
        { analytics: "Analytics", advertising: "Advertising" },
      ),
    ).toEqual([]);
  });

  it("detects purpose names missing from Airgap reports", () => {
    expect(
      validateReportedConsentPurposes(
        { Analytics: true },
        { analytics: "Analytics", advertising: "Advertising" },
      ),
    ).toContain('Airgap purpose "Advertising" was not reported.');
  });

  it("requires the approved fail-closed policy", () => {
    expect(
      validateTemplateStartupConfig({
        consentFailurePolicy: "not_supported" as "fail_closed",
      }).valid,
    ).toBe(false);
  });
});
