# Transcend Consent Template

This template separates consent logic from framework and provider integrations.

## Structure

- `consent/` — framework-independent consent resolution, Airgap subscription, and consent reporting
- `tracking/` — provider integrations and React adapters; not every file here is React-specific
- `layout.tsx` — Next.js app wiring for loading Airgap and bootstrapping Google Consent Mode

## Required environment variables

- `NEXT_PUBLIC_TRANSCEND_AIRGAP_URL` — public URL for the Transcend `airgap.js` script
- `GTM_ID` — Google Tag Manager container ID
- `GTM_PREVIEW_ID` — optional GTM preview ID
- `GTM_AUTH_TOKEN` — optional GTM preview auth token
- `SEGMENT_WRITE_KEY` — Segment source write key
- `NEXT_PUBLIC_SEGMENT_SIGNALS_URL` — optional, approved/pinned URL for the Segment Signals UMD plugin

GTM preview credentials must be supplied together. Production should use `GTM_ID` only.

## Reuse in other projects

The consent logic in `consent/` can be reused independently of React. The provider registry and integrations in `tracking/` can also be reused when the target project uses the same providers, but the loaders and `ReactTrackingManager` use React hooks and component lifecycles.

- For another React or Next.js app, reuse the relevant consent and tracking modules, then adapt the app wiring and configuration.
- For a non-React app, reuse the consent logic and applicable provider behavior, but provide a platform-specific adapter instead of the React components. `segment-middleware.ts` also has a React type dependency through `React.RefObject`.
- Treat purpose names, provider credentials, consent/reporting rules, and `layout.tsx` as project-specific configuration or wiring.

Keep the current structure until another framework adapter is needed; split out framework-specific directories when there is a concrete second implementation to support.

## Setup sequence

1. Configure and verify the Transcend/airgap.js script URL.
2. Confirm the client-specific Airgap purpose names.
3. Configure purpose mapping with `consentPurposeMapping` when purpose names differ.
4. Configure provider credentials for Segment and GTM.
5. Load Google Consent Mode defaults before Airgap.
6. Load `airgap.js` synchronously in the document head.
7. Mount the framework adapter after the document and consent runtime are available.
8. Verify network activity and consent-change behavior.

## Consent behavior

The default template normalizes purpose values as follows:

- Analytics and advertising are granted for explicit `true` or Transcend `"Auto"` values.
- Explicit `false` denies the corresponding purpose.
- Missing purpose values and unavailable consent deny tracking.
- `"Auto"` remains an implicit consent level for reporting, distinct from explicit consent.

This default may not be appropriate in every jurisdiction or for every client configuration.

## Testing

Run the project test suite in the full application workspace. Minimum coverage:

- Initial Airgap consent
- Live consent changes
- Duplicate listener protection
- Analytics and advertising opt-out combinations
- Explicit, implicit, `"Auto"`, and missing consent
- Consent reporting identify traits
- `preferences_updated` reporting only for confirmed live changes
- Provider registry mappings
- GTM script and data-layer behavior
- Segment initialization, middleware, and external instances

## Browser rollout checklist

- Confirm `airgap.js` loads and `window.airgap.ready()` resolves.
- Confirm purpose names match the Transcend configuration.
- Verify granted and denied Google Consent Mode commands.
- Verify Segment does not receive ordinary events after analytics opt-out.
- Verify consent reports still reach Segment after opt-out.
- Verify GTM and provider scripts do not initialize before consent is resolved.
- Verify live consent changes stop and resume providers correctly.
- Verify scripts initialize once under React Strict Mode.
- Inspect network requests in production-like environments.

## Startup validation

- Purpose mappings must contain distinct, non-empty analytics and advertising names.
- Missing required purpose values fail closed and report implicit consent.
- GTM IDs must use the `GTM-XXXXXX` format.
- GTM preview ID and auth token must be supplied together.
