import type {
  ConsentFailurePolicy,
  ConsentPurposeMapping,
} from "../consent/analytics-consent";

export type TemplateStartupConfig = {
  consentPurposeMapping?: ConsentPurposeMapping;
  gtmId?: string;
  gtmPreviewId?: string;
  gtmAuthToken?: string;
  consentFailurePolicy: ConsentFailurePolicy;
};

export type StartupValidationResult = {
  valid: boolean;
  errors: string[];
};

function isNonEmpty(value: string | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function validateConsentPurposeMapping(
  mapping: ConsentPurposeMapping | undefined,
): string[] {
  if (!mapping) {
    return [];
  }

  const errors: string[] = [];
  if (!isNonEmpty(mapping.analytics)) {
    errors.push("Analytics consent purpose mapping is required.");
  }
  if (!isNonEmpty(mapping.advertising)) {
    errors.push("Advertising consent purpose mapping is required.");
  }
  if (
    isNonEmpty(mapping.analytics) &&
    isNonEmpty(mapping.advertising) &&
    mapping.analytics.trim() === mapping.advertising.trim()
  ) {
    errors.push("Analytics and advertising purpose mappings must be distinct.");
  }

  return errors;
}

export function validateGtmConfig(
  gtmId: string | undefined,
  previewId: string | undefined,
  authToken: string | undefined,
): string[] {
  const errors: string[] = [];

  if (gtmId && !/^GTM-[A-Z0-9]+$/i.test(gtmId.trim())) {
    errors.push("GTM ID must use the GTM-XXXXXX format.");
  }

  if (Boolean(previewId) !== Boolean(authToken)) {
    errors.push("GTM preview ID and auth token must be supplied together.");
  }

  return errors;
}

export function validateTemplateStartupConfig(
  config: TemplateStartupConfig,
): StartupValidationResult {
  const errors = [
    config.consentFailurePolicy !== "fail_closed"
      ? "Consent failure policy must be fail_closed."
      : "",
    ...validateConsentPurposeMapping(config.consentPurposeMapping),
    ...validateGtmConfig(
      config.gtmId,
      config.gtmPreviewId,
      config.gtmAuthToken,
    ),
  ].filter((error) => error.length > 0);

  return { valid: errors.length === 0, errors };
}

export function validateReportedConsentPurposes(
  purposes: Record<string, unknown>,
  mapping: ConsentPurposeMapping,
): string[] {
  const errors: string[] = [];

  if (!(mapping.analytics in purposes)) {
    errors.push(`Airgap purpose "${mapping.analytics}" was not reported.`);
  }
  if (!(mapping.advertising in purposes)) {
    errors.push(`Airgap purpose "${mapping.advertising}" was not reported.`);
  }

  return errors;
}
