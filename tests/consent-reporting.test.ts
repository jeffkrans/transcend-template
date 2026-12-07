import { describe, expect, it } from "vitest";
import {
  getConsentIdentifyTraits,
  PREFERENCES_UPDATED_EVENT,
  shouldReportPreferencesUpdated,
} from "../optional/consent-reporting";

describe("consent reporting", () => {
  it("creates consent-level identify traits", () => {
    expect(
      getConsentIdentifyTraits({
        consentLevel: "consent_removed",
        analyticsGranted: false,
        advertisingGranted: false,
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
