import { describe, expect, it } from 'vitest';
import {
  MODEL_REGISTRY_KEY,
  addRule,
  approveModel,
  evaluateRule,
  latestRun,
  loadModelRegistry,
  makeLocalModel,
  makeServiceModel,
  modelRuleStatus,
  newModelVersion,
  parseModelRegistry,
  recordRun,
  removeRule,
  retireModel,
  saveModelRegistry,
  updateModelMetadata,
  type RegistryModel,
} from '../src/lib/modelRegistry';
import type { ModelRecipe } from '../src/lib/modeldev';

const recipe: ModelRecipe = {
  format: 'asteron-model',
  version: 1,
  task: 'classification',
  target: 'Failure',
  algorithm: 'tree',
  features: ['Downtime Min', 'OEE %'],
  calendarFeatures: [],
  classes: ['0', '1'],
  seed: 42,
  dateColumn: null,
  folds: 5,
  testFraction: 0.25,
};

const metrics = { accuracy: 0.91, macroF1: 0.88, logLoss: 0.2, rmse: null };

function localModel(): RegistryModel {
  return makeLocalModel('Failure model', recipe, metrics, new Date('2026-12-07T10:00:00Z'));
}

describe('model registry', () => {
  it('creates a draft local model with an initial run and no raw metrics nulls', () => {
    const model = localModel();
    expect(model.status).toBe('draft');
    expect(model.version).toBe(1);
    expect(model.recipe).toEqual(recipe);
    expect(model.metrics).toEqual({ accuracy: 0.91, macroF1: 0.88, logLoss: 0.2 });
    expect(latestRun(model)?.note).toBe('Initial evaluation');
    expect(model.runs).toHaveLength(1);
  });

  it('creates service references with a model id and runtime tag', () => {
    const model = makeServiceModel('Remote churn', 'r', 'service-17', { auc: 0.84 }, 50, new Date('2026-12-07T10:00:00Z'));
    expect(model.source).toBe('service');
    expect(model.modelId).toBe('service-17');
    expect(model.tags).toEqual(['service', 'r']);
    expect(model.runs[0].rows).toBe(50);
    expect(() => makeServiceModel('Bad', 'python', '', {}, null)).toThrow(/model id/);
  });

  it('creates a new draft version with a shared lineage and no inherited approval', () => {
    const first = approveModel(localModel(), 'Reviewer');
    const next = newModelVersion(first, new Date('2026-12-08T10:00:00Z'));
    expect(next.version).toBe(2);
    expect(next.status).toBe('draft');
    expect(next.lineageId).toBe(first.lineageId);
    expect(next.id).not.toBe(first.id);
    expect(next.approvedBy).toBeUndefined();
    expect(next.runs).toEqual([]);
  });

  it('requires an approver and supports retirement and metadata updates', () => {
    expect(() => approveModel(localModel(), ' ')).toThrow(/approved/);
    const approved = approveModel(localModel(), 'Reviewer');
    expect(approved.status).toBe('approved');
    expect(approved.approvedBy).toBe('Reviewer');
    const updated = updateModelMetadata(approved, { owner: 'Ops', description: 'Line 4', tags: ['failure', 'ops'] });
    expect(updated.owner).toBe('Ops');
    expect(updated.tags).toEqual(['failure', 'ops']);
    expect(retireModel(updated).status).toBe('retired');
  });

  it('refuses to approve a retired version', () => {
    const retired = retireModel(approveModel(localModel(), 'Reviewer'));
    expect(() => approveModel(retired, 'Another reviewer')).toThrow(/Retired versions cannot be approved/);
    expect(retired.status).toBe('retired');
  });

  it('evaluates monitoring rules against the latest run and handles missing metrics', () => {
    const model = addRule(addRule(localModel(), { metric: 'accuracy', operator: '>', threshold: 0.9, enabled: true }), {
      metric: 'auc',
      operator: '<',
      threshold: 0.8,
      enabled: true,
    });
    expect(model.rules).toHaveLength(2);
    expect(evaluateRule(model.rules[0], model.metrics)).toBe(true);
    expect(evaluateRule(model.rules[1], model.metrics)).toBeNull();
    const status = modelRuleStatus(model);
    expect(status[0].triggered).toBe(true);
    expect(status[1].triggered).toBeNull();
    expect(removeRule(model, model.rules[0].id).rules).toHaveLength(1);
    expect(() => addRule(model, { metric: 'accuracy', operator: '>', threshold: Number.NaN, enabled: true })).toThrow(/numeric/);
  });

  it('records runs ahead of history and evaluates rules against the new latest run', () => {
    const model = addRule(approveModel(localModel(), 'Reviewer'), {
      metric: 'accuracy',
      operator: '>',
      threshold: 0.9,
      enabled: true,
    });
    expect(modelRuleStatus(model)[0].triggered).toBe(true);
    const next = recordRun(
      model,
      { rows: '120', metrics: { accuracy: 0.84, macroF1: 0.8 }, note: 'Nightly batch' },
      new Date('2026-12-08T12:00:00Z')
    );
    expect(next.runs[0].rows).toBe(120);
    expect(next.runs[0].note).toBe('Nightly batch');
    expect(next.runs[1].note).toBe('Initial evaluation');
    expect(latestRun(next)?.metrics.accuracy).toBe(0.84);
    expect(modelRuleStatus(next)[0]).toMatchObject({ value: 0.84, triggered: false });
    expect(next.metrics.accuracy).toBe(0.84);
    expect(next.metrics.macroF1).toBe(0.8);
    expect(next.metrics.logLoss).toBe(0.2);
    expect(() => recordRun(model, { metrics: {}, note: '  ' })).toThrow(/at least one/);
  });

  it('round-trips through storage and ignores malformed entries', () => {
    const data = new Map<string, string>();
    const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
    expect(saveModelRegistry([localModel()], storage)).toBe(true);
    expect(data.get(MODEL_REGISTRY_KEY)).toContain('Failure model');
    const reloaded = loadModelRegistry(storage);
    expect(reloaded).toHaveLength(1);
    expect(reloaded[0].runs[0].rows).toBeNull();
    expect(parseModelRegistry('{')).toEqual([]);
    expect(parseModelRegistry(JSON.stringify([{ id: '', name: '' }]))).toEqual([]);
  });
});
