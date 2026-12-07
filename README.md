# Transcend Consent Template

This template separates consent logic from framework and provider integrations.

## Structure

- `consent/consent.ts` — framework-independent consent evaluation and purpose mapping
- `consent/airgap.ts` — Airgap subscription and listener lifecycle
- `consent/google-consent-mode.ts` — Google Consent Mode defaults and updates
- `tracking/` — React tracking orchestration and Segment/GTM loaders
- `optional/` — consent reporting and Segment Signals extensions
- `examples/nextjs-layout.tsx` — minimal Next.js integration example
- `tests/` — unit tests for consent, providers, and optional integrations

Keep these boundaries, but keep the implementation direct: add abstractions only when they remove real duplication or support a concrete second integration.

## Environment variables

- `NEXT_PUBLIC_TRANSCEND_AIRGAP_URL` — public Transcend `airgap.js` URL; set when using Transcend consent with the example integration
- `GTM_ID` — Google Tag Manager container ID; needed only when using GTM
- `GTM_PREVIEW_ID` and `GTM_AUTH_TOKEN` — optional GTM preview credentials; set together only for preview/debug
- `SEGMENT_WRITE_KEY` — Segment source write key; needed only when using Segment
- `NEXT_PUBLIC_SEGMENT_SIGNALS_URL` — optional approved/pinned URL for the Segment Signals UMD plugin

Provider variables are optional unless that provider is enabled. Copy `.env.example` as a starting point and fill only the values needed for your integration; never commit real credentials.

## Framework compatibility

This template provides a framework-independent consent core with a React/Next.js reference implementation.

The core consent evaluation, Airgap subscription, Google Consent Mode synchronization, and applicable provider integration logic are designed to be reusable across browser-based application frameworks. Non-React applications can reuse the framework-independent modules while adapting tracking orchestration and provider initialization to their application's lifecycle.

This describes intended portability, not a claim that non-React integrations are already implemented or validated. Validate dependencies and lifecycle behavior in each consuming application. Introduce additional framework integrations when required by a specific implementation rather than through premature abstraction.

Treat purpose names, provider credentials, Auto handling, and consent-reporting requirements as project-specific decisions. Application-specific layouts, credentials, and UI belong in the consuming project. Use the minimal example as a starting point for React/Next.js integration.

## Setup sequence

1. Configure and verify the Transcend/airgap.js script URL.
2. Confirm the client-specific Airgap purpose names.
3. Configure purpose mapping with `consentPurposeMapping` when purpose names differ.
4. Configure provider credentials for Segment and GTM.
5. Load Google Consent Mode defaults before Airgap.
6. Load `airgap.js` synchronously in the document head.
7. Mount `TrackingManager` after the document and consent runtime are available.
8. Verify network activity and consent-change behavior.

## TrackingManager configuration

Treat `consentPurposeMapping`, `autoConsentPolicy`, and `enableConsentReporting` as startup configuration: the Airgap subscription is registered once on mount, and its callbacks and Segment middleware use the initial values. Changes to these props after mounting are not dynamically applied. Configure them before mounting `TrackingManager`.

## Consent behavior

The default template normalizes purpose values as follows:

- Explicit `true` grants the corresponding purpose.
- Transcend `"Auto"` is denied by default; set `autoConsentPolicy="grant"` on `TrackingManager` only when that behavior is approved for the project.
- Explicit `false` denies the corresponding purpose.
- Missing purpose values deny only the provider that depends on that purpose; unavailable consent denies all tracking.
- `"Auto"` remains an implicit consent level, whether or not the project policy grants it.

The default fail-closed behavior and purpose mapping should still be verified against each client's consent configuration and requirements.
The shared Google bootstrap does not include a developer ID. If an application requires one, pass its approved project-specific ID from that application's integration.

## Optional consent reporting

Consent-level `identify` calls and `preferences_updated` events are disabled by default. To enable them, pass `enableConsentReporting` to `TrackingManager`; the Segment middleware then permits only the narrowly defined consent-report events after analytics consent is withdrawn. Confirm that this reporting is approved before enabling it.

