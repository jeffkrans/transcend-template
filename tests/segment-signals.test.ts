// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { loadSegmentSignals } from "../optional/segment-signals";

describe("loadSegmentSignals", () => {
  afterEach(() => {
    document.head.innerHTML = "";
  });

  it("loads the configured plugin and registers its instance when ready", () => {
    const firstScript = document.createElement("script");
    document.head.appendChild(firstScript);
    const register = vi.fn();
    const onReady = vi.fn();
    const onError = vi.fn();
    const target: {
      signalsPluginReady?: (Plugin: new () => unknown) => void;
    } = {};

    loadSegmentSignals(
      target,
      register,
      "https://example.com/signals.js",
      onReady,
      onError,
      firstScript,
    );

    const signalsScript = document.querySelector(
      'script[src="https://example.com/signals.js"]',
    );
    expect(signalsScript?.nextSibling).toBe(firstScript);

    class SignalsPlugin {}
    target.signalsPluginReady?.(SignalsPlugin);

    expect(register).toHaveBeenCalledWith(expect.any(SignalsPlugin));
    expect(onReady).toHaveBeenCalledOnce();
    expect(onError).not.toHaveBeenCalled();
  });

  it("reports a script load that never signals plugin readiness", () => {
    const onReady = vi.fn();
    const onError = vi.fn();
    const target: {
      signalsPluginReady?: (Plugin: new () => unknown) => void;
    } = {};

    loadSegmentSignals(
      target,
      vi.fn(),
      "https://example.com/signals.js",
      onReady,
      onError,
    );

    document
      .querySelector('script[src="https://example.com/signals.js"]')
      ?.dispatchEvent(new Event("load"));

    expect(onReady).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "Segment Signals loaded without invoking signalsPluginReady.",
      }),
    );
  });
});
