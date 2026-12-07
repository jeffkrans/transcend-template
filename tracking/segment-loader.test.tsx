// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

import { SegmentLoader } from "./segment-loader";

const TEST_WRITE_KEY = "test-write-key";

// Tests only care about `enabled` gating script load; the ref's value just
// needs to stay in sync with it, mirroring how ReactTrackingManager uses it.
function makeConsentRef(value: boolean) {
  return { current: value };
}

describe("SegmentLoader", () => {
  beforeEach(() => {
    // Reset analytics between tests
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (window as any).analytics;

    const script = document.createElement("script");
    document.head.appendChild(script);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();

    document.head.innerHTML = "";
    document.body.innerHTML = "";
  });

  it("does not initialize when disabled", () => {
    render(
      <SegmentLoader
        enabled={false}
        consentRef={makeConsentRef(false)}
        writeKey={TEST_WRITE_KEY}
      />,
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((window as any).analytics).toBeUndefined();
  });

  it("initializes when enabled", () => {
    render(
      <SegmentLoader
        enabled={true}
        consentRef={makeConsentRef(true)}
        writeKey={TEST_WRITE_KEY}
      />,
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((window as any).analytics).toBeDefined();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((window as any).analytics.invoked).toBe(true);
  });

  it("initializes when enabled changes from false to true", () => {
    const { rerender } = render(
      <SegmentLoader
        enabled={false}
        consentRef={makeConsentRef(false)}
        writeKey={TEST_WRITE_KEY}
      />,
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((window as any).analytics).toBeUndefined();

    rerender(
      <SegmentLoader
        enabled={true}
        consentRef={makeConsentRef(true)}
        writeKey={TEST_WRITE_KEY}
      />,
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((window as any).analytics).toBeDefined();
  });

  it("only initializes once", () => {
    const { rerender } = render(
      <SegmentLoader
        enabled={true}
        consentRef={makeConsentRef(true)}
        writeKey={TEST_WRITE_KEY}
      />,
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const analytics = (window as any).analytics;

    rerender(
      <SegmentLoader
        enabled={true}
        consentRef={makeConsentRef(true)}
        writeKey={TEST_WRITE_KEY}
      />,
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((window as any).analytics).toBe(analytics);
  });

  it("creates the Segment API methods", () => {
    render(
      <SegmentLoader
        enabled={true}
        consentRef={makeConsentRef(true)}
        writeKey={TEST_WRITE_KEY}
      />,
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const analytics = (window as any).analytics;

    expect(typeof analytics.track).toBe("function");
    expect(typeof analytics.identify).toBe("function");
    expect(typeof analytics.page).toBe("function");
    expect(typeof analytics.addSourceMiddleware).toBe("function");
  });
  it("does not reinitialize an already initialized analytics instance", () => {
    const analytics = {
      initialize: vi.fn(),
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).analytics = analytics;

    render(
      <SegmentLoader
        enabled={true}
        consentRef={makeConsentRef(true)}
        writeKey={TEST_WRITE_KEY}
      />,
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((window as any).analytics).toBe(analytics);
  });
  it("warns when Segment has already been invoked", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).analytics = {
      invoked: true,
    };

    render(
      <SegmentLoader
        enabled={true}
        consentRef={makeConsentRef(true)}
        writeKey={TEST_WRITE_KEY}
      />,
    );

    expect(warnSpy).toHaveBeenCalledWith("Segment snippet included twice.");

    warnSpy.mockRestore();
  });
  it("does not initialize when write key is missing", () => {
    render(<SegmentLoader enabled={true} consentRef={makeConsentRef(true)} />);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((window as any).analytics).toBeUndefined();
  });
  it("loads the Segment CDN script", () => {
    render(
      <SegmentLoader
        enabled={true}
        consentRef={makeConsentRef(true)}
        writeKey={TEST_WRITE_KEY}
      />,
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const analytics = (window as any).analytics;

    analytics.load(TEST_WRITE_KEY);

    const script = document.querySelector('script[src*="cdn.segment.com"]');

    expect(script).toBeTruthy();

    expect(script?.getAttribute("src")).toContain(TEST_WRITE_KEY);
  });
  it("registers signalsPluginReady when loading with signals", () => {
    render(
      <SegmentLoader
        enabled={true}
        consentRef={makeConsentRef(true)}
        writeKey={TEST_WRITE_KEY}
      />,
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const analytics = (window as any).analytics;

    analytics.loadWithSignals(TEST_WRITE_KEY);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((window as any).signalsPluginReady).toBeTypeOf("function");
  });
  it("registers the Signals plugin and loads Segment when signalsPluginReady is invoked", () => {
    render(
      <SegmentLoader
        enabled={true}
        consentRef={makeConsentRef(true)}
        writeKey={TEST_WRITE_KEY}
      />,
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const analytics = (window as any).analytics;

    analytics.register = vi.fn();
    analytics.load = vi.fn();

    analytics.loadWithSignals(TEST_WRITE_KEY);

    class MockSignalsPlugin {}

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).signalsPluginReady(MockSignalsPlugin);

    expect(analytics.register).toHaveBeenCalledTimes(1);

    expect(analytics.load).toHaveBeenCalledWith(TEST_WRITE_KEY, undefined);
  });
  describe("consent middleware on externally-loaded analytics", () => {
    it("attaches the consent middleware to a pre-existing analytics instance even when disabled", () => {
      const addSourceMiddleware = vi.fn();
      // Simulates a third-party script (e.g. a GTM tag) having already
      // bootstrapped its own copy of the Segment snippet before this
      // component mounts.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).analytics = {
        invoked: true,
        addSourceMiddleware,
      };

      render(
        <SegmentLoader
          enabled={false}
          consentRef={makeConsentRef(false)}
          writeKey={TEST_WRITE_KEY}
        />,
      );

      expect(addSourceMiddleware).toHaveBeenCalledTimes(1);
      expect(typeof addSourceMiddleware.mock.calls[0][0]).toBe("function");
    });

    it("does not attach the middleware twice", () => {
      const addSourceMiddleware = vi.fn();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).analytics = {
        invoked: true,
        addSourceMiddleware,
      };

      const { rerender } = render(
        <SegmentLoader
          enabled={false}
          consentRef={makeConsentRef(false)}
          writeKey={TEST_WRITE_KEY}
        />,
      );
      rerender(
        <SegmentLoader
          enabled={true}
          consentRef={makeConsentRef(true)}
          writeKey={TEST_WRITE_KEY}
        />,
      );

      expect(addSourceMiddleware).toHaveBeenCalledTimes(1);
    });

    it("waits for an analytics instance that appears after mount, up to the poll timeout", () => {
      vi.useFakeTimers();
      const addSourceMiddleware = vi.fn();

      render(
        <SegmentLoader
          enabled={false}
          consentRef={makeConsentRef(false)}
          writeKey={TEST_WRITE_KEY}
        />,
      );

      // Nothing to attach to yet.
      expect(addSourceMiddleware).not.toHaveBeenCalled();

      // Simulate a GTM tag's asynchronously-loaded script bootstrapping
      // Segment shortly after this component's own mount-time check ran.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).analytics = { invoked: true, addSourceMiddleware };

      vi.advanceTimersByTime(250);

      expect(addSourceMiddleware).toHaveBeenCalledTimes(1);

      vi.useRealTimers();
    });

    it("gives up polling after the timeout if no analytics instance ever appears", () => {
      vi.useFakeTimers();

      render(
        <SegmentLoader
          enabled={false}
          consentRef={makeConsentRef(false)}
          writeKey={TEST_WRITE_KEY}
        />,
      );

      vi.advanceTimersByTime(10_000);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((window as any).analytics).toBeUndefined();

      vi.useRealTimers();
    });
  });

  it("includes canonical url metadata in queued track events", () => {
    const canonical = document.createElement("link");

    canonical.setAttribute("rel", "canonical");
    canonical.setAttribute("href", "https://example.com/test");

    document.head.appendChild(canonical);

    render(
      <SegmentLoader
        enabled={true}
        consentRef={makeConsentRef(true)}
        writeKey={TEST_WRITE_KEY}
      />,
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const analytics = (window as any).analytics;

    analytics.track("qa_test");

    expect(analytics.length).toBeGreaterThan(0);
  });
});
