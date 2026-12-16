import { isPurposeGranted, type TrackingConsentState } from "./consent";

// Prefer Airgap's native Google Consent Mode integration. Everything below is
// for applications that load Google Consent Mode defaults themselves or have a
// documented requirement that the native integration does not satisfy. Do not
// let Airgap and application code both update the same signals.

export type GoogleConsentSignal =
  | "analytics_storage"
  | "ad_storage"
  | "ad_user_data"
  | "ad_personalization"
  | "functionality_storage"
  | "personalization_storage"
  | "security_storage";

export type GoogleConsentValue = "granted" | "denied";

// Maps each Google signal to the Airgap purpose that controls it. Signals that
// are not listed are never updated.
export type GoogleConsentSignalMapping = Partial<
  Record<GoogleConsentSignal, string>
>;

// Equivalent to the mapping used by the original Global X implementation.
export const ANALYTICS_ADVERTISING_SIGNAL_MAPPING: GoogleConsentSignalMapping =
  {
    analytics_storage: "Analytics",
    ad_storage: "Advertising",
    ad_user_data: "Advertising",
    ad_personalization: "Advertising",
  };

export type GoogleConsentCommand = (
  command: string,
  action: string,
  params: Record<string, string>,
) => void;

export type GoogleConsentWindow = {
  gtag?: GoogleConsentCommand;
};

declare global {
  interface Window {
    gtag?: GoogleConsentCommand;
  }
}

const GOOGLE_CONSENT_SIGNALS: readonly GoogleConsentSignal[] = [
  "analytics_storage",
  "ad_storage",
  "ad_user_data",
  "ad_personalization",
  "functionality_storage",
  "personalization_storage",
  "security_storage",
];

export type GoogleConsentDefaultOptions = {
  developerId?: string;
  // Overrides individual default values. Signals left out stay "denied".
  defaults?: Partial<Record<GoogleConsentSignal, GoogleConsentValue>>;
};

function toInlineJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export function createGoogleConsentDefaultScript(
  options: GoogleConsentDefaultOptions = {},
): string {
  const { developerId, defaults = {} } = options;

  let developerIdCommand = "";
  if (developerId) {
    developerIdCommand = `window.gtag("set", ${toInlineJson(
      `developer_id.${developerId}`,
    )}, true);`;
  }

  // Fail closed: anything other than an explicit "granted" is denied.
  const resolvedDefaults = Object.fromEntries(
    GOOGLE_CONSENT_SIGNALS.map((signal) => [
      signal,
      defaults[signal] === "granted" ? "granted" : "denied",
    ]),
  );

  return `
  window.dataLayer = window.dataLayer || [];

  window.gtag = function gtag() {
    window.dataLayer.push(arguments);
  };

  ${developerIdCommand}

  window.gtag("consent", "default", ${toInlineJson(resolvedDefaults)});
`;
}

export const GOOGLE_CONSENT_DEFAULT_SCRIPT =
  createGoogleConsentDefaultScript();

export function updateGoogleConsentMode(
  target: GoogleConsentWindow,
  state: TrackingConsentState,
  mapping: GoogleConsentSignalMapping,
): void {
  if (typeof target.gtag !== "function") {
    return;
  }

  const update: Record<string, GoogleConsentValue> = {};
  for (const signal of GOOGLE_CONSENT_SIGNALS) {
    const purpose = mapping[signal];
    if (purpose) {
      update[signal] = isPurposeGranted(state, purpose) ? "granted" : "denied";
    }
  }

  if (Object.keys(update).length === 0) {
    return;
  }

  target.gtag("consent", "update", update);
}
