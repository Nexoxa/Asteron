# ADR 0005: Model development and evaluation

- Status: accepted
- Date: 2026-12-07

## Context

The supervised and predictive workspaces cover training, holdout evaluation and
prediction, but model development needs a repeatable evaluation workflow:
categorical outcomes beyond a thresholded numeric field, feature engineering,
cross-validation, model comparison and a portable model configuration. The
product is local-first and has no application server, so any remote execution
must be explicit.

## Decision

Add a model-development workspace backed by `src/lib/modeldev.ts`. It supports
regression and categorical classification (two to eight classes), numeric
features, optional calendar-derived features, a seeded holdout and k-fold
cross-validation. Classification reports a full confusion matrix and per-class
precision, recall and F1; regression reports RMSE, MAE and R². Each run produces
a portable `asteron-model` recipe containing the task, target, features,
calendar parts, classes, algorithm, seed, folds and holdout size.

All fitting and scoring remain local by default. The recipe can be copied or
loaded to reproduce a model configuration. Deployment to a remote scoring
service is integration-backed: an operator supplies an authenticated endpoint
that accepts the recipe and feature rows, and returns scored outputs. No
endpoint, credential or row transfer is bundled or automatic.

## Alternatives

- Reuse the binary supervised engine and threshold every categorical outcome.
  Rejected: it hides class structure and cannot evaluate multiclass errors.
- Add a hosted model service to this repository. Rejected for this release:
  Asteron has no application server or credential broker, and the local-first
  default must remain intact.
- Store model binaries. Rejected: model binaries are opaque, large and tied to
  a runtime; the recipe is small, inspectable and portable.

## Migration

Existing supervised and predictive workspaces keep their binary threshold
semantics. A future hosted deployment can accept the same recipe at an
authenticated scoring boundary without changing the local result contract.
