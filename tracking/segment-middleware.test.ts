import { describe, expect, it, vi } from "vitest";

import { segmentConsentMiddleware } from "./segment-middleware";

describe("segmentConsentMiddleware", () => {
  it("blocks events when consent is false", () => {
    const next = vi.fn();

    const middleware = segmentConsentMiddleware({
      current: false,
    } as React.RefObject<boolean>);

    middleware({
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

    const middleware = segmentConsentMiddleware({
      current: true,
    } as React.RefObject<boolean>);

    middleware({
      payload,
      next,
    });

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(payload);
  });

  it("allows the consent-level identify call through even when consent is false", () => {
    const next = vi.fn();

    const payload = {
      obj: { type: "identify", traits: { consent_level: "consent_removed" } },
    };

    const middleware = segmentConsentMiddleware({
      current: false,
    } as React.RefObject<boolean>);

    middleware({ payload, next });

    expect(next).toHaveBeenCalledWith(payload);
  });

  it("allows the preferences_updated track call through even when consent is false", () => {
    const next = vi.fn();

    const payload = {
      obj: { type: "track", event: "preferences_updated" },
    };

    const middleware = segmentConsentMiddleware({
      current: false,
    } as React.RefObject<boolean>);

    middleware({ payload, next });

    expect(next).toHaveBeenCalledWith(payload);
  });

  it("blocks an unrelated identify call when consent is false", () => {
    const next = vi.fn();

    const payload = {
      obj: { type: "identify", traits: { email: "test@example.com" } },
    };

    const middleware = segmentConsentMiddleware({
      current: false,
    } as React.RefObject<boolean>);

    middleware({ payload, next });

    expect(next).not.toHaveBeenCalled();
  });

  it("blocks an unrelated track call when consent is false", () => {
    const next = vi.fn();

    const payload = {
      obj: { type: "track", event: "button_clicked" },
    };

    const middleware = segmentConsentMiddleware({
      current: false,
    } as React.RefObject<boolean>);

    middleware({ payload, next });

    expect(next).not.toHaveBeenCalled();
  });

  it("blocks identify calls with consent_level plus extra traits", () => {
    const next = vi.fn();
    const payload = {
      obj: {
        type: "identify",
        traits: {
          consent_level: "consent_removed",
          email: "person@example.com",
        },
      },
    };

    segmentConsentMiddleware({ current: false } as React.RefObject<boolean>)({
      payload,
      next,
    });

    expect(next).not.toHaveBeenCalled();
  });

  it("blocks preferences_updated tracks with extra properties", () => {
    const next = vi.fn();
    const payload = {
      obj: {
        type: "track",
        event: "preferences_updated",
        properties: { source: "preference-center" },
      },
    };

    segmentConsentMiddleware({ current: false } as React.RefObject<boolean>)({
      payload,
      next,
    });

    expect(next).not.toHaveBeenCalled();
  });

  it("blocks an unknown consent-level value", () => {
    const next = vi.fn();
    segmentConsentMiddleware({ current: false } as React.RefObject<boolean>)({
      payload: {
        obj: { type: "identify", traits: { consent_level: "unknown_level" } },
      },
      next,
    });

    expect(next).not.toHaveBeenCalled();
  });
});
