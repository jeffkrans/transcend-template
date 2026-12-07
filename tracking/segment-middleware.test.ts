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
});
