import type { TrackingConsentState } from "../consent/analytics-consent";

export type ConsentRequirement = "analytics" | "advertising";

export type ProviderConsentRegistry<TProvider extends string = string> = Record<
  TProvider,
  ConsentRequirement
>;

export const DEFAULT_PROVIDER_REGISTRY = {
  segment: "analytics",
  gtm: "advertising",
} as const satisfies ProviderConsentRegistry;

export function resolveProviderConsentState<TProvider extends string>(
  consent: TrackingConsentState,
  registry: ProviderConsentRegistry<TProvider>,
): Record<TProvider, boolean> {
  return Object.fromEntries(
    Object.entries(registry).map(([provider, requirement]) => [
      provider,
      requirement === "analytics"
        ? consent.analyticsGranted
        : consent.advertisingGranted,
    ]),
  ) as Record<TProvider, boolean>;
}
