import { describe, expect, it, vi } from "vitest";

import { isConsentReportEvent } from "../optional/consent-reporting";
import { segmentConsentMiddleware } from "../tracking/segment-middleware";

describe("segmentConsentMiddleware", () => {
  it("blocks events when consent is false", () => {
    const next = vi.fn();

    segmentConsentMiddleware({ current: false })({
      payload: {
        obj: { type: "track", event: "qa_test" },
      },
      next,
    });

    expect(next).not.toHaveBeenCalled();
  });

  it("allows events when consent is true", () => {
    const next = vi.fn();
    const payload = {
      obj: { type: "track", event: "qa_test" },
    };

    segmentConsentMiddleware({ current: true })({
      payload,
      next,
    });

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(payload);
  });

  it("blocks consent reports by default when consent is false", () => {
    const next = vi.fn();

    segmentConsentMiddleware({ current: false })({
      payload: {
        obj: { type: "identify", traits: { consent_level: "consent_removed" } },
      },
      next,
    });

    expect(next).not.toHaveBeenCalled();
  });

  it("has no event exceptions unless a policy is supplied", () => {
    const next = vi.fn();
    const middleware = segmentConsentMiddleware({ current: false });

    middleware({
      payload: { obj: { type: "track", event: "preferences_updated" } },
      next,
    });

    expect(next).not.toHaveBeenCalled();
  });

  it("consults a custom exception policy only while consent is denied", () => {
    const allowEvent = vi.fn(() => false);
    const next = vi.fn();
    const payload = { obj: { type: "track", event: "qa_test" } };

    segmentConsentMiddleware({ current: true }, allowEvent)({ payload, next });
    expect(allowEvent).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);

    next.mockClear();
    segmentConsentMiddleware({ current: false }, allowEvent)({ payload, next });
    expect(allowEvent).toHaveBeenCalledWith(payload.obj);
    expect(next).not.toHaveBeenCalled();
  });

  it("allows consent reports through when explicitly enabled", () => {
    const next = vi.fn();
    const payload = {
      obj: { type: "identify", traits: { consent_level: "consent_removed" } },
    };

    segmentConsentMiddleware({ current: false }, isConsentReportEvent)({ payload, next });

    expect(next).toHaveBeenCalledWith(payload);
  });

  it("allows the preferences_updated event when reporting is enabled", () => {
    const next = vi.fn();
    const payload = {
      obj: { type: "track", event: "preferences_updated" },
    };

    segmentConsentMiddleware({ current: false }, isConsentReportEvent)({ payload, next });

    expect(next).toHaveBeenCalledWith(payload);
  });

  it("blocks unrelated identify and track calls when consent is false", () => {
    const next = vi.fn();
    const middleware = segmentConsentMiddleware({ current: false });

    middleware({
      payload: {
        obj: { type: "identify", traits: { email: "test@example.com" } },
      },
      next,
    });
    middleware({
      payload: {
        obj: { type: "track", event: "button_clicked" },
      },
      next,
    });

    expect(next).not.toHaveBeenCalled();
  });

  it("blocks malformed consent reports when reporting is enabled", () => {
    const next = vi.fn();
    const middleware = segmentConsentMiddleware({ current: false }, isConsentReportEvent);

    middleware({
      payload: {
        obj: {
          type: "identify",
          traits: {
            consent_level: "consent_removed",
            email: "person@example.com",
          },
        },
      },
      next,
    });
    middleware({
      payload: {
        obj: {
          type: "track",
          event: "preferences_updated",
          properties: { source: "preference-center" },
        },
      },
      next,
    });
    middleware({
      payload: {
        obj: { type: "identify", traits: { consent_level: "unknown_level" } },
      },
      next,
    });

    expect(next).not.toHaveBeenCalled();
  });
});
