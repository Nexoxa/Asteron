# Limitations PRD

| Field | Value |
| --- | --- |
| Status | Living document |
| Version | 1.1 |
| Owner | Product and maintainers |
| Last updated | 2026-12-12 |
| Related | Issues #111, #112, #113 and #114; `docs/features.json` |

## 1. Summary

Asteron is local-first. The browser and desktop clients run the analysis on the
user's machine, and the optional deployment host serves only the static client.
This gives strong privacy and portability, and it creates clear limits.

Before this document, those limits lived in feature pages, ADRs, issue comments
and release notes. A reader had to find each page to learn what a deployment
does not do. This PRD is the single register of known limits. It is not a list
of every backlog feature; the feature inventory remains the work queue.

## 2. Goals and non-goals

### Goals

- Give users, operators and reviewers one place to see what is not shipped.
- State the impact of each limit and the prerequisite or workaround.
- Link each limit to its source page or backlog issue.
- Keep public claims honest: a limit must not be presented as a shipped
  capability.
- Make a release review check the register.

### Non-goals

- Solving the limits. Each limit keeps its own issue.
- Replacing `docs/features.json` or the GitHub backlog.
- Promising dates for deferred work.
- Listing every internal design choice. Only user-visible or operational limits
  belong here.

## 3. Scope and definitions

This register covers capabilities that ship in 2.44.0 and the boundaries that
the product documents as integration-backed. It also summarises the major
areas that are not shipped.

| Status | Meaning |
| --- | --- |
| **Accepted** | A deliberate design limit. The product does not try to remove it in this release. |
| **Boundary** | The capability needs an external service, credential or adapter that the operator controls. No such service is bundled. |
| **Deferred** | The capability is not shipped. The linked backlog issue tracks it. |
| **Platform** | A browser, operating-system or packaging limit that the app cannot remove. |
| **Security** | A security or privacy boundary that the product keeps on purpose. |

## 4. Requirements

1. **R1 — One register.** Every known limitation of a shipped capability has a
   row here with a stable `LIM-` ID.
2. **R2 — Impact and path.** Every row states the user or operator impact and a
   mitigation, workaround or prerequisite.
3. **R3 — Traceability.** Every row names its source page or backlog issue.
4. **R4 — Release review.** The release checklist in section 7 is part of the
   issue workflow. New user-facing limits are added before an issue closes.
5. **R5 — No hidden promise.** A feature page must not imply a deferred or
   boundary capability is available. Link to this register instead.
6. **R6 — Stable IDs.** IDs are not reused. A removed row is marked `Retired`
   with the release and reason.

### Success criteria

- Every feature page that has a **Limits** section maps to at least one row or
  names the row that covers it.
- Every row has a non-empty impact, mitigation and source.
- The release checklist is completed for 2.44.0 and every later release.
- A reviewer can answer "does Asteron do X?" from this register without reading
  every feature page.

## 5. Register

### 5.1 Data and preparation