This extension cannot guarantee delivery. If analytics consent is denied on the initial page load, Segment may not initialize and there may be no analytics instance to receive the report. Source middleware exceptions also do not override Airgap enforcement or a Segment destination's consent controls; verify those independently before enabling reporting.

## Google Consent Mode ownership

`TrackingManager` publishes Google Consent Mode updates from the resolved consent state, including the configured Auto policy. Airgap may also publish updates depending on its Transcend configuration. Avoid having both integrations control the same consent fields, or confirm that their purpose mappings and Auto behavior match; otherwise their updates can conflict.

The bootstrap defaults seven storage categories to denied. `TrackingManager` updates only `analytics_storage`, `ad_storage`, `ad_user_data`, and `ad_personalization`; `functionality_storage`, `personalization_storage`, and `security_storage` remain denied unless another approved integration updates them. Confirm this ownership and behavior for each deployment.

## Runtime safeguards

- `SegmentLoader` is the standard owner of the Segment SDK and attaches middleware to an instance present at mount. It does not poll for a late externally-owned instance; do not initialize Segment from multiple owners.
- Segment's source middleware blocks ordinary events after analytics consent is withdrawn. The manager shares its consent reference across remounts because Segment middleware cannot be detached.
- GTM containers are marked in the document to prevent duplicate initialization when a loader remounts.
- Disabling the GTM loader does not unload an already initialized GTM container. Configure GTM tags with the appropriate consent checks and retain applicable Airgap enforcement.

## Testing

Install the template's dependencies, then run `npm test` for the unit suite or `npm run typecheck` for the TypeScript check. The standalone TypeScript configuration includes the generic example and reusable modules.

Minimum coverage:

- Initial Airgap consent
- Live consent changes
- Duplicate listener protection
- Analytics and advertising opt-out combinations
- Explicit, implicit, `"Auto"`, and missing consent
- Auto consent denied by default and granted only under the configured policy
- Optional consent reporting disabled by default and correctly gated when enabled
- GTM script and data-layer behavior
- Segment initialization, middleware, and external instances

## Browser rollout checklist

- Confirm `airgap.js` loads and `window.airgap.ready()` resolves.
- Confirm purpose names match the Transcend configuration.
- Verify granted and denied Google Consent Mode commands.
- Verify Segment does not receive ordinary events after analytics opt-out.
- Verify consent reports remain blocked unless the optional reporting extension is enabled.
- Verify Segment Signals registers before the Analytics.js script loads; if Signals fails, confirm the error is surfaced and Analytics.js falls back to loading without the plugin.
- Withdraw analytics consent while Signals is loading; verify Analytics.js waits until consent is granted again.
- Confirm Transcend and `TrackingManager` do not issue conflicting Google Consent Mode updates, especially for `"Auto"`.
- Verify GTM and provider scripts do not initialize before consent is resolved.
- Verify Segment events are blocked after analytics consent is withdrawn.
- Verify already-loaded GTM tags continue to honor consent after a live change.
- Verify Segment is not initialized by multiple owners.
- Verify optional reports comply with Airgap and downstream destination consent enforcement.
- Verify scripts initialize once under React Strict Mode.
- Inspect network requests in production-like environments.

## Client configuration responsibilities

Validate these settings for each deployment; the template does not replace them:

- Airgap script placement, regional consent behavior, and network enforcement
- Transcend Data Flow and Cookie classifications
- GTM tag-level consent checks
- Segment destination consent controls
- Test and Production configuration publishing

## Configuration validation

- Purpose mappings must contain distinct, non-empty analytics and advertising names.
- Missing purpose values fail closed for the corresponding provider and are reported to the console.
- GTM IDs must use the `GTM-XXXXXX` format.
- GTM preview ID and auth token must be supplied together.

## Release status

**Version:** 1.0.0-rc.0

The template has completed code-level validation, including 90 passing unit tests across nine test files and successful TypeScript validation.

Live browser integration testing against an active Transcend configuration will be performed during the next client implementation.

Before production deployment, validate consent resolution, provider initialization, live consent changes, Google Consent Mode synchronization, and downstream tracking enforcement against the client's approved consent configuration.
