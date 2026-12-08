import type { ModelRecipe } from './modeldev';

/**
 * Local model registry for recipes and service model references.
 *
 * Entries contain metadata, a portable recipe, metrics and run history. They
 * never contain rows, training data, endpoint credentials or bearer tokens.
 */

export type ModelStatus = 'draft' | 'approved' | 'retired';
export type ModelSource = 'local' | 'service';
export type ModelMetricValue = number | string;
export type ModelMetricMap = Record<string, ModelMetricValue>;
export type ModelRuleOperator = '<' | '<=' | '>' | '>=';
export type ModelRule = {
  id: string;
  metric: string;
  operator: ModelRuleOperator;
  threshold: number;
  enabled: boolean;
};
export type ModelRun = {
  id: string;
  at: string;
  rows: number | null;
  metrics: ModelMetricMap;
  modelId?: string;
  note?: string;
};
export type RegistryModel = {
  id: string;
  lineageId: string;
  name: string;
  version: number;
  status: ModelStatus;
  source: ModelSource;
  createdAt: string;
  updatedAt: string;
  owner: string;
  description: string;
  tags: string[];
  task: string;
  target: string;
  features: string[];
  algorithm: string;
  metrics: ModelMetricMap;
  parameters: Record<string, string | number>;
  recipe: ModelRecipe | null;
  modelId?: string;
  approvedBy?: string;
  approvedAt?: string;
  rules: ModelRule[];
  runs: ModelRun[];
};