| ID | Limitation | Impact | Mitigation or prerequisite | Status |
| --- | --- | --- | --- | --- |
| LIM-001 | One prepared table plus reference tables. There is no semantic model, central data catalog or multi-table relationship layer. | Each analysis is self-contained. Reuse is through a saved `.asteron` document, not a shared model. | Use reference tables, keyed joins and saved documents. A catalog needs a server-side metadata store. | Accepted |
| LIM-002 | Rows are held in memory. There is no query pushdown to a database or distributed engine. | Very large imports are limited by browser or Electron memory. | Filter or aggregate before import. A connector and pushdown engine are future work (#2, #109). | Accepted |
| LIM-003 | No relational database, warehouse, lake, distributed platform, cloud database or object-store connector is bundled. | A user must export data to CSV/JSON first, or wait for a connector. | Load a local export. A connector needs a server-side adapter, read-only account and credential boundary (#22, #23, #27). | Deferred |
| LIM-004 | Import is limited to CSV/TSV, JSON/NDJSON, pasted tables, HTTP endpoints and the bundled samples. Excel/XLSX, XML mapping, SAS, Access, SBDF and STDF are not shipped. | Those files must be converted before use. | Convert to CSV/JSON outside Asteron. Excel import is tracked in #21. | Deferred |
| LIM-005 | No shared connection catalog, credential vault, schema discovery or reusable server-side connection service. | Connections are entered per analysis and credentials are not stored. | Use local files or URL sources. A catalog needs an application server and a secret store (#26, #109). | Deferred |
| LIM-006 | URL sources use browser `fetch`, so the endpoint must allow CORS. Custom headers, credentials, a proxy and a retry queue are not supported. | Many internal endpoints cannot be fetched directly. | Use a CORS-enabled endpoint or a local export. Server-side fetching needs a connector boundary (#24). | Boundary |
| LIM-007 | No refresh or analysis schedule runs while the document or page is closed. Schedules run only while the app is open. | A closed app does not update data or reports, and does not notify anyone. | Keep the document open, or run the work in an external orchestrator (#12). | Accepted |
| LIM-008 | Live ingestion is HTTP polling, not push. WebSocket, server-sent events, SCADA, OPC-UA, historian and message-broker transports are not implemented. | Updates arrive at the poll interval. Missed polls are not replayed. | Use an endpoint with the events you need and a key for de-duplication. A push/broker source needs an adapter (#10). | Deferred |
| LIM-009 | The live append buffer is capped at 50,000 rows, newest first. There is no history store or archive. | Older live events are dropped; the buffer is not a system of record. | Use a cumulative endpoint, export the rows you need, or keep history in the source system. | Accepted |
| LIM-010 | The browser build is not an offline-installable PWA and has no service worker. | A browser user needs the served bundle; a reload without the host is not available. | Use the desktop build for offline work, or serve the static host on the local network. | Deferred |
| LIM-011 | No native iOS or Android app. The browser layout is responsive but not a native client. | Mobile users get the web experience, not native file or offline integration. | Use the responsive browser client or the Windows desktop build (#18). | Deferred |
| LIM-012 | No server-side scheduled jobs, task queue or background worker. | Analytical jobs must be started by a person or an external orchestrator. | Call the analytical service from cron/Airflow/Prefect or a managed job service (#12). | Deferred |

### 5.2 Analysis, statistics and models

| ID | Limitation | Impact | Mitigation or prerequisite | Status |
| --- | --- | --- | --- | --- |
| LIM-013 | Clean and transform steps are recorded one-shot actions. There is no visual preparation graph with reorder, modify and per-step persistence. | A user cannot drag and inspect a full preparation DAG; a later change can require a new run. | The lineage records what ran. A visual graph is tracked in #32 and described in ADR 0001. | Deferred |
| LIM-014 | Formula windows support running sum/average, moving average, rank, percent of total, lag and lead. Grouped aggregation inside one expression is not expressible. | Some segment-share calculations need an aggregate step instead of one formula. | Use a group/aggregate step, then join or calculate on the result. | Accepted |
| LIM-015 | Statistical fitting, clustering and local model training run in the renderer without a worker, GPU, distributed compute or server-side execution. | Large jobs can take time and compete with the interface. | Reduce the scope or features; use the external analysis service for heavier work. | Accepted |
| LIM-016 | Local machine learning is limited to linear/logistic regression, CART trees, random forests, gradient boosting, a linear SVM, a one-hidden-layer neural network, k-means, hierarchical clustering, DBSCAN and PCA. There is no deep learning, AutoML or GPU training. | Some model families are not available locally. | Use the external analysis service with the operator's Python/R environment (#7). | Deferred |
| LIM-017 | Python, R, enterprise R, scikit-learn and external ML libraries require an operator-supplied HTTPS analysis service. The client has a 30-second timeout and holds the bearer token only in panel memory. | No runtime is bundled; the operator must run and secure a service. | Run the service described in `docs/analysis-service.md`. Start with metadata only and send rows explicitly. | Boundary |
| LIM-018 | The model registry is local browser storage. There is no central catalog, scheduled evaluation, live scoring or alert delivery. | Models and monitoring runs do not sync, and scoring must be started externally. | Use an external orchestrator and the analysis service; a central catalog needs a server (#7). | Deferred |
| LIM-019 | Alerts are evaluated in the open document and shown in the app. Webhook, email, chat and paging delivery are not built in. | Nobody is notified when the app is closed. | Use an external monitoring service with the exported data or a future connector (#12). | Boundary |
| LIM-020 | Saved reports are page definitions and run history. Scheduled generation and delivery while the app is closed are not implemented. | Reports must be run by a person or an external job. | Run the analysis on a schedule in an orchestrator, or export the page when needed (#11, #12). | Deferred |
| LIM-021 | Reliability, SPC, process, energy, maintenance and well-spacing results are analytical aids, not certified standards, regulatory rules or safety cases. | A result cannot be used as a compliance certificate without review. | Apply your own standard, safety factor and approval process. The methods and assumptions are documented per workspace. | Accepted |
| LIM-022 | No model deployment endpoint or hosted live-scoring service. Service models are references to an external service. | A model cannot be served by Asteron itself. | Deploy the model in the operator's service and record its model id and metrics (#7). | Deferred |
| LIM-023 | Model approval and version history are local metadata. There is no central approval workflow or immutable audit trail. | A team cannot prove who approved a model across machines. | Use a central catalog or governed repository outside Asteron (#15). | Deferred |

### 5.3 Visuals, dashboards and reports

| ID | Limitation | Impact | Mitigation or prerequisite | Status |
| --- | --- | --- | --- | --- |
| LIM-024 | There are 29 built-in visuals. The Mods SDK, third-party packaged charts and a stable extension manifest are not shipped. | A custom chart needs a code change in the repository. | Use a built-in chart or the chart registry seam. The SDK is tracked in #39 and #104. | Deferred |
| LIM-025 | Export is limited to the `.asteron` document, filtered rows as CSV and saved report definitions. PDF, PowerPoint and image export are not shipped. | A dashboard cannot be exported as a print-ready file from the app. | Use the browser print dialog as a workaround, or a future export issue (#81). | Deferred |
| LIM-026 | Embedded pages accept only http(s), load only after **Load embedded page**, and run in a sandboxed iframe. A target that sends `X-Frame-Options: DENY` stays blank. | Some intranet pages cannot be framed. | Use the **↗** link in the card header to open the page in a new tab. | Platform |
| LIM-027 | Page templates are local to one browser profile, cap at 30, match columns by exact name, and exclude data, filters, parameters, alerts, bookmarks and the source URL. | A template is not a full page copy and does not follow a renamed column. | Rename columns before applying, or use a full `.asteron` document for a complete copy (#14). | Accepted |
| LIM-028 | Appearance, templates, scripts, model registry, recent files and window state are stored on one machine or browser profile. They do not sync or back up. | A new machine or a cleared profile loses the settings. | Keep `.asteron` documents under your own backup. A central library needs a server (#14). | Accepted |
| LIM-029 | Map layers accept GeoJSON polygons/lines and WGS84 shapefiles. Point-only GeoJSON is rejected as a layer. WMS, image and raster layers are not shipped. Very large layers increase document size. | Some spatial sources need conversion or simplification first. | Load points as a table with latitude/longitude, use WGS84, or simplify geometry. WMS/image layers need an explicit service (#8, #39). | Deferred |
| LIM-030 | No geocoder, routing API, travel-time service, tile server or live asset feed is bundled. Distances are straight-line. | Addresses and routes cannot be resolved, and drive time is not available. | Supply coordinates and WGS84 geometry; use a routing service outside Asteron (#8). | Boundary |
| LIM-031 | Industry solutions are workflows over synthetic samples, not certified industry data models or regulatory calculations. No patient data is bundled, and the app does not de-identify data. | A sample is not a benchmark, and healthcare use needs a compliant local file. | Use your own governed data and validate the method. See `docs/industry-solutions.md`. | Accepted |
| LIM-032 | Well path separation uses straight segments between stations. Survey error, magnetic declination, gyro drift, positional uncertainty and regulatory separation rules are not modelled. Units are feet. | The result is geometric, not a probability of collision or a safety case. | Use enough stations, convert metres before import, and apply your own anti-collision rule. | Accepted |
| LIM-033 | Reservoirs, pipelines, well planning, SCADA, OPC-UA, historians, LIMS, CMMS and EAM are integration boundaries. | Live asset and work-order data are not available locally. | Import an export or connect through an operator-supplied service (#9, #10). | Boundary |
| LIM-034 | Browser local storage has no quota management, export or sync. | Clearing site data removes templates, scripts, appearance and the model registry. | Keep source documents and exports; do not use browser storage as a system of record. | Platform |
| LIM-035 | The interface is English only, with `en-US` number and date formatting. | There is no localized UI or locale-aware number input. | Use an English locale; localization is future work (#18). | Deferred |
| LIM-036 | No formal WCAG 2.2 AA conformance report is included. Keyboard paths and visible focus are implemented and tested on core flows, but assistive-technology coverage is not certified. | A regulated accessibility review needs an independent audit. | Run an audit before a formal procurement commitment. | Accepted |

### 5.4 Desktop and browser clients

| ID | Limitation | Impact | Mitigation or prerequisite | Status |
| --- | --- | --- | --- | --- |
| LIM-037 | The evidence build is Windows x64. macOS and Linux packages are not produced. | Other platforms use the browser build or a source build. | Build from source or use the browser host. Packages are tracked in #108 and #18. | Deferred |
| LIM-038 | The Windows installer is not code-signed. | Windows SmartScreen can warn on install. | Verify the download source; code signing is an operator/release decision. | Accepted |
| LIM-039 | There is no auto-update, crash upload or telemetry. | Updates are manual and a crash report is not sent. | Update by installing a newer package; collect diagnostics manually. | Accepted |
| LIM-040 | One window and one active analysis document at a time. | Two analyses cannot be compared side by side in one process. | Open two app instances or save/compare documents; multi-window is future work. | Accepted |
| LIM-041 | A browser uses upload and download instead of native file dialogs. | The browser cannot read or write an arbitrary path. | Use the file picker/download flow; use the desktop build for native dialogs. | Platform |
| LIM-042 | There is no hosted account, role model or central library in the browser or desktop client. | Sharing is by `.asteron` file, not by permissioned link. | Send the document through your own controlled channel; a library needs an authenticated server (#14). | Deferred |
| LIM-043 | `.dxp` documents open for migration but only `.asteron` is registered for double-click. | A `.dxp` file needs **File → Open**. | Save once as `.asteron` to register it. | Accepted |
| LIM-044 | The browser has no native menu bar, file association or OS integration. | Desktop-only actions are absent. | Use the desktop build for those actions. | Platform |

### 5.5 Deployment and operations

| ID | Limitation | Impact | Mitigation or prerequisite | Status |
| --- | --- | --- | --- | --- |
| LIM-045 | The deployment host is static. There is no application server, metadata database, web-player service, platform API, automation service or identity service. | A hosted deployment cannot manage users, content or jobs. | Use the static host for the client, or build the missing service under #109 and #102. | Deferred |
| LIM-046 | The host has no TLS, authentication, sessions, RBAC, audit log, rate limiting or WAF. | Anyone who can reach the port can read the client and endpoints. | Put it behind a reverse proxy and identity-aware gateway. Do not expose it directly to the internet. | Boundary |
| LIM-047 | `/healthz`, `/readyz` and `/metrics` are unauthenticated. They expose status, version, file size, request counts and resource use. | The endpoints reveal operational information. | Restrict them at the proxy or network layer when the values are not public. | Security |
| LIM-048 | Metrics are per process, in memory, and reset on restart. There is no metrics database, long-term store or cross-instance aggregation. | History and fleet totals need an external scraper. | Run Prometheus/VictoriaMetrics/Grafana Agent and scrape `/metrics`. See `docs/observability.md`. | Boundary |
| LIM-049 | Logs go to stdout only. There is no bundled log database, rotation, retention policy or search UI. | Logs disappear when the platform's log buffer is lost. | Use the platform log driver or a collector to ship JSON lines to your log store. | Boundary |
| LIM-050 | No distributed tracing, profiling endpoint, APM agent, alert delivery, dashboards or SLO report. | An operator needs separate tooling for traces, profiles and paging. | Add the operator's APM/Alertmanager stack; the host exposes metrics and logs only. | Deferred |
| LIM-051 | The host is a single process. There is no multi-instance coordination, load balancing, autoscaling, session affinity or shared cache. | Horizontal scaling needs an external load balancer and stateless replicas. | Run replicas behind a load balancer; each has its own metrics. See #110. | Deferred |
| LIM-052 | The container image is unsigned and has no Kubernetes, Helm or compose manifest. | Supply-chain verification and orchestration are left to the platform team. | Sign the image and add manifests in your registry/platform. | Deferred |
| LIM-053 | No backup/restore, data migration or upgrade orchestration for a hosted deployment. Analyses are user files, not server records. | The platform must protect documents and manage versions. | Back up `.asteron` files and pin the image digest. | Accepted |
| LIM-054 | No audit trail, compliance evidence, data retention policy or governance controls. | A regulated deployment cannot prove access or retention. | Use an external governed platform; audit is tracked in #100 and #99. | Deferred |
| LIM-055 | Logs and metrics have no per-user attribution because there is no authentication. They carry a request ID, not a user or IP. | A request can be correlated, but not attributed to a person. | Add identity at the reverse proxy and correlate its logs with `X-Request-Id`. | Security |
| LIM-056 | No server-side secret store or key-management integration. Connector and identity credentials are not stored. | Secrets cannot be managed by Asteron. | Keep secrets in the platform's vault; future adapters must use it. | Deferred |
| LIM-057 | No license or edition enforcement. All shipped capabilities are available in the open-source build. | There is no commercial edition gate. | Use the AGPL build as provided; edition packaging is future work (#1). | Accepted |

### 5.6 Enterprise integrations and governance

| ID | Limitation | Impact | Mitigation or prerequisite | Status |
| --- | --- | --- | --- | --- |
| LIM-058 | No AWS, Azure, Google Cloud, LDAP, Active Directory, OIDC, OAuth 2.0 or external enterprise-application connector is bundled. Data connectors are covered by LIM-003. | Every external system needs an export/import step or a future adapter. | See the integration map in `docs/enterprise-infrastructure.md`; each item names its server-side prerequisite (#17). | Deferred |
| LIM-059 | No identity provider, SSO, session, role mapping or group-based access. | There is no sign-in or per-user authorization. | Add identity at the reverse proxy; native SSO is tracked in #96 and #97. | Deferred |
| LIM-060 | No central Library, folders, ownership, content permissions or sharing links. | Teams cannot govern or reuse content in one place. | Use controlled `.asteron` files; the Library is tracked in #92 and #94. | Deferred |
| LIM-061 | No public platform API, typed SDK, embedded-analytics API or Mods distribution. | Other applications cannot drive Asteron or embed governed analyses. | Use the document and browser build; the API is tracked in #102, #103 and #107. | Deferred |
| LIM-062 | No data-function runtime or server-side Python/R execution in Asteron. | Scripts need the external analysis service. | Run the service in `docs/analysis-service.md`; data functions are tracked in #106. | Boundary |
| LIM-063 | No enterprise automation-service compatibility, event-driven workflow or scheduled task service. | Automation is limited to the open app and external orchestrators. | Use cron/Airflow/Prefect; service compatibility is tracked in #86 and #87. | Deferred |
| LIM-064 | No central administration for licenses, resource pools, routing rules, service grouping, deployment environments or users. | An operator manages each process outside the product. | Use the platform's orchestration and identity tools; see #110 and #111. | Deferred |
| LIM-065 | No hosted natural-language copilot. The only model-assisted path is optional OpenRouter suggestions over an aggregate profile. | There is no server-side Copilot or chat over rows. | Use local Explore recommendations; the copilot is tracked in #89. | Deferred |
| LIM-066 | No external AI/ML service integration beyond the optional OpenRouter suggestions and the generic analysis service. | A specific vendor model or vector store needs an adapter. | Use the analysis service contract or a future adapter (#90). | Deferred |
| LIM-067 | No push streaming, event-driven operational integration or live connector framework. | Operational systems must expose a pollable HTTP endpoint. | Poll an endpoint or use an external stream processor (#77, #86). | Deferred |

### 5.7 Security and privacy boundaries

| ID | Limitation | Impact | Mitigation or prerequisite | Status |
| --- | --- | --- | --- | --- |
| LIM-068 | `.asteron` documents are plain JSON. There is no encryption, signing, password protection or access control in the file. | Anyone with the file can read the data. | Protect the file with the operating system, disk encryption and your sharing policy. | Security |
| LIM-069 | There is no account system, telemetry or upload path in the local clients. | There is no remote backup, usage analytics or central support view. | Back up files yourself; use diagnostics and logs for support. | Security |
| LIM-070 | The optional OpenRouter suggestion path requires a user-supplied key in renderer memory and sends an aggregate profile, never rows. | A user who enables it sends metadata to OpenRouter. | Leave it off, or review the profile in `SECURITY.md` before use. The local Explore panel works offline. | Boundary |

### 5.8 System administration

| ID | Limitation | Impact | Mitigation or prerequisite | Status |
| --- | --- | --- | --- | --- |
| LIM-071 | Server configuration is fixed at process start. There is no runtime configuration editor or apply action. | A change needs a new process or container. | Change `HOST`, `PORT`, `ASTERON_DIST`, `ASTERON_ENV` or `LOG_FORMAT` and restart. See `docs/system-administration.md`. | Accepted |
| LIM-072 | There are no local user accounts, passwords, invitations, account disable or session revocation. | A deployment cannot sign a person in or revoke access. | Add an identity provider and application server (#96). Protect the static host at the proxy until then. | Deferred |
| LIM-073 | There are no local groups, role mappings or group-based permissions. | Access cannot be granted or reviewed by group in Asteron. | Use identity-provider group claims and a server-side role map (#96, #97). | Deferred |
| LIM-074 | There is no licence inventory, assignment, expiry or feature enforcement. All shipped capabilities are available in the open-source build. | A commercial or edition gate cannot be operated from Asteron. | Use the licence service in the enterprise platform (#20); see also LIM-057. | Deferred |
| LIM-075 | There is no central system-preference store. Appearance and local preferences are per browser profile. | Each person configures their own client; an operator cannot set a default centrally. | Use browser policy or a future application-server preference store. | Accepted |
| LIM-076 | The product has no in-app resource allocation, routing rules, scheduled tasks or environment switching. `ASTERON_ENV` only labels one process. | These functions stay with the container platform, proxy, scheduler and separate deployments. | Set CPU/memory limits in the orchestrator, route at the proxy, schedule with cron/Airflow/Prefect, and deploy one environment per process. See #110, #108 and #12. | Deferred |
| LIM-077 | The Deployment status view is read-only and unauthenticated, and it is not an audit log. | Anyone who can reach the host can read status, version and resource values; no admin action can be attributed. | Restrict the host at the reverse proxy. The view changes nothing and stores nothing. See `docs/system-administration.md`. | Security |

## 6. Not-yet-shipped areas at a glance

This is a summary, not a second backlog. The linked issues hold the scope.

| Area | What is missing | Tracking |
| --- | --- | --- |
| Data connectivity | Excel, XML, SAS, Access, databases, warehouses, lakes, object stores, enterprise apps | #21–#27 |
| Preparation | Visual preparation graph, richer lineage editing | #32 |
| Visual extensions | Mods SDK, packaged components, third-party charts | #39, #103, #104 |
| Reporting | PDF, PowerPoint, image export, scheduled distribution | #81 |
| Collaboration | Shared Library, folders, permissions, embedding | #92–#95 |
| Security | Users, SSO, RBAC, audit, data governance | #96–#101 |
| Platform APIs | REST API, SDK, data functions, embedded analytics | #102–#107 |
| Deployment | Application server, metadata DB, scaling, full administration | #108–#110 (read-only status shipped in #111) |
| Observability | Metrics/log databases, tracing, alert delivery, dashboards | #112 (shipped endpoints; stores remain external) |
| Enterprise integrations | Cloud, directory, identity and application connectors | #113, #17 |
| AI | Hosted copilot, external model integration | #89–#91 |
| Streaming | Push transports, operational integration, event automation | #75–#77, #86–#87 |

## 7. Release checklist

- [ ] Search `docs/` for **Limits**, **Limitations** and **Boundary** sections.
- [ ] Add or update a `LIM-` row for every new user-visible or operational limit.
- [ ] Check that each new boundary names its prerequisite and that no secret is
      required in the renderer.
- [ ] Check that public docs and the README do not claim a deferred capability.
- [ ] Link the changed feature page to this register where the limit is detailed.
- [ ] Add the limitation summary to `CHANGELOG.md` when it affects users.

## 8. Change control

- Add a row instead of rewriting history. If a limit is removed, mark the row
  `Retired` and name the release and the evidence.
- Keep IDs stable. A new row gets the next free number, even if it belongs near
  an older row.
- A feature page may keep its detailed limits; it must not contradict this
  register.
- A change to the register is a documentation change. It does not need a new
  issue unless it changes product scope.

## 9. Sources

- `docs/enterprise-infrastructure.md` — deployment host and integration map.
- `docs/observability.md` — logs, metrics, diagnostics and their limits.
- `docs/system-administration.md` — read-only deployment status, configuration
  and the administration boundary map.
- `docs/desktop-application.md` — desktop capabilities and limits.
- `docs/browser-analytics.md` — browser capabilities and limits.
- `docs/real-time-ingestion.md`, `docs/real-time-visualization.md` — polling,
  buffer and history limits.
- `docs/analysis-service.md`, `docs/model-operations.md` — external runtime and
  model-operation boundaries.
- `docs/industry-solutions.md`, `docs/industry-manufacturing.md`,
  `docs/well-path-separation.md`, `docs/spatial-analytics.md` — industry and
  geospatial limits.
- `docs/reusable-content.md`, `docs/map-layers.md`, `docs/ui-customization.md` —
  local storage, map and customization limits.
- `docs/adr/0016-system-administration.md` — the administration decisions.
- `docs/adr/` — the decisions behind the boundaries.
- `docs/features.json` — the full capability backlog.
