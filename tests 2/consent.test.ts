import { describe, expect, it } from "vitest";
import {
  getUnreportedPurposes,
  isPurposeGranted,
  resolveTrackingConsent,
  type AirgapConsent,
} from "../consent/consent";

describe("tracking consent resolution", () => {
  it("fails closed for unavailable or missing consent", () => {
    const unavailable = resolveTrackingConsent(undefined);
    expect(unavailable).toEqual({
      confirmed: false,
      purposes: {},
      raw: undefined,
    });
    expect(isPurposeGranted(unavailable, "Analytics")).toBe(false);

    const empty = resolveTrackingConsent({ confirmed: false, purposes: {} });
    expect(empty.confirmed).toBe(false);
    expect(isPurposeGranted(empty, "Analytics")).toBe(false);
  });

  it("resolves arbitrary purposes without hardcoded names", () => {
    const state = resolveTrackingConsent({
      confirmed: true,
      purposes: { Analytics: true, Functional: true, Advertising: false, measurement: true },
    });

    expect(isPurposeGranted(state, "Analytics")).toBe(true);
    expect(isPurposeGranted(state, "Functional")).toBe(true);
    expect(isPurposeGranted(state, "Advertising")).toBe(false);
    expect(isPurposeGranted(state, "measurement")).toBe(true);
    expect(state.confirmed).toBe(true);
  });

  it("preserves the original Airgap consent, including Auto and confirmed", () => {
    const consent: AirgapConsent = {
      confirmed: false,
      purposes: { Analytics: "Auto", Advertising: true },
    };

    const state = resolveTrackingConsent(consent);

    expect(state.raw).toBe(consent);
    expect(state.raw?.purposes.Analytics).toBe("Auto");
    expect(state.confirmed).toBe(false);
  });

  it("denies Auto by default", () => {
    const state = resolveTrackingConsent({
      confirmed: true,
      purposes: { Analytics: "Auto", Advertising: "Auto" },
    });

    expect(isPurposeGranted(state, "Analytics")).toBe(false);
    expect(isPurposeGranted(state, "Advertising")).toBe(false);
  });

  it("grants Auto only by explicit policy and still honors explicit false", () => {
    const state = resolveTrackingConsent(
      {
        confirmed: true,
        purposes: { Analytics: "Auto", Advertising: false },
      },
      "grant",
    );

    expect(isPurposeGranted(state, "Analytics")).toBe(true);
    expect(isPurposeGranted(state, "Advertising")).toBe(false);
  });

  it("denies purposes Airgap did not report or left undefined", () => {
    const state = resolveTrackingConsent({
      confirmed: true,
      purposes: { Analytics: true, Functional: undefined },
    });

    expect(isPurposeGranted(state, "Advertising")).toBe(false);
    expect(isPurposeGranted(state, "Functional")).toBe(false);
    expect(isPurposeGranted(state, "Analytics")).toBe(true);
  });

  it("does not resolve inherited object properties as purposes", () => {
    const state = resolveTrackingConsent({
      confirmed: true,
      purposes: { Analytics: true },
    });

    expect(isPurposeGranted(state, "constructor")).toBe(false);
    expect(isPurposeGranted(state, "__proto__")).toBe(false);
    expect(isPurposeGranted(state, "toString")).toBe(false);
  });

  it("handles a purpose literally named __proto__ without polluting state", () => {
    const state = resolveTrackingConsent({
      confirmed: true,
      purposes: JSON.parse('{"__proto__": true, "Analytics": true}'),
    });

    expect(isPurposeGranted(state, "__proto__")).toBe(true);
    expect(isPurposeGranted(state, "Analytics")).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("unreported purposes", () => {
  it("lists required purposes that Airgap did not report", () => {
    expect(
      getUnreportedPurposes(
        { confirmed: true, purposes: { Analytics: true } },
        ["Analytics", "Advertising", "Functional"],
      ),
    ).toEqual(["Advertising", "Functional"]);
  });

  it("treats a purpose reported as false as reported", () => {
    expect(
      getUnreportedPurposes(
        { confirmed: true, purposes: { Analytics: false } },
        ["Analytics"],
      ),
    ).toEqual([]);
  });
});