export const MODEL_REGISTRY_KEY = 'asteron.model-registry';
export const MODEL_REGISTRY_EVENT = 'asteron:model-registry';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function storageOrNull(storage?: StorageLike | null): StorageLike | null {
  if (storage) return storage;
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function id(prefix: string, now: Date): string {
  return `${prefix}-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function cleanMetrics(value: unknown): ModelMetricMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(
      (entry): entry is [string, ModelMetricValue] =>
        typeof entry[1] === 'string' || (typeof entry[1] === 'number' && Number.isFinite(entry[1]))
    )
  );
}

function cleanRules(value: unknown): ModelRule[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object' && !Array.isArray(entry))
    .map((entry): ModelRule => ({
      id: typeof entry.id === 'string' ? entry.id : '',
      metric: typeof entry.metric === 'string' ? entry.metric : '',
      operator:
        entry.operator === '<' || entry.operator === '<=' || entry.operator === '>' || entry.operator === '>='
          ? entry.operator
          : '>',
      threshold: Number(entry.threshold),
      enabled: entry.enabled !== false,
    }))
    .filter((entry) => entry.id && entry.metric && Number.isFinite(entry.threshold))
    .slice(0, 20);
}

function cleanRuns(value: unknown): ModelRun[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object' && !Array.isArray(entry))
    .map((entry) => ({
      id: typeof entry.id === 'string' ? entry.id : '',
      at: typeof entry.at === 'string' ? entry.at : '',
      rows: entry.rows === null || entry.rows === undefined || !Number.isFinite(Number(entry.rows)) ? null : Number(entry.rows),
      metrics: cleanMetrics(entry.metrics),
      modelId: typeof entry.modelId === 'string' ? entry.modelId : undefined,
      note: typeof entry.note === 'string' ? entry.note : undefined,
    }))
    .filter((entry) => entry.id && entry.at)
    .slice(0, 50);
}

export function parseModelRegistry(raw: string | null): RegistryModel[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object' && !Array.isArray(entry))
    .map((entry): RegistryModel => {
      const now = new Date().toISOString();
      const idValue = typeof entry.id === 'string' && entry.id ? entry.id : '';
      const version = Number.isFinite(Number(entry.version)) ? Math.max(1, Math.round(Number(entry.version))) : 1;
      return {
        id: idValue,
        lineageId: typeof entry.lineageId === 'string' && entry.lineageId ? entry.lineageId : idValue,
        name: typeof entry.name === 'string' && entry.name ? entry.name : 'Untitled model',
        version,
        status: entry.status === 'approved' || entry.status === 'retired' ? entry.status : 'draft',
        source: entry.source === 'service' ? 'service' : 'local',
        createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : now,
        updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : now,
        owner: typeof entry.owner === 'string' ? entry.owner : '',
        description: typeof entry.description === 'string' ? entry.description : '',
        tags: Array.isArray(entry.tags) ? entry.tags.filter((tag): tag is string => typeof tag === 'string').slice(0, 12) : [],
        task: typeof entry.task === 'string' ? entry.task : 'model',
        target: typeof entry.target === 'string' ? entry.target : '',
        features: Array.isArray(entry.features) ? entry.features.filter((feature): feature is string => typeof feature === 'string') : [],
        algorithm: typeof entry.algorithm === 'string' ? entry.algorithm : '',
        metrics: cleanMetrics(entry.metrics),
        parameters:
          entry.parameters && typeof entry.parameters === 'object' && !Array.isArray(entry.parameters)
            ? Object.fromEntries(
                Object.entries(entry.parameters as Record<string, unknown>).filter(
                  (parameter): parameter is [string, string | number] =>
                    typeof parameter[1] === 'string' || (typeof parameter[1] === 'number' && Number.isFinite(parameter[1]))
                )
              )
            : {},
        recipe: entry.recipe && typeof entry.recipe === 'object' && !Array.isArray(entry.recipe) ? (entry.recipe as ModelRecipe) : null,
        modelId: typeof entry.modelId === 'string' && entry.modelId ? entry.modelId : undefined,
        approvedBy: typeof entry.approvedBy === 'string' ? entry.approvedBy : undefined,
        approvedAt: typeof entry.approvedAt === 'string' ? entry.approvedAt : undefined,
        rules: cleanRules(entry.rules),
        runs: cleanRuns(entry.runs),
      };
    })
    .filter((entry) => entry.id && entry.name)
    .slice(0, 100);
}

export function loadModelRegistry(storage?: StorageLike | null): RegistryModel[] {
  const target = storageOrNull(storage);
  if (!target) return [];
  try {
    return parseModelRegistry(target.getItem(MODEL_REGISTRY_KEY));
  } catch {
    return [];
  }
}

export function saveModelRegistry(models: RegistryModel[], storage?: StorageLike | null): boolean {
  const target = storageOrNull(storage);
  if (!target) return false;
  try {
    target.setItem(MODEL_REGISTRY_KEY, JSON.stringify(models.slice(0, 100)));
    return true;
  } catch {
    return false;
  }
}

export function metricsFromModelMetrics(value: Record<string, number | null>): ModelMetricMap {
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]))
  );
}

export function makeLocalModel(
  name: string,
  recipe: ModelRecipe,
  metrics: Record<string, number | null>,
  now = new Date()
): RegistryModel {
  const cleanName = name.trim();
  if (!cleanName) throw new Error('Give the model a name.');
  const modelId = id('model', now);
  const values = metricsFromModelMetrics(metrics);
  return {
    id: modelId,
    lineageId: modelId,
    name: cleanName.slice(0, 100),
    version: 1,
    status: 'draft',
    source: 'local',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    owner: '',
    description: '',
    tags: ['local'],
    task: recipe.task,
    target: recipe.target,
    features: recipe.features,
    algorithm: recipe.algorithm,
    metrics: values,
    parameters: { seed: recipe.seed, folds: recipe.folds, testFraction: recipe.testFraction },
    recipe,
    rules: [],
    runs: [{ id: id('run', now), at: now.toISOString(), rows: null, metrics: values, note: 'Initial evaluation' }],
  };
}

export function makeServiceModel(
  name: string,
  runtime: string,
  modelId: string,
  metrics: Record<string, number | string>,
  rows: number | null,
  now = new Date()
): RegistryModel {
  const cleanName = name.trim();
  if (!cleanName) throw new Error('Give the model a name.');
  if (!modelId.trim()) throw new Error('The service did not return a model id.');
  const values = cleanMetrics(metrics);
  const model = id('model', now);
  return {
    id: model,
    lineageId: model,
    name: cleanName.slice(0, 100),
    version: 1,
    status: 'draft',
    source: 'service',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    owner: '',
    description: '',
    tags: ['service', runtime],
    task: 'service',
    target: '',
    features: [],
    algorithm: runtime,
    metrics: values,
    parameters: { runtime },
    recipe: null,
    modelId: modelId.trim(),
    rules: [],
    runs: [{ id: id('run', now), at: now.toISOString(), rows, metrics: values, modelId: modelId.trim(), note: 'Service registration' }],
  };
}

export function newModelVersion(model: RegistryModel, now = new Date()): RegistryModel {
  return {
    ...model,
    id: id('model', now),
    version: model.version + 1,
    status: 'draft',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    approvedBy: undefined,
    approvedAt: undefined,
    rules: model.rules.map((rule) => ({ ...rule, id: id('rule', now) })),
    runs: [],
  };
}

export function approveModel(model: RegistryModel, approvedBy: string, now = new Date()): RegistryModel {
  if (model.status === 'retired') throw new Error('Retired versions cannot be approved. Create a new version instead.');
  const approver = approvedBy.trim();
  if (!approver) throw new Error('Record who approved this model.');
  return { ...model, status: 'approved', approvedBy: approver.slice(0, 80), approvedAt: now.toISOString(), updatedAt: now.toISOString() };
}

export type ModelRunInput = {
  rows?: number | string | null;
  metrics: Record<string, number | string | null | undefined>;
  note?: string;
  modelId?: string;
};

/**
 * Adds a monitoring run ahead of the older history. Rules deliberately read the
 * newest run, so recording a run changes their status without editing a rule.
 */
export function recordRun(model: RegistryModel, input: ModelRunInput, now = new Date()): RegistryModel {
  const metrics = cleanMetrics(input.metrics);
  const note = input.note?.trim().slice(0, 200) ?? '';
  const rawRows = input.rows === null || input.rows === undefined || input.rows === '' ? Number.NaN : Number(input.rows);
  const rows = Number.isFinite(rawRows) ? Math.max(0, Math.round(rawRows)) : null;
  if (!Object.keys(metrics).length && !note && rows === null) {
    throw new Error('Record at least one metric, a row count, or a note.');
  }
  const run: ModelRun = {
    id: id('run', now),
    at: now.toISOString(),
    rows,
    metrics,
    modelId: input.modelId?.trim() || model.modelId,
    note: note || 'Monitoring run',
  };
  return {
    ...model,
    // Keep the metric catalog from earlier runs so rules can still be added for
    // a measure this run did not report. The newest run's own metrics stay the
    // source for latest values and rule evaluation.
    metrics: Object.keys(metrics).length ? { ...model.metrics, ...metrics } : model.metrics,
    runs: [run, ...model.runs].slice(0, 50),
    updatedAt: now.toISOString(),
  };
}

export function retireModel(model: RegistryModel, now = new Date()): RegistryModel {
  return { ...model, status: 'retired', updatedAt: now.toISOString() };
}

export function updateModelMetadata(
  model: RegistryModel,
  metadata: { owner: string; description: string; tags: string[] },
  now = new Date()
): RegistryModel {
  return {
    ...model,
    owner: metadata.owner.slice(0, 80),
    description: metadata.description.slice(0, 500),
    tags: metadata.tags.map((tag) => tag.trim()).filter(Boolean).slice(0, 12),
    updatedAt: now.toISOString(),
  };
}

export function addRule(model: RegistryModel, rule: Omit<ModelRule, 'id'>, now = new Date()): RegistryModel {
  if (!rule.metric.trim()) throw new Error('Choose a metric for the rule.');
  if (!Number.isFinite(rule.threshold)) throw new Error('Enter a numeric threshold.');
  return {
    ...model,
    rules: [...model.rules, { ...rule, id: id('rule', now), metric: rule.metric.trim() }].slice(0, 20),
    updatedAt: now.toISOString(),
  };
}

export function removeRule(model: RegistryModel, ruleId: string, now = new Date()): RegistryModel {
  return { ...model, rules: model.rules.filter((rule) => rule.id !== ruleId), updatedAt: now.toISOString() };
}

export function latestRun(model: RegistryModel): ModelRun | null {
  return model.runs[0] ?? null;
}

export function evaluateRule(rule: ModelRule, metrics: ModelMetricMap): boolean | null {
  if (!rule.enabled) return null;
  const value = metrics[rule.metric];
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  switch (rule.operator) {
    case '<':
      return value < rule.threshold;
    case '<=':
      return value <= rule.threshold;
    case '>':
      return value > rule.threshold;
    default:
      return value >= rule.threshold;
  }
}

export function modelRuleStatus(model: RegistryModel): { rule: ModelRule; value: number | null; triggered: boolean | null }[] {
  const metrics = latestRun(model)?.metrics ?? {};
  return model.rules.map((rule) => {
    const value = typeof metrics[rule.metric] === 'number' ? (metrics[rule.metric] as number) : null;
    return { rule, value, triggered: evaluateRule(rule, metrics) };
  });
}

export function upsertRegistryModel(models: RegistryModel[], model: RegistryModel): RegistryModel[] {
  return [model, ...models.filter((entry) => entry.id !== model.id)].slice(0, 100);
}
