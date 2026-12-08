# Model operations

The **Model registry & monitoring** section records model metadata, versions,
approval, monitoring rules and run history. It is local-first and never stores
rows, training data, endpoint credentials or bearer tokens.

## Registry entries

A model entry stores:

- name, owner, description and tags
- task, target, features, algorithm and source (`local` recipe or `service` reference)
- metrics from the latest evaluation
- an optional portable `asteron-model` recipe
- an optional service model id
- version, status, approval identity and timestamps
- monitoring rules and run history

Local models are registered from **Model development → Model recipe**. Service
models are registered from **External analysis service** when the response
includes `modelId`. In both cases the browser only writes metadata and metrics to
the registry.

## Versions and approval

- A new model starts as `draft` at version 1.
- **New version** creates a new entry in the same lineage at the next version,
  resets the status to `draft`, clears approval and starts a fresh run history.
- **Approve** requires an approver identity and records `approvedBy`/`approvedAt`.
- **Retire** marks the version `retired`; it remains inspectable. A retired version cannot be approved again; create a new version when it needs to return to service.

Only approved versions should be used for operational scoring. Asteron does not
enforce a server-side deployment policy, so the service must enforce approval,
identity and authorization at its own boundary.

## Monitoring

Use **Record monitoring run** to add a run with a row count, metric values and a
note. The newest run supplies the latest metrics; every rule evaluates that run
immediately, so recording a run can move a rule from flagged to within-rule (or
the reverse) without editing the rule. Metrics are numeric in the manual form and
blank fields are ignored. Runs never contain rows or credentials.

Add rules against numeric latest-run metrics (`>`, `>=`, `<`, `<=`). The registry
shows whether each rule is currently flagged, within the rule, or not evaluated
because the metric is missing. Rules are metadata; alert delivery and scheduled
evaluation are external-service prerequisites. A scheduled job can record a run
through the same shape (`recordRun`) or post the returned metrics to a hosted
catalog.

## Live scoring

Live scoring uses the **External analysis service** boundary. Service models
return a `modelId`, metrics and logged outputs; the registry stores the model id
and metrics, not credentials or rows. A scheduled job should call the same
operator-controlled service, then record a monitoring run or update the registry
through an approved integration. The manual run form is the same shape used by
that integration.

## Analytical job scheduling

Asteron has no background scheduler. Schedule analytical jobs in the operator's
orchestrator (for example cron, Airflow, Prefect or a managed job service) and
call the analytical service endpoint. Pass the same script, runtime and data
scope contract documented in `docs/analysis-service.md`, and keep credentials in
the orchestrator's secret store.

## Related capabilities

The existing Statistics panel covers comprehensive statistical analysis,
automated preparation through clean/transform workflows, regression and advanced
statistical models, predictive modelling, supervised neural networks, clustering
and data-mining workflows. This registry adds the operational layer around those
models.
