# Analytical service contract

Asteron does not bundle a Python or R runtime. The **External analysis service**
panel is an opt-in client for a service the operator deploys and governs. The
browser sends a request only after the user presses **Run on service**.

## Prerequisites

- An HTTPS endpoint (HTTP is accepted only on `localhost`, `127.0.0.1` or
  `[::1]`) that accepts `POST` JSON and returns JSON.
- A sandboxed Python, R or enterprise R runtime with the approved packages.
- Authentication and authorization for the data classification in use.
- CORS allowing the Asteron origin, `Content-Type` and `Authorization` headers
  when the service is on another origin.
- A service-side timeout and resource limit. Asteron's client times out after
  30 seconds.

The endpoint and bearer token live only in the panel's React state. They are
never written to local storage, an `.asteron` document, logs or a script
snippet. Saved snippets contain only a name, runtime and script text.

## Request

```json
{
  "version": 1,
  "runtime": "python",
  "profile": "standard",
  "script": "return {'columns': [...], 'rows': [...]}",
  "data": {
    "scope": "sample",
    "columns": [{ "name": "OEE %", "type": "number" }],
    "rows": [{ "__id": 1, "OEE %": 73.2 }],
    "rowCount": 1200
  }
}
```

- `runtime`: `python`, `r` or `enterprise-r`.
- `profile`: `standard`, or `enterprise` for `enterprise-r`.
- `data.scope`: `schema` (columns and count only), `sample` (first 25–250 rows)
  or `all` (every filtered row). Rows are empty for `schema`.
- `Authorization: Bearer <token>` is sent only when the token field is set.

## Response

```json
{
  "columns": [{ "name": "score", "type": "number" }],
  "rows": [{ "score": 0.91 }],
  "logs": ["Scored 50 rows"],
  "metrics": { "accuracy": 0.91 },
  "modelId": "optional-model-reference"
}
```

`columns` and `rows` are required arrays. `logs` and `metrics` are optional;
`modelId` is optional and is displayed as the service-side model reference.
Returning a model id is the recommended way to record server-side training and
scoring for later reuse.

## Templates

The panel includes Python, R and enterprise-R summary templates and a Python
scikit-learn training/scoring template. Templates are starting points for the
service's own `payload` variable; the service decides how it executes scripts
and which libraries are installed. External ML libraries are therefore an
integration prerequisite, not a browser dependency.

## Security notes

- Start with **Column metadata only** and sample rows; use all rows only after
  confirming the service is approved for that data.
- Keep the bearer token short-lived and scoped to the analytical endpoint.
- Do not put credentials in the endpoint URL; the client rejects userinfo.
- The service must not return credentials, raw customer data it was not given,
  or executable browser content.
- Asteron treats the response as data and renders it as text/table cells; it
  does not evaluate returned scripts.
