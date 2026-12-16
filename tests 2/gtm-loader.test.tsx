// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

import { GtmLoader } from "../tracking/gtm-loader";

const GTM_PROPS = {
  gtmId: "GTM-TEST",
  previewId: "preview",
  authToken: "token",
};

describe("GtmLoader", () => {
  beforeEach(() => {
    window.dataLayer = [];

    const script = document.createElement("script");
    document.head.appendChild(script);
  });

  afterEach(() => {
    cleanup();

    document.head.innerHTML = "";
    document.body.innerHTML = "";
  });

  it("does not initialize GTM when disabled", () => {
    render(<GtmLoader enabled={false} {...GTM_PROPS} />);

    expect(window.dataLayer).toHaveLength(0);
  });

  it("pushes a gtm.js event when enabled", () => {
    render(<GtmLoader enabled={true} {...GTM_PROPS} />);

    expect(window.dataLayer).toHaveLength(1);

    expect(window.dataLayer[0]).toMatchObject({
      event: "gtm.js",
    });
  });

  it("injects the GTM script when enabled", () => {
    render(<GtmLoader enabled={true} {...GTM_PROPS} />);

    const script = document.querySelector(
      'script[src*="googletagmanager.com/gtm.js"]',
    );

    expect(script).toBeTruthy();

    expect(script?.getAttribute("src")).toContain("GTM-TEST");
  });

  it("does not initialize GTM when required props are missing", () => {
    render(<GtmLoader enabled={true} />);

    expect(window.dataLayer).toHaveLength(0);
  });

  it("initializes GTM with only a gtmId, as in production", () => {
    render(<GtmLoader enabled={true} gtmId="GTM-TEST" />);

    expect(window.dataLayer).toHaveLength(1);

    const script = document.querySelector(
      'script[src*="googletagmanager.com/gtm.js"]',
    );

    expect(script?.getAttribute("src")).toBe(
      "https://www.googletagmanager.com/gtm.js?id=GTM-TEST",
    );
  });

  it("omits gtm_auth/gtm_preview from the script src when not provided", () => {
    render(<GtmLoader enabled={true} gtmId="GTM-TEST" />);

    const script = document.querySelector(
      'script[src*="googletagmanager.com/gtm.js"]',
    );

    expect(script?.getAttribute("src")).not.toContain("gtm_auth");
    expect(script?.getAttribute("src")).not.toContain("gtm_preview");
  });

  it("includes gtm_auth/gtm_preview when both are provided", () => {
    render(<GtmLoader enabled={true} {...GTM_PROPS} />);

    const script = document.querySelector(
      'script[src*="googletagmanager.com/gtm.js"]',
    );

    expect(script?.getAttribute("src")).toContain("gtm_auth=token");
    expect(script?.getAttribute("src")).toContain("gtm_preview=preview");
  });

  it("URL-encodes preview credentials", () => {
    render(
      <GtmLoader
        enabled={true}
        gtmId="GTM-TEST"
        previewId="env-1&x=y"
        authToken="a b#c"
      />,
    );

    const src = document
      .querySelector('script[src*="googletagmanager.com/gtm.js"]')
      ?.getAttribute("src");

    expect(src).toContain("gtm_auth=a%20b%23c");
    expect(src).toContain("gtm_preview=env-1%26x%3Dy");
    expect(src).not.toContain("&x=y");
  });

  it("logs when the GTM script fails to load", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    render(<GtmLoader enabled={true} gtmId="GTM-TEST" />);

    document
      .querySelector('script[src*="googletagmanager.com/gtm.js"]')
      ?.dispatchEvent(new Event("error"));

    expect(errorSpy).toHaveBeenCalledWith(
      "[Consent template] Failed to load GTM container GTM-TEST.",
    );
    errorSpy.mockRestore();
  });

  it("initializes only once", () => {
    const { rerender } = render(<GtmLoader enabled={true} {...GTM_PROPS} />);

    const initialEvents = window.dataLayer.length;

    rerender(<GtmLoader enabled={true} {...GTM_PROPS} />);

    expect(window.dataLayer).toHaveLength(initialEvents);

    const scripts = document.querySelectorAll(
      'script[src*="googletagmanager.com/gtm.js"]',
    );

    expect(scripts).toHaveLength(1);
  });

  it("does not initialize the same GTM container again after remount", () => {
    const firstRender = render(<GtmLoader enabled={true} {...GTM_PROPS} />);
    firstRender.unmount();
    render(<GtmLoader enabled={true} {...GTM_PROPS} />);

    expect(window.dataLayer).toHaveLength(1);
    expect(
      document.querySelectorAll(
        'script[data-consent-template-gtm-id="GTM-TEST"]',
      ),
    ).toHaveLength(1);
  });

  it("initializes GTM when enabled changes from false to true", () => {
    const { rerender } = render(<GtmLoader enabled={false} {...GTM_PROPS} />);

    expect(window.dataLayer).toHaveLength(0);

    rerender(<GtmLoader enabled={true} {...GTM_PROPS} />);

    expect(window.dataLayer).toHaveLength(1);

    expect(window.dataLayer[0]).toMatchObject({
      event: "gtm.js",
    });
  });
  it("creates a dataLayer when one does not already exist", () => {
    // @ts-expect-error test setup
    delete window.dataLayer;

    render(<GtmLoader enabled={true} {...GTM_PROPS} />);

    expect(window.dataLayer).toBeDefined();
    expect(Array.isArray(window.dataLayer)).toBe(true);
  });
  it("appends GTM to the document head when no script element exists", () => {
    document.head.innerHTML = "";
    render(<GtmLoader enabled={true} gtmId="GTM-TEST" />);

    const script = document.querySelector(
      'script[src*="googletagmanager.com/gtm.js"]',
    );

    expect(script?.parentElement).toBe(document.head);
  });

  it("fails closed for incomplete preview credentials", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    render(<GtmLoader enabled={true} gtmId="GTM-TEST" previewId="preview" />);

    expect(window.dataLayer).toHaveLength(0);
    expect(
      document.querySelector('script[src*="googletagmanager.com/gtm.js"]'),
    ).toBeNull();
    expect(errorSpy).toHaveBeenCalled();

    errorSpy.mockRestore();
  });

  it("fails closed for an invalid GTM ID", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    render(<GtmLoader enabled={true} gtmId="invalid" />);

    expect(window.dataLayer).toHaveLength(0);
    expect(
      document.querySelector('script[src*="googletagmanager.com/gtm.js"]'),
    ).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith(
      "[Consent template] GTM ID must use the GTM-XXXXXX format.",
    );

    errorSpy.mockRestore();
  });
});
