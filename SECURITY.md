# Security policy

## Supported versions

| Version | Supported |
| --- | --- |
| `2.x` | Yes |
| `< 2.0` | No — upgrade to the current release |

Asteron is an early-stage project. Security fixes are released on the latest minor line; backports are considered case by case for severe issues.

## Reporting a vulnerability

**Do not open a public issue for a vulnerability or a leaked secret.**

Use GitHub's private vulnerability reporting:

1. Open the repository's **Security** tab.
2. Select **Advisories** → **Report a vulnerability**.
3. Include affected version/commit, reproduction steps, impact and any suggested fix.

If private reporting is unavailable, contact the [Nexoxa organization owners](https://github.com/orgs/Nexoxa/people) privately through GitHub. Never attach customer data or live credentials.

Maintainers aim to acknowledge reports within **5 business days** and to provide a remediation plan or triage decision within **10 business days**. Please allow time for a fix and coordinated disclosure before publishing details.

## Scope

Asteron is a local-first desktop and browser application. Relevant security areas include:

- Formula and expression evaluation on untrusted imported data
- CSV, JSON, GeoJSON and analysis-document parsing
- Electron preload/IPC boundaries, sandboxing and navigation controls
- Cross-site scripting through dataset values, visualization titles or text areas
- Path handling for native open/save and map-layer dialogs
- HTTP data-source fetching and CORS behavior
- Credential handling for future connectors, data functions and AI providers
- Dependency and build-supply-chain integrity

The following are generally out of scope unless they demonstrate a concrete impact:

- Missing security headers on a locally served development build
- Self-XSS that requires the user to paste code into their own console
- Vulnerabilities in unsupported Node/Electron versions
- Social engineering or physical access

## Data handling

Asteron has no account, telemetry or upload path. Imported data is parsed in the browser/Electron renderer and stored only in memory or in an `.asteron` file the user explicitly saves. HTTP endpoints receive a request only when the user enters a URL and selects **Fetch**.

When contributing a connector or AI integration:

- Keep API keys server-side where a server exists; never embed them in the renderer or commit them.
- Never log row contents, tokens or connection strings by default.
- Scope externally accessed data to the minimum required and document retention.
- Treat every imported cell as untrusted text.

### Bring-your-own-key AI (OpenRouter)

Asteron has no server for the optional AI suggestions, so the user supplies their own OpenRouter key at runtime. This is an explicit BYOK exception to the server-side rule above:

- The key is held in renderer memory only. It is not written to `localStorage`, `sessionStorage`, IndexedDB, an `.asteron` document or any log, and it is cleared on reload or by **Clear key**.
- The request runs only after the user presses **Generate with AI** and goes only to `https://openrouter.ai`.
- The payload is built by `buildDatasetProfile`: row and column counts, types, cardinality, missing counts, numeric summaries and common values for low-cardinality text columns. No rows are sent, and high-cardinality text values are omitted entirely.
- Model output is advisory text. It never mutates filters, pages or data, and is shown with a reminder to verify it.
- The deterministic local recommendations remain the default and work offline.

## Hardening notes for reviewers

- Electron runs with `contextIsolation`, `sandbox` and without `nodeIntegration`; keep it that way.
- New IPC channels must validate payload types and must not expose filesystem primitives.
- New network calls must be explicit user actions and must not forward credentials to third parties.
- New dependencies require a license and maintenance review in the pull request.
