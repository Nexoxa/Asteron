import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AlertRule,
  Bookmark,
  DashboardAction,
  Dataset,
  DocumentParameter,
  FilterMap,
  Page,
  PageComponent,
  SideTab,
  VizSpec,
} from './lib/types';
import { pushDrill, type DrillLevel } from './lib/drill';
import {
  COMPONENT_LABELS,
  normalizeParameters,
  pageComponents,
  setParameter,
  stepPage,
  substituteParameters,
} from './lib/dashboard';
import { analysisFor, applyFilters, buildDataset, defaultFilters, activeFilterCount } from './lib/data';
import { describeAlert, evaluateAlerts } from './lib/alerts';
import { DEFAULT_AI_MODEL } from './lib/ai';
import { useDocHistory, type DocSnapshot } from './lib/useDocHistory';
import { useClampPopover } from './lib/useClampPopover';
import { computeFormula } from './lib/formula';
import { normalizeMapLayers, parseGeoLayer, type MapLayer } from './lib/geo';
import { parseShapefile } from './lib/shapefile';
import { toCSV } from './lib/csv';
import MenuBar, { type MenuDef } from './components/MenuBar';
import FilterPanel from './components/FilterPanel';
import DataPanel from './components/DataPanel';
import DetailsPanel from './components/DetailsPanel';
import StatisticsPanel from './components/StatisticsPanel';
import ProcessPanel from './components/ProcessPanel';
import ScenarioPanel from './components/ScenarioPanel';
import AlertsPanel from './components/AlertsPanel';
import ExplorePanel from './components/ExplorePanel';
import VizFrame from './components/VizFrame';
import TextAreaCard from './components/TextAreaCard';
import ComponentCard from './components/ComponentCard';
import DashboardComponentDialog from './components/DashboardComponentDialog';
import MapLayersDialog from './components/MapLayersDialog';
import CalculatedColumnDialog from './components/CalculatedColumnDialog';
import FindDialog, { type FindAction } from './components/FindDialog';
import { DataSourceDialog, JoinDialog, VizDialog } from './components/Dialogs';
import AboutDialog from './components/AboutDialog';
import DeploymentStatusDialog from './components/DeploymentStatusDialog';
import type { DesktopInfo } from './lib/desktop';
import PageTemplatesDialog from './components/PageTemplatesDialog';
import AppearanceDialog from './components/AppearanceDialog';
import GuideBar from './components/GuideBar';
import {
  appearanceAttributes,
  loadAppearance,
  saveAppearance,
  type Appearance,
} from './lib/appearance';
import { setSeriesPalette } from './lib/colors';
import { guideMove, guideSteps } from './lib/guide';
import CleanDataDialog from './components/CleanDataDialog';
import TransformDataDialog from './components/TransformDataDialog';
import {
  appendDataset,
  applyPreparation,
  createUrlSource,
  fetchSource,
  isDue,
  liveState,
  readUrlSource,
  refreshSummary,
  type LiveMode,
  type UrlSource,
} from './lib/refresh';
import { analysisFileName as savedAnalysisFileName, analysisLink, createReport, describeRun, dueReport, readReports, recordRun, reportCsv, type SavedReport } from './lib/reports';
import { analysisSteps, createSchedule, describeSchedule, readSchedule, recordAnalysisRun, runAnalysis, scheduleDue, type AnalysisSchedule } from './lib/automation';

const INITIAL_DATASET = buildDataset('retail');
const INITIAL_PAGES = analysisFor(INITIAL_DATASET);

type DialogState =
  | { kind: 'data'; reference?: boolean }
  | { kind: 'join' }
  | { kind: 'viz'; viz?: VizSpec }
  | { kind: 'calc' }
  | { kind: 'component'; component?: PageComponent }
  | { kind: 'templates' }
  | { kind: 'appearance' }
  | { kind: 'mapLayers' }
  | { kind: 'clean' }
  | { kind: 'transform' }
  | { kind: 'admin' }
  | { kind: 'about' }
  | null;

// Pages written before dashboard components existed simply have no list, and an
// empty list is dropped again so saved documents stay clean.
const normalizePageComponents = (page: Page): Page => {
  const components = pageComponents(page);
  return { ...page, components: components.length ? components : undefined };
};

export default function App() {
  const { doc, commit, commitPages, reset, undo, redo, canUndo, canRedo } = useDocHistory({
    dataset: INITIAL_DATASET,
    pages: INITIAL_PAGES,
  });
  const { dataset, pages, parameters, alerts } = doc;
  const [filters, setFilters] = useState<FilterMap>(() => defaultFilters(INITIAL_DATASET));
  const [activePageId, setActivePageId] = useState<string>(() => INITIAL_PAGES[0]?.id ?? '');
  const [marked, setMarked] = useState<Set<number>>(new Set());
  const [drills, setDrills] = useState<Record<string, DrillLevel[]>>({});
  const [showFilters, setShowFilters] = useState(true);
  const [sideTab, setSideTab] = useState<SideTab>('filters');
  const [showText, setShowText] = useState(true);
  const [editing, setEditing] = useState(true);
  const [aiKey, setAiKey] = useState('');
  const [aiModel, setAiModel] = useState<string>(DEFAULT_AI_MODEL);
  const [dialog, setDialog] = useState<DialogState>(null);
  // Appearance is per browser profile: it never travels inside the document.
  const [appearance, setAppearance] = useState<Appearance>(() => {
    const initial = loadAppearance();
    setSeriesPalette(initial.palette);
    return initial;
  });
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideAt, setGuideAt] = useState(0);
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);
  const [mapLayers, setMapLayers] = useState<MapLayer[]>([]);
  const [showMapBasemap, setShowMapBasemap] = useState(true);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [bookmarkOpen, setBookmarkOpen] = useState(false);
  const [paramOpen, setParamOpen] = useState(false);
  const paramPopover = useClampPopover(paramOpen);
  const bookmarkPopover = useClampPopover(bookmarkOpen);
  const [bookmarkName, setBookmarkName] = useState('');
  const [findOpen, setFindOpen] = useState(false);
  const [focusViz, setFocusViz] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [desktopInfo, setDesktopInfo] = useState<DesktopInfo | null>(null);
  const analysisInput = useRef<HTMLInputElement | null>(null);
  const layerInput = useRef<HTMLInputElement | null>(null);
  const savingRef = useRef(false);
  const desktopWired = useRef(false);

  const filtered = useMemo(() => applyFilters(dataset.rows, filters), [dataset, filters]);
  const activePage = pages.find((p) => p.id === activePageId) ?? pages[0];
  const filterCount = activeFilterCount(filters, dataset);
  const calculatedCount = dataset.columns.filter((column) => column.calculated).length;

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((n) => (n === msg ? '' : n)), 6000);
  };

  useEffect(() => {
    const { theme, motion, variables } = appearanceAttributes(appearance);
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.motion = motion;
    for (const [name, value] of Object.entries(variables)) root.style.setProperty(name, value);
    saveAppearance(appearance);
  }, [appearance]);

  const alertStates = useMemo(() => evaluateAlerts(alerts, filtered), [alerts, filtered]);
  const triggeredAlerts = alertStates.filter((state) => state.triggered).length;
  const announcedAlerts = useRef<Record<string, boolean> | null>(null);

  useEffect(() => {
    const previous = announcedAlerts.current;
    const next: Record<string, boolean> = {};
    const started: AlertRule[] = [];
    for (const state of alertStates) {
      next[state.rule.id] = state.triggered;
      // Opening a document records the current state silently; only a rule that
      // starts to trigger while the analysis is open raises a notification.
      if (previous && state.triggered && !previous[state.rule.id]) started.push(state.rule);
    }
    announcedAlerts.current = next;
    if (!started.length) return;
    flash(started.length === 1 ? `Alert triggered: ${describeAlert(started[0])}.` : `${started.length} alerts triggered.`);
  }, [alertStates]);

  const updateAlerts = (next: AlertRule[]) => commit({ alerts: next }, 'alerts');

  useEffect(() => {
    document.title = `Asteron — ${dataset.name}`;
  }, [dataset.name]);

  const [urlSource, setUrlSource] = useState<UrlSource | null>(null);
  const refreshing = useRef(false);
  const filtersEdited = useRef(false);
  const [reports, setReports] = useState<SavedReport[]>([]);
  const [schedule, setSchedule] = useState<AnalysisSchedule>(() => createSchedule());
  const [reportName, setReportName] = useState('Monthly sales');
  const [activeReportId, setActiveReportId] = useState<string | null>(null);

  const loadDataset = (ds: Dataset) => {
    setUrlSource(null);
    const next = analysisFor(ds);
    reset({ dataset: ds, pages: next, parameters: [], alerts: [] });
    filtersEdited.current = false;
    setFilters(defaultFilters(ds));
    setActivePageId(next[0]?.id ?? '');
    setMarked(new Set());
    setDrills({});
    setMapLayers([]);
    setShowMapBasemap(true);
    setBookmarks([]);
    setBookmarkOpen(false);
    setParamOpen(false);
    setSideTab('filters');
    setDialog(null);
  };

  // Reference tables live beside the analysis table so an append step can union
  // their rows; they are part of the document and survive save and reopen.
  const addReferenceTable = (table: Dataset) => {
    const taken = new Set((doc.tables ?? []).map((entry) => entry.name));
    let name = table.name;
    for (let counter = 2; taken.has(name); counter += 1) name = `${table.name} (${counter})`;
    commit({ tables: [...(doc.tables ?? []), { ...table, name }] });
    setDialog(null);
    flash(`Reference table "${name}" added · ${table.rows.length.toLocaleString()} rows. Append it from Transform data….`);
  };

  const applyJoin = (joined: Dataset) => {
    commit({ dataset: joined });
    // A right or full join introduces rows that are blank on the left, and every
    // join can add columns. Keeping the old value selections would silently hide
    // exactly those rows, so filters restart from the joined table's extents.
    filtersEdited.current = false;
    setFilters(defaultFilters(joined));
    setMarked(new Set());
    setDrills({});
    setDialog(null);
    flash(`Joined · ${joined.rows.length.toLocaleString()} rows · ${joined.columns.length} columns${filterCount ? ' · filters reset' : ''}`);
  };

  const applyClean = (cleaned: Dataset) => {
    const steps = cleaned.cleansing?.length ?? 0;
    commit({ dataset: cleaned });
    // A cleaning step changes the value domains (trimmed labels, new types), so
    // stale value selections would hide rows that still exist.
    filtersEdited.current = false;
    setFilters(defaultFilters(cleaned));
    setMarked(new Set());
    setDrills({});
    setDialog(null);
    flash(`Cleaned · ${cleaned.rows.length.toLocaleString()} rows · ${steps} step${steps === 1 ? '' : 's'} recorded in lineage`);
  };

  const applyTransform = (transformed: Dataset) => {
    const steps = transformed.transforms?.length ?? 0;
    commit({ dataset: transformed });
    filtersEdited.current = false;
    setFilters(defaultFilters(transformed));
    setMarked(new Set());
    setDrills({});
    setDialog(null);
    flash(`Transformed · ${transformed.rows.length.toLocaleString()} rows · ${steps} step${steps === 1 ? '' : 's'} recorded in lineage`);
  };

  const refreshNow = async () => {
    if (!urlSource || refreshing.current) return;
    refreshing.current = true;
    const source = urlSource;
    try {
      const fresh = await fetchSource(source);
      const prepared = applyPreparation(fresh, doc.tables, dataset.cleansing, dataset.transforms);
      let next = prepared;
      let added = prepared.rows.length;
      let skipped = 0;
      let droppedNow = 0;
      if (source.mode === 'append') {
        const merged = appendDataset(dataset, prepared, source.keyColumn, source.maxRows);
        next = merged.dataset;
        added = merged.added;
        skipped = merged.skipped;
        droppedNow = merged.dropped;
      }
      commit({ dataset: next });
      if (!filtersEdited.current) setFilters(defaultFilters(next));
      const now = Date.now();
      setUrlSource((current) =>
        current && current.url === source.url
          ? {
              ...current,
              lastRefresh: now,
              lastAttempt: now,
              failures: 0,
              dropped: (current.dropped ?? 0) + droppedNow,
            }
          : current,
      );
      if (source.mode === 'append') {
        flash(
          `Live update · +${added.toLocaleString()} row${added === 1 ? '' : 's'}${
            skipped ? ` · ${skipped.toLocaleString()} duplicate${skipped === 1 ? '' : 's'} skipped` : ''
          }${droppedNow ? ` · ${droppedNow.toLocaleString()} oldest dropped` : ''}`,
        );
      } else {
        const steps = (prepared.cleansing?.length ?? 0) + (prepared.transforms?.length ?? 0);
        flash(`Refreshed · ${prepared.rows.length.toLocaleString()} rows · ${steps} preparation step${steps === 1 ? '' : 's'} re-applied`);
      }
    } catch (e: any) {
      const now = Date.now();
      setUrlSource((current) =>
        current && current.url === source.url
          ? { ...current, lastAttempt: now, failures: (current.failures ?? 0) + 1 }
          : current,
      );
      flash(`Refresh failed · ${e?.message ?? 'request failed'} · retry backoff active`);
    } finally {
      refreshing.current = false;
    }
  };

  const latestRefresh = useRef(refreshNow);
  latestRefresh.current = refreshNow;

  // `?analysis=<url>` opens a saved analysis from a link, so saving and
  // reopening (including saved reports and the URL source) can be replayed.
  useEffect(() => {
    const link = analysisLink(window.location.search);
    if (!link) return;
    fetch(link)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then((text) => applyAnalysisText(text, link))
      .catch((e: any) => flash(`Could not open the linked analysis: ${e?.message ?? 'request failed'}.`));
    // Runs once: the link addresses one document.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeReport = reports.find((report) => report.id === activeReportId) ?? null;

  const saveReport = () => {
    const report = createReport(reportName, activePageId);
    setReports([...reports.filter((entry) => entry.id !== report.id), report]);
    setActiveReportId(report.id);
    flash(`Report saved · ${report.name} · manual run`);
  };

  const updateReport = (patch: Partial<SavedReport>) => {
    if (!activeReport) return;
    setReports(reports.map((report) => (report.id === activeReport.id ? { ...report, ...patch } : report)));
  };

  const runReportNow = (report: SavedReport) => {
    try {
      const csv = reportCsv(dataset.columns, filtered);
      const blob = new Blob([csv], { type: 'text/csv' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${report.name.replace(/[^\w.-]+/g, '-').toLowerCase()}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      const next = recordRun(report, { rows: filtered.length, outcome: 'ok' });
      setReports((current) => current.map((entry) => (entry.id === next.id ? next : entry)));
      flash(`Report exported · ${filtered.length.toLocaleString()} rows · ${report.name}`);
    } catch (e: any) {
      const next = recordRun(report, { rows: 0, outcome: 'failed', message: e?.message });
      setReports((current) => current.map((entry) => (entry.id === next.id ? next : entry)));
      flash(`Report export failed · ${e?.message ?? 'unknown error'}`);
    }
  };

  const runActiveReport = () => {
    if (activeReport) runReportNow(activeReport);
  };

  const latestReport = useRef(runReportNow);
  latestReport.current = runReportNow;

  const runAutomation = async () => {
    try {
      const { dataset: next, schedule: recorded } = await runAnalysis(dataset, urlSource, doc.tables);
      commit({ dataset: next });
      setSchedule(recorded);
      flash(`Analysis run · ${next.rows.length.toLocaleString()} rows · ${analysisSteps(next)} preparation step${analysisSteps(next) === 1 ? '' : 's'}`);
    } catch (e: any) {
      setSchedule(recordAnalysisRun(schedule, { rows: 0, steps: 0, outcome: 'failed', message: e?.message }));
      flash(`Analysis run failed · ${e?.message ?? 'request failed'}`);
    }
  };

  const latestAutomation = useRef(runAutomation);
  latestAutomation.current = runAutomation;

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (scheduleDue(schedule)) void latestAutomation.current();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [schedule]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const due = reports.find((report) => dueReport(report));
      if (due) latestReport.current(due);
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [reports]);

  useEffect(() => {
    if (!urlSource?.intervalSeconds || urlSource.paused) return;
    const timer = window.setInterval(() => {
      if (isDue(urlSource)) void latestRefresh.current();
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [urlSource]);

  const mark = (ids: number[], additive: boolean) => {
    setMarked((prev) => {
      if (!additive) return new Set(ids);
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      return next;
    });
  };

  const changeFilter = (col: string, f: FilterMap[string]) => {
    filtersEdited.current = true;
    setFilters((prev) => ({ ...prev, [col]: f }));
  };
  const resetFilters = () => {
    filtersEdited.current = false;
    setFilters(defaultFilters(dataset));
  };

  const patchPage = (id: string, patch: Partial<Page>, key?: string) =>
    commitPages((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)), key);

  const addPage = () => {
    const p: Page = { id: `page-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, title: `Page ${pages.length + 1}`, text: '', vizzes: [] };
    commitPages((prev) => [...prev, p]);
    setActivePageId(p.id);
  };

  const changeAppearance = (next: Appearance) => {
    setSeriesPalette(next.palette);
    setAppearance(next);
  };

  const guideList = guideSteps(pages);

  const startGuide = () => {
    if (!guideList.length) {
      flash('This analysis has no pages to guide through.');
      return;
    }
    setGuideAt(0);
    setActivePageId(guideList[0].pageId);
    setGuideOpen(true);
    flash(`Guided tour started · ${guideList.length} step${guideList.length === 1 ? '' : 's'}. Use Next, Previous, the arrow keys or Escape.`);
  };

  const goToGuideStep = (index: number) => {
    const next = guideMove(index, 0, guideList.length);
    setGuideAt(next);
    const step = guideList[next];
    if (step) setActivePageId(step.pageId);
  };

  const stopGuide = () => setGuideOpen(false);

  const applyTemplatePage = (page: Page, skipped: number) => {
    const next = normalizePageComponents(page);
    commitPages((prev) => [...prev, next]);
    setActivePageId(next.id);
    setDialog(null);
    flash(`Template “${next.title}” added as a page${skipped ? ` · ${skipped} visual${skipped === 1 ? '' : 's'} skipped` : ''}.`);
  };

  const closePage = (id: string) => {
    const index = pages.findIndex((p) => p.id === id);
    if (index < 0 || pages.length <= 1) return;
    const next = pages.filter((p) => p.id !== id);
    commitPages(() => next);
    if (id === activePageId) setActivePageId(next[Math.max(0, index - 1)]?.id ?? next[0].id);
  };

  const addBookmark = () => {
    const name = bookmarkName.trim() || `Bookmark ${bookmarks.length + 1}`;
    const bm: Bookmark = {
      id: `bm-${Date.now()}`,
      name,
      createdAt: new Date().toISOString(),
      pageId: activePageId,
      pages,
      filters,
      marked: Array.from(marked),
      parameters,
    };
    setBookmarks((prev) => [...prev, bm]);
    setBookmarkName('');
    flash(`Bookmark "${name}" saved.`);
  };

  const applyBookmark = (bm: Bookmark) => {
    reset({ dataset, pages: bm.pages, parameters: bm.parameters ?? [] });
    setActivePageId(bm.pageId || bm.pages[0]?.id || '');
    filtersEdited.current = true;
    setFilters(bm.filters);
    setMarked(new Set(bm.marked));
    setDrills({});
    setBookmarkOpen(false);
    flash(`Applied bookmark "${bm.name}".`);
  };

  const removeBookmark = (id: string) => setBookmarks((prev) => prev.filter((b) => b.id !== id));

  const addParameter = () => {
    let index = parameters.length + 1;
    while (parameters.some((parameter) => parameter.name.trim().toLowerCase() === `param${index}`)) index += 1;
    commit({ parameters: [...parameters, { name: `param${index}`, value: '' }] }, 'parameters');
    setParamOpen(true);
  };

  const patchParameter = (index: number, patch: Partial<DocumentParameter>) => {
    const next = parameters.map((parameter, at) => (at === index ? { ...parameter, ...patch } : parameter));
    commit({ parameters: next }, 'parameters');
  };

  const removeParameter = (index: number) =>
    commit({ parameters: parameters.filter((_, at) => at !== index) });

  const runDashboardAction = (action: DashboardAction) => {
    switch (action.kind) {
      case 'go-to-page': {
        const target = pages.find((page) => page.id === action.pageId);
        if (target) {
          setActivePageId(target.id);
          flash(`Opened page "${target.title}".`);
        } else {
          flash('That page no longer exists.');
        }
        break;
      }
      case 'page-step': {
        const target = stepPage(pages, activePageId, action.delta);
        if (target) {
          setActivePageId(target.id);
          flash(`Opened page "${target.title}".`);
        }
        break;
      }
      case 'show-panel':
        setShowFilters(true);
        setSideTab(action.panel);
        break;
      case 'clear-marking':
        setMarked(new Set());
        flash('Cleared the marking.');
        break;
      case 'reset-filters':
        resetFilters();
        flash('Reset all filters.');
        break;
      case 'set-parameter': {
        const next = setParameter(parameters, action.name, action.value);
        if (next === parameters) {
          flash('That button needs a named parameter.');
          break;
        }
        commit({ parameters: next });
        flash(`Parameter "${action.name.trim()}" set to "${action.value}".`);
        break;
      }
    }
  };

  const saveComponent = (component: PageComponent) => {
    commitPages((prev) =>
      prev.map((page) => {
        if (page.id !== activePageId) return page;
        const existing = pageComponents(page);
        const components = existing.some((candidate) => candidate.id === component.id)
          ? existing.map((candidate) => (candidate.id === component.id ? component : candidate))
          : [...existing, component];
        return { ...page, components };
      })
    );
    setDialog(null);
    flash(`${COMPONENT_LABELS[component.type]} "${component.title}" saved.`);
  };

  const removeComponent = (id: string) => {
    commitPages((prev) =>
      prev.map((page) =>
        page.id === activePageId
          ? { ...page, components: pageComponents(page).filter((component) => component.id !== id) }
          : page
      )
    );
  };

  const saveViz = (spec: VizSpec) => {
    commitPages((prev) =>
      prev.map((p) =>
        p.id === activePageId
          ? {
              ...p,
              vizzes: p.vizzes.some((v) => v.id === spec.id) ? p.vizzes.map((v) => (v.id === spec.id ? spec : v)) : [...p.vizzes, spec],
            }
          : p
      )
    );
    setDialog(null);
    setDrills((prev) => {
      const next = { ...prev };
      delete next[spec.id];
      return next;
    });
  };

  const removeViz = (id: string) => {
    commitPages((prev) => prev.map((p) => (p.id === activePageId ? { ...p, vizzes: p.vizzes.filter((v) => v.id !== id) } : p)));
    setDrills((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const drillInto = (vizId: string, level: DrillLevel) => {
    const spec = pages.flatMap((page) => page.vizzes).find((viz) => viz.id === vizId);
    const path = spec?.drillPath ?? [];
    setDrills((prev) => ({ ...prev, [vizId]: pushDrill(prev[vizId] ?? [], level, path) }));
  };

  const drillPop = (vizId: string, index: number) =>
    setDrills((prev) => ({ ...prev, [vizId]: (prev[vizId] ?? []).slice(0, index + 1) }));

  const drillReset = (vizId: string) =>
    setDrills((prev) => {
      const next = { ...prev };
      delete next[vizId];
      return next;
    });

  const addCalculatedColumn = (spec: { name: string; formula: string; type: 'auto' | 'number' | 'string' | 'date' }) => {
    if (dataset.columns.some((column) => column.name.toLowerCase() === spec.name.toLowerCase())) {
      flash(`A column named "${spec.name}" already exists.`);
      return;
    }
    const result = computeFormula(dataset.rows, dataset.columns, spec.formula, spec.type);
    if (result.error) {
      flash(`Calculated column failed: ${result.error}`);
      return;
    }
    const nextDataset: Dataset = {
      ...dataset,
      columns: [...dataset.columns, { name: spec.name, type: result.type, calculated: true, formula: spec.formula }],
      rows: dataset.rows.map((row, index) => ({ ...row, [spec.name]: result.values[index] })),
    };
    commit({ dataset: nextDataset });
    const fresh = defaultFilters(nextDataset)[spec.name];
    if (fresh) setFilters((prev) => ({ ...prev, [spec.name]: fresh }));
    setDialog(null);
    setShowFilters(true);
    setSideTab('data');
    flash(`Calculated column "${spec.name}" added (${result.type}).`);
  };

  const removeCalculatedColumn = (name: string) => {
    const column = dataset.columns.find((candidate) => candidate.name === name && candidate.calculated);
    if (!column) return;
    let cleared = 0;
    const nextPages = pages.map((page) => ({
      ...page,
      vizzes: page.vizzes.map((viz) => {
        const next = { ...viz };
        let changed = false;
        for (const role of ['x', 'y', 'colorBy', 'sizeBy'] as const) {
          if (next[role] === name) {
            (next as any)[role] = undefined;
            changed = true;
          }
        }
        if (changed) cleared++;
        return changed ? next : viz;
      }),
    }));
    const nextDataset: Dataset = {
      ...dataset,
      columns: dataset.columns.filter((candidate) => candidate.name !== name),
      rows: dataset.rows.map((row) => {
        const next = { ...row };
        delete next[name];
        return next;
      }),
    };
    commit({
      dataset: nextDataset,
      pages: nextPages,
      // Rules that watched the removed column can no longer be evaluated honestly.
      alerts: alerts.filter((rule) => rule.measure !== name),
    });
    setFilters((prev) => {
      const next = { ...prev };
      delete next[name];
      return next;
    });
    setMarked(new Set());
    flash(`Removed calculated column "${name}"${cleared ? ` and cleared ${cleared} visualization reference${cleared === 1 ? '' : 's'}` : ''}.`);
  };

  const applyHistory = (target: DocSnapshot | null) => {
    if (!target) return;
    if (target.dataset !== dataset) {
      // Column sets and row populations can differ after undo/redo of a join or
      // a removed column, so filters restart from the restored table's extents.
      filtersEdited.current = false;
      setFilters(defaultFilters(target.dataset));
      setMarked(new Set());
    }
    if (!target.pages.some((page) => page.id === activePageId)) setActivePageId(target.pages[0]?.id ?? '');
  };

  const undoDoc = () => applyHistory(undo());
  const redoDoc = () => applyHistory(redo());

  const navigateToViz = (pageId: string, vizId: string) => {
    setActivePageId(pageId);
    setFocusViz(vizId);
  };

  const navigateToColumn = (name: string) => {
    setShowFilters(true);
    setSideTab('data');
    const column = dataset.columns.find((candidate) => candidate.name === name);
    flash(`Column "${name}" · ${column?.type ?? 'column'}${column?.calculated ? ' · calculated' : ''}.`);
  };

  const analysisFileName = () => savedAnalysisFileName(dataset.name);

  const exportCSV = async () => {
    const csv = toCSV(dataset.columns, filtered);
    const fileName = `${dataset.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'analysis'}-filtered.csv`;
    if (window.desktop) {
      try {
        const result = await window.desktop.exportCSV(csv, fileName);
        if (!result.canceled) flash(`Exported ${filtered.length.toLocaleString()} rows to ${result.filePath}.`);
      } catch (e: any) {
        flash(`Could not export CSV: ${e?.message ?? 'write failed'}.`);
      }
      return;
    }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const analysisPayload = () =>
    JSON.stringify({
        app: 'asteron',
        version: 10,
        savedAt: new Date().toISOString(),
        dataset,
        pages,
        parameters,
        filters,
        mapLayer: mapLayers[0] ?? null,
        mapLayers,
        showMapBasemap,
        bookmarks,
        alerts,
        tables: doc.tables,
        reports,
        urlSource,
        schedule,
    });

  const saveAnalysisDownload = () => {
    try {
      const blob = new Blob([analysisPayload()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = analysisFileName();
      // Chromium ignores the download name unless the anchor is in the document.
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      flash(`Saved ${pages.length} pages and ${dataset.rows.length.toLocaleString()} rows as a download.`);
    } catch (e: any) {
      flash(`Could not save the analysis: ${e?.message ?? 'write failed'}.`);
    }
  };

  const saveAnalysis = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    try {
      const payloadText = analysisPayload();
      if (window.desktop) {
        const result = await window.desktop.saveAnalysis(payloadText, analysisFileName());
        if (!result.canceled) flash(`Saved ${pages.length} pages and ${dataset.rows.length.toLocaleString()} rows to ${result.filePath}.`);
        return;
      }
      const blob = new Blob([payloadText], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = analysisFileName();
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      flash(`Saved ${pages.length} pages and ${dataset.rows.length.toLocaleString()} rows.`);
    } catch (e: any) {
      flash(`Could not save the analysis: ${e?.message ?? 'write failed'}.`);
    } finally {
      savingRef.current = false;
    }
  };

  const applyAnalysisText = (text: string, source?: string) => {
    try {
      const data = JSON.parse(text);
      if (!data?.dataset?.columns || !Array.isArray(data?.dataset?.rows) || !Array.isArray(data?.pages)) {
        throw new Error('this is not a saved analysis file');
      }
      const openingPages: Page[] = data.pages.map(normalizePageComponents);
      reset({
        dataset: data.dataset,
        pages: openingPages,
        parameters: normalizeParameters(data.parameters),
        alerts: Array.isArray(data.alerts) ? data.alerts : [],
        tables: Array.isArray(data.tables) ? data.tables : [],
      });
      setActivePageId(openingPages[0]?.id ?? '');
      filtersEdited.current = Boolean(data.filters);
      setFilters(data.filters ?? defaultFilters(data.dataset));
      const openingLayers = normalizeMapLayers(data.mapLayers ?? (data.mapLayer ? [data.mapLayer] : []));
      setMapLayers(openingLayers);
      setShowMapBasemap(
        typeof data.showMapBasemap === 'boolean'
          ? data.showMapBasemap
          : data.mapLayers === undefined && openingLayers.length > 0
            ? false
            : true
      );
      setBookmarks(Array.isArray(data.bookmarks) ? data.bookmarks : []);
      setBookmarkOpen(false);
      setParamOpen(false);
      setDialog(null);
      setMarked(new Set());
      setSideTab('filters');
      setDrills({});
      const openingReports = readReports(data.reports);
      setReports(openingReports);
      setActiveReportId(openingReports[0]?.id ?? null);
      setUrlSource(readUrlSource(data.urlSource));
      setSchedule(readSchedule(data.schedule) ?? createSchedule());
      const legacy = !!source && /\.(dxp|dxp\.json)$/i.test(source);
      flash(`Opened ${data.pages.length} pages and ${data.dataset.rows.length.toLocaleString()} rows${source ? ` from ${source}` : ''}.${legacy ? ' Earlier .dxp document: saving writes an Asteron .asteron file.' : ''}`);
    } catch (e: any) {
      flash(`Could not open the analysis: ${e?.message ?? 'invalid file'}.`);
    }
  };

  const openAnalysisFile = (file: File) => {
    file.text()
      .then((text) => applyAnalysisText(text, file.name))
      .catch(() => flash('The analysis file could not be read.'));
  };

  const openAnalysisDialog = async () => {
    if (!window.desktop) {
      analysisInput.current?.click();
      return;
    }
    try {
      const result = await window.desktop.openAnalysis();
      if (result?.content) applyAnalysisText(result.content, result.filePath);
    } catch (e: any) {
      flash(`Could not open the analysis: ${e?.message ?? 'read failed'}.`);
    }
  };

  const addMapLayer = (layer: MapLayer) => {
    const first = mapLayers.length === 0;
    setMapLayers((current) => [...current, layer].slice(0, 12));
    if (first) setShowMapBasemap(false);
    flash(`Map layer "${layer.name}" added: ${layer.features.length} polygons. Open Map layers to control visibility and style.`);
  };

  const applyMapLayerText = (text: string, name: string) => {
    try {
      const layer = parseGeoLayer(text, name.replace(/\.[^.]+$/, ''));
      addMapLayer(layer);
    } catch (e: any) {
      flash(`Could not load the map layer: ${e?.message ?? 'invalid GeoJSON'}.`);
    }
  };

  const openLayerFile = (file: File) => {
    file.text()
      .then((text) => applyMapLayerText(text, file.name))
      .catch(() => flash('The map layer file could not be read.'));
  };

  // A shapefile arrives as a .shp plus optional .dbf and .prj sidecars, which the
  // file picker hands over together; polygons become a layer, points become data.
  const openLayerFiles = async (files: File[]) => {
    const shp = files.find((file) => /\.shp$/i.test(file.name));
    if (!shp) {
      if (files[0]) openLayerFile(files[0]);
      return;
    }
    const base = shp.name.replace(/\.shp$/i, '').toLowerCase();
    const sidecar = (extension: string) =>
      files.find((file) => file.name.toLowerCase() === `${base}.${extension}`);
    try {
      const dbfFile = sidecar('dbf');
      const prjFile = sidecar('prj');
      const result = parseShapefile({
        name: shp.name.replace(/\.shp$/i, ''),
        shp: await shp.arrayBuffer(),
        dbf: dbfFile ? await dbfFile.arrayBuffer() : undefined,
        prj: prjFile ? await prjFile.text() : undefined,
      });
      if ('layer' in result) {
        addMapLayer(result.layer);
        const fields = [...new Set(Object.keys(result.layer.features[0]?.properties ?? {}).map((key) => key.toUpperCase()))];
        flash(
          `Map layer "${result.layer.name}" added from a shapefile: ${result.layer.features.length} features` +
            `${fields.length ? ` with attributes ${fields.join(', ')}` : ''} (WGS84).`
        );
      } else {
        loadDataset(result.dataset);
        flash(`Shapefile points loaded as data: ${result.dataset.rows.length.toLocaleString()} rows with Latitude and Longitude.`);
      }
    } catch (e: any) {
      flash(`Could not load the shapefile: ${e?.message ?? 'invalid file'}.`);
    }
  };

  const openLayerDialog = async () => {
    if (!window.desktop) {
      layerInput.current?.click();
      return;
    }
    try {
      const result = await window.desktop.openLayer();
      if (!result || result.canceled) return;
      const files = (result.files ?? []).map((file) => new File([file.data], file.name));
      if (files.length) await openLayerFiles(files);
    } catch (e: any) {
      flash(`Could not load the map layer: ${e?.message ?? 'read failed'}.`);
    }
  };

  const commitRename = () => {
    if (renaming && renaming.value.trim()) patchPage(renaming.id, { title: renaming.value.trim() });
    setRenaming(null);
  };

  useEffect(() => {
    if (!focusViz) return;
    const node = document.getElementById(focusViz);
    if (!node) return;
    node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    node.classList.add('viz-flash');
    window.setTimeout(() => node.classList.remove('viz-flash'), 1400);
    setFocusViz(null);
  }, [focusViz, activePageId]);

  const desktopActions = useRef({ openAnalysisDialog, saveAnalysis, exportCSV, applyAnalysisText });
  desktopActions.current = { openAnalysisDialog, saveAnalysis, exportCSV, applyAnalysisText };

  useEffect(() => {
    const desktop = window.desktop;
    if (!desktop || desktopWired.current) return;
    desktopWired.current = true;
    desktop.onOpenFile((payload) => {
      if (payload?.content) desktopActions.current.applyAnalysisText(payload.content, payload.filePath);
    });
    desktop.onCommand((command) => {
      if (command === 'open-analysis') void desktopActions.current.openAnalysisDialog();
      else if (command === 'save-analysis') void desktopActions.current.saveAnalysis();
      else if (command === 'export-csv') void desktopActions.current.exportCSV();
      else if (command === 'about') setDialog({ kind: 'about' });
    });
    void desktop.info().then(setDesktopInfo).catch(() => setDesktopInfo(null));
    void desktop.takePendingOpen()
      .then((payload) => {
        if (payload?.content) desktopActions.current.applyAnalysisText(payload.content, payload.filePath);
      })
      .catch((error) => flash(`Could not open the analysis: ${error?.message ?? 'read failed'}.`));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && !typing) {
        const key = e.key.toLowerCase();
        if (key === 'z') {
          e.preventDefault();
          e.shiftKey ? redoDoc() : undoDoc();
        } else if (key === 'y') {
          e.preventDefault();
          redoDoc();
        } else if (key === 'k' || key === 'f') {
          e.preventDefault();
          setFindOpen(true);
        } else if (key === 's') {
          e.preventDefault();
          void saveAnalysis();
        } else if (key === 'o') {
          e.preventDefault();
          void openAnalysisDialog();
        } else if (key === 'e' && e.shiftKey) {
          e.preventDefault();
          void exportCSV();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doc, activePageId, filters, mapLayers, showMapBasemap, bookmarks]);

  const layerItems: MenuDef['items'] = [
    { label: 'Map layers…', action: () => setDialog({ kind: 'mapLayers' }), hint: `${mapLayers.length} custom` },
    { label: mapLayers.length ? 'Add map layer (GeoJSON or shapefile)…' : 'Load map layer (GeoJSON or shapefile)…', action: openLayerDialog },
    ...(mapLayers.length ? [{ label: `Clear all map layers (${mapLayers.length})`, action: () => { setMapLayers([]); setShowMapBasemap(true); } }] : []),
  ];

  const fileItems: MenuDef['items'] = [
    ...(editing ? [
      { label: 'Open data source…', action: () => setDialog({ kind: 'data' }), hint: 'CSV · JSON · URL' },
      { label: 'Join tables…', action: () => setDialog({ kind: 'join' }), hint: 'Match on a key' },
      { label: 'Clean data…', action: () => setDialog({ kind: 'clean' }), hint: 'Prepare rows' },
      { label: 'Transform data…', action: () => setDialog({ kind: 'transform' }), hint: 'Columns · rows' },
      { label: 'Add reference table…', action: () => setDialog({ kind: 'data', reference: true }), hint: 'For append' },
    ] : []),
    { label: 'Open analysis (.asteron)…', action: openAnalysisDialog, hint: 'Ctrl+O' },
    { label: 'Save analysis (.asteron)', action: saveAnalysis, hint: 'Ctrl+S' },
    ...(editing ? [{ separator: true }, ...layerItems, { separator: true }] : [{ separator: true }]),
    { label: 'Export filtered rows (CSV)', action: exportCSV, hint: `${filtered.length} rows` },
    { label: 'Reset analysis', action: () => loadDataset(dataset) },
  ];

  const findActions: FindAction[] = [
    ...(editing ? [
      { label: 'Add visualization…', detail: 'Insert a chart into the active page', run: () => setDialog({ kind: 'viz' }) },
      { label: 'Add calculated column…', detail: 'Create a formula-backed column', run: () => setDialog({ kind: 'calc' }) },
      { label: 'Add page', detail: 'Create a new analysis page', run: addPage },
          { label: 'Add dashboard component…', detail: 'Image, hyperlink or action button', run: () => setDialog({ kind: 'component' }) },
      { label: 'Page templates…', detail: 'Save or reuse a page layout', run: () => setDialog({ kind: 'templates' }) },
      { label: 'Open data source…', detail: 'CSV, JSON, paste or endpoint', run: () => setDialog({ kind: 'data' }) },
      { label: 'Join tables…', detail: 'Combine the data with a reference table on a key', run: () => setDialog({ kind: 'join' }) },
      { label: 'Clean data…', detail: 'Duplicates, missing values, text, types and outliers', run: () => setDialog({ kind: 'clean' }) },
      { label: 'Transform data…', detail: 'Rename, split, group, pivot, sort and calculate', run: () => setDialog({ kind: 'transform' }) },
    ] : []),
    { label: 'Data in analysis', detail: 'Columns, profiles and calculated columns', run: () => { setShowFilters(true); setSideTab('data'); } },
    { label: 'Filters', detail: 'Open the filter panel', run: () => { setShowFilters(true); setSideTab('filters'); } },
    { label: 'Alerts', detail: 'Threshold rules over the filtered rows', run: () => { setShowFilters(true); setSideTab('alerts'); } },
    { label: 'Details-on-demand', detail: 'Rows for the current marking', run: () => { setShowFilters(true); setSideTab('details'); } },
    { label: 'Undo', detail: 'Ctrl+Z', run: undoDoc },
    { label: 'Redo', detail: 'Ctrl+Shift+Z', run: redoDoc },
    { label: 'Clear all marking', detail: `${marked.size} marked`, run: () => setMarked(new Set()) },
    { label: 'Reset all filters', detail: `${filterCount} active`, run: resetFilters },
    { label: 'Save analysis (.asteron)', detail: 'Save the full analysis', run: saveAnalysis },
    { label: 'Open analysis (.asteron)…', detail: 'Load a saved analysis', run: openAnalysisDialog },
    { label: 'Export filtered rows (CSV)', detail: `${filtered.length} rows`, run: exportCSV },
    { label: editing ? 'Switch to viewing mode' : 'Switch to editing mode', detail: 'Change the authoring surface', run: () => setEditing((v) => !v) },
  ];

  const dataItems: MenuDef['items'] = [
    { label: 'Data in analysis', action: () => { setShowFilters(true); setSideTab('data'); } },
    ...(editing ? [{ label: 'Add calculated column…', action: () => setDialog({ kind: 'calc' }), hint: 'ƒ(x)' }] : []),
    { separator: true },
    { label: 'Export filtered rows (CSV)', action: exportCSV, hint: `${filtered.length} rows` },
  ];

  const menus: MenuDef[] = [
    { label: 'File', items: fileItems },
    {
      label: 'Edit',
      items: [
        { label: 'Undo', action: undoDoc, hint: canUndo ? 'Ctrl+Z' : 'nothing to undo' },
        { label: 'Redo', action: redoDoc, hint: canRedo ? 'Ctrl+Shift+Z' : 'nothing to redo' },
        { separator: true },
        { label: 'Clear all marking', action: () => setMarked(new Set()), hint: `${marked.size} marked` },
        { label: 'Reset all filters', action: resetFilters, hint: `${filterCount} active` },
        { label: 'Bookmark current view', action: addBookmark, hint: `${bookmarks.length} saved` },
      ],
    },
    { label: 'Data', items: dataItems },
    {
      label: 'View',
      items: [
        { label: 'Find…', action: () => setFindOpen(true), hint: 'Ctrl+K' },
        { label: 'Appearance…', action: () => setDialog({ kind: 'appearance' }), hint: `theme: ${appearance.theme}` },
        {
          label: guideOpen ? 'Stop guided tour' : 'Start guided tour',
          action: guideOpen ? stopGuide : startGuide,
          hint: `${guideList.length} page${guideList.length === 1 ? '' : 's'}`,
        },
        { separator: true },
        { label: showFilters ? 'Hide side panel' : 'Show side panel', action: () => setShowFilters((v) => !v) },
        { label: 'Details-on-demand', action: () => { setShowFilters(true); setSideTab('details'); } },
        { label: 'Process control', action: () => { setShowFilters(true); setSideTab('process'); } },
        { label: 'What-if scenarios', action: () => { setShowFilters(true); setSideTab('whatif'); } },
        { label: 'Alerts', action: () => { setShowFilters(true); setSideTab('alerts'); }, hint: `${alerts.length} rule${alerts.length === 1 ? '' : 's'}` },
        { label: 'Explore recommendations', action: () => { setShowFilters(true); setSideTab('explore'); } },
        { label: showText ? 'Hide text area' : 'Show text area', action: () => setShowText((v) => !v) },
        { label: paramOpen ? 'Hide parameters' : 'Parameters…', action: () => setParamOpen((v) => !v), hint: `${parameters.length} defined` },
        { separator: true },
        { label: editing ? 'Switch to viewing mode' : 'Switch to editing mode', action: () => setEditing((v) => !v) },
      ],
    },
    ...(editing
      ? [{
          label: 'Insert',
          items: [
            { label: 'Add visualization…', action: () => setDialog({ kind: 'viz' }) },
            { label: 'Add dashboard component…', action: () => setDialog({ kind: 'component' }), hint: 'Image · link · button' },
            { label: 'Page templates…', action: () => setDialog({ kind: 'templates' }), hint: 'Reuse a saved page' },
            { label: 'Add page', action: addPage },
          ],
        }]
      : []),
    {
      label: 'Help',
      items: [
        { label: 'Deployment status', action: () => setDialog({ kind: 'admin' }), hint: 'health · metrics' },
        { label: 'About this build', action: () => setDialog({ kind: 'about' }) },
      ],
    },
  ];

  return (
    <div className="app">
      <div className="titlebar">
        <span className="brand-mark">✦</span>
        <span className="brand">Asteron</span>
        <span className="title-sep">—</span>
        <span className="title-file">Private Analysis</span>
        <span className="title-ds">{dataset.name}</span>
        <span className="spacer" />
        <span className="title-meta">{activePage?.title ?? 'Analysis'}</span>
        <button className="find-btn" onClick={() => setDialog({ kind: 'appearance' })} title="Theme, accent color and chart color scheme">◐ Appearance</button>
        <button className={`find-btn ${guideOpen ? 'on' : ''}`} onClick={guideOpen ? stopGuide : startGuide} title="Step through the pages in order">▸ Guide</button>
        <button className="find-btn" onClick={() => setFindOpen(true)} title="Find pages, visualizations, columns and commands (Ctrl+K)">⌕ Find</button>
        <button className="mode-btn" onClick={() => setEditing((v) => !v)} title="Switch between authoring and presentation">
          {editing ? 'Editing' : 'Viewing'} ▾
        </button>
      </div>

      <MenuBar menus={menus} />

      <div className="toolbar">
        <button className="tbtn" onClick={() => setDialog({ kind: 'data' })} title="Open CSV, JSON or endpoint data" disabled={!editing}>▤ Data source</button>
        <button className="tbtn primary" onClick={() => setDialog({ kind: 'viz' })} title="Insert a new visualization" disabled={!editing}>＋ Add visualization</button>
        <button className="tbtn" onClick={() => setDialog({ kind: 'component' })} title="Add an image, hyperlink or action button to this page" disabled={!editing}>▣ Component</button>
        <button className="tbtn" onClick={() => setDialog({ kind: 'templates' })} title="Save or reuse a page layout" disabled={!editing}>▥ Templates</button>
        <button className="tbtn icon-tbtn" onClick={undoDoc} disabled={!canUndo} title="Undo (Ctrl+Z)">↶</button>
        <button className="tbtn icon-tbtn" onClick={redoDoc} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)">↷</button>
        <button className="tbtn" onClick={exportCSV} title="Download the filtered rows as CSV">⇩ Export CSV</button>
        <span className="tb-sep" />
        <button
          className={`tbtn ${showFilters && sideTab === 'filters' ? 'on' : ''}`}
          onClick={() => { setShowFilters(true); setSideTab('filters'); }}
        >
          ⛃ Filters {filterCount ? `(${filterCount})` : ''}
        </button>
        <button
          className={`tbtn ${showFilters && sideTab === 'data' ? 'on' : ''}`}
          onClick={() => { setShowFilters(true); setSideTab('data'); }}
        >
          ▥ Data {calculatedCount ? `(${calculatedCount}ƒ)` : ''}
        </button>
        <button
          className={`tbtn ${showFilters && sideTab === 'details' ? 'on' : ''}`}
          onClick={() => { setShowFilters(true); setSideTab('details'); }}
        >
          ▦ Details {marked.size ? `(${marked.size.toLocaleString()})` : ''}
        </button>
        <button
          className={`tbtn ${showFilters && sideTab === 'stats' ? 'on' : ''}`}
          onClick={() => { setShowFilters(true); setSideTab('stats'); }}
          title="Descriptive statistics and correlation"
        >
          ∑ Stats
        </button>
        <button
          className={`tbtn ${showFilters && sideTab === 'explore' ? 'on' : ''}`}
          onClick={() => { setShowFilters(true); setSideTab('explore'); }}
          title="Local recommendations for exploring this data"
        >
          ◎ Explore
        </button>
        <button
          className={`tbtn ${showFilters && sideTab === 'process' ? 'on' : ''}`}
          onClick={() => { setShowFilters(true); setSideTab('process'); }}
          title="Control charts and process capability"
        >
          ∿ Process
        </button>
        <button
          className={`tbtn ${showFilters && sideTab === 'whatif' ? 'on' : ''}`}
          onClick={() => { setShowFilters(true); setSideTab('whatif'); }}
          title="Compare parameter scenarios"
        >
          ⇄ What-if
        </button>
        <button
          className={`tbtn ${showFilters && sideTab === 'alerts' ? 'on' : ''}`}
          onClick={() => { setShowFilters(true); setSideTab('alerts'); }}
          title="Threshold alerts over the filtered rows"
        >
          ⚠ Alerts {triggeredAlerts ? `(${triggeredAlerts})` : ''}
        </button>
        <button className="tbtn" onClick={resetFilters}>⟲ Reset filters</button>
        {marked.size > 0 && (
          <button className="marking-chip" onClick={() => setMarked(new Set())} title="Clear marking">
            {marked.size.toLocaleString()} marked ✕
          </button>
        )}
        <span className="tb-sep" />
        <div className="bm-wrap">
          <button
            className={`tbtn ${paramOpen ? 'on' : ''}`}
            onClick={() => setParamOpen((v) => !v)}
            title="Document parameters used by text areas and action buttons"
          >
            ⚙ Parameters {parameters.length ? `(${parameters.length})` : ''}
          </button>
          {paramOpen && (
            <div className="bm-pop param-pop" ref={paramPopover.ref} style={paramPopover.style}>
              <div className="bm-pop-head">
                <span>Parameters</span>
                <button className="icon-btn" onClick={() => setParamOpen(false)} title="Close parameters">✕</button>
              </div>
              {parameters.length === 0 ? (
                <p className="bm-empty">
                  Add a named value here, then reference it as {'{{param1}}'} in page text, component titles,
                  captions and button labels. Action buttons can set it too.
                </p>
              ) : (
                <div className="param-list">
                  {parameters.map((parameter, index) => (
                    <div className="param-row" key={index}>
                      <input
                        className="param-name"
                        value={parameter.name}
                        onChange={(e) => patchParameter(index, { name: e.target.value })}
                        placeholder="Name"
                        aria-label={`Parameter ${index + 1} name`}
                      />
                      <span className="param-eq" aria-hidden>=</span>
                      <input
                        className="param-value"
                        value={parameter.value}
                        onChange={(e) => patchParameter(index, { value: e.target.value })}
                        placeholder="Value"
                        aria-label={`Parameter ${index + 1} value`}
                      />
                      <button className="icon-btn" onClick={() => removeParameter(index)} title="Delete parameter">✕</button>
                    </div>
                  ))}
                </div>
              )}
              <div className="bm-add">
                <button className="tbtn primary" onClick={addParameter} disabled={!editing}>Add parameter</button>
              </div>
            </div>
          )}
        </div>
        <div className="bm-wrap">
          <button className={`tbtn ${bookmarkOpen ? 'on' : ''}`} onClick={() => setBookmarkOpen((v) => !v)} title="Capture and apply analysis bookmarks">
            ◈ Bookmarks {bookmarks.length ? `(${bookmarks.length})` : ''}
          </button>
          {bookmarkOpen && (
            <div className="bm-pop" ref={bookmarkPopover.ref} style={bookmarkPopover.style}>
              <div className="bm-pop-head">
                <span>Bookmarks</span>
                <button className="icon-btn" onClick={() => setBookmarkOpen(false)} title="Close bookmarks">✕</button>
              </div>
              <div className="bm-add">
                <input
                  value={bookmarkName}
                  onChange={(e) => setBookmarkName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addBookmark()}
                  placeholder="Bookmark name"
                />
                <button className="tbtn primary" onClick={addBookmark}>Add</button>
              </div>
              {bookmarks.length === 0 ? (
                <p className="bm-empty">Capture the current filters, marking and page layout, then return to it later.</p>
              ) : (
                <ul className="bm-list">
                  {bookmarks.map((bm) => (
                    <li key={bm.id}>
                      <button className="bm-apply" onClick={() => applyBookmark(bm)}>
                        <span className="bm-name">{bm.name}</span>
                        <span className="bm-meta">
                          {bm.marked.length.toLocaleString()} marked · {new Date(bm.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </button>
                      <button className="icon-btn" onClick={() => removeBookmark(bm.id)} title="Delete bookmark">✕</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
        <span className="spacer" />
        {mapLayers.length > 0 && (
          <button
            className="ds-pill ds-pill-button"
            title={`${mapLayers.map((layer) => layer.name).join(' · ')} — manage map layers`}
            onClick={() => setDialog({ kind: 'mapLayers' })}
          >
            Layers: {mapLayers.filter((layer) => layer.visible).length}/{mapLayers.length}
          </button>
        )}
        <span className="ds-pill" title="Active dataset">{dataset.name}</span>
        <span className="ds-meta">{dataset.rows.length.toLocaleString()} rows · {dataset.columns.length} columns</span>
      </div>

      <div className="workspace">
        <nav className="rail" aria-label="Authoring bar">
          <button className="rail-btn" title="Files and data" onClick={() => setDialog({ kind: 'data' })} disabled={!editing}>▤</button>
          <button className="rail-btn" title="Add visualization" onClick={() => setDialog({ kind: 'viz' })} disabled={!editing}>＋</button>
          <span className="rail-sep" />
          <button
            className={`rail-btn ${showFilters && sideTab === 'filters' ? 'on' : ''}`}
            title="Filter panel"
            onClick={() => { setShowFilters(true); setSideTab('filters'); }}
          >
            ⛃
          </button>
          <button
            className={`rail-btn ${showFilters && sideTab === 'data' ? 'on' : ''}`}
            title="Data in analysis"
            onClick={() => { setShowFilters(true); setSideTab('data'); }}
          >
            ▥
          </button>
          <button
            className={`rail-btn ${showFilters && sideTab === 'details' ? 'on' : ''}`}
            title="Details-on-demand"
            onClick={() => { setShowFilters(true); setSideTab('details'); }}
          >
            ▦
          </button>
          <button
            className={`rail-btn ${showFilters && sideTab === 'stats' ? 'on' : ''}`}
            title="Statistics"
            onClick={() => { setShowFilters(true); setSideTab('stats'); }}
          >
            ∑
          </button>
          <button
            className={`rail-btn ${showFilters && sideTab === 'explore' ? 'on' : ''}`}
            title="Explore recommendations"
            onClick={() => { setShowFilters(true); setSideTab('explore'); }}
          >
            ◎
          </button>
          <button
            className={`rail-btn ${showFilters && sideTab === 'process' ? 'on' : ''}`}
            title="Process control"
            onClick={() => { setShowFilters(true); setSideTab('process'); }}
          >
            ∿
          </button>
          <button
            className={`rail-btn ${showFilters && sideTab === 'whatif' ? 'on' : ''}`}
            title="What-if scenarios"
            onClick={() => { setShowFilters(true); setSideTab('whatif'); }}
          >
            ⇄
          </button>
          <button
            className={`rail-btn ${showFilters && sideTab === 'alerts' ? 'on' : ''}`}
            title="Alerts"
            onClick={() => { setShowFilters(true); setSideTab('alerts'); }}
          >
            ⚠
          </button>
          <span className="rail-sep" />
          <button className="rail-btn" title="Bookmarks" onClick={() => setBookmarkOpen((v) => !v)}>◈</button>
        </nav>

        <main className="canvas" key={appearance.palette}>
          {showText && activePage && (
            <TextAreaCard
              text={editing ? activePage.text : substituteParameters(activePage.text, parameters)}
              editing={editing}
              onChange={(v) => patchPage(activePage.id, { text: v }, `text:${activePage.id}`)}
            />
          )}
          {activePage &&
            pageComponents(activePage).map((component) => (
              <ComponentCard
                key={component.id}
                component={component}
                parameters={parameters}
                pages={pages}
                editing={editing}
                onAction={runDashboardAction}
                onEdit={() => setDialog({ kind: 'component', component })}
                onRemove={() => removeComponent(component.id)}
              />
            ))}
          {activePage?.vizzes.map((v) => (
            <VizFrame
              key={v.id}
              spec={v}
              rows={filtered}
              columns={dataset.columns}
              mapLayers={mapLayers}
              showBasemap={showMapBasemap}
              marked={marked}
              drillLevels={drills[v.id] ?? []}
              editing={editing}
              onMark={mark}
              onDrill={(level) => drillInto(v.id, level)}
              onDrillPop={(index) => drillPop(v.id, index)}
              onDrillReset={() => drillReset(v.id)}
              onDrillThrough={() => { setShowFilters(true); setSideTab('details'); }}
              onEdit={() => setDialog({ kind: 'viz', viz: v })}
              onRemove={() => removeViz(v.id)}
            />
          ))}
          {activePage && activePage.vizzes.length === 0 && pageComponents(activePage).length === 0 && (
            <div className="empty-page">
              <p>This page has no visualizations yet.</p>
              {editing && <button className="tbtn primary" onClick={() => setDialog({ kind: 'viz' })}>＋ Add visualization</button>}
            </div>
          )}
        </main>

        {showFilters && (sideTab === 'filters' ? (
          <FilterPanel
            key={dataset.name + dataset.rows.length}
            dataset={dataset}
            filters={filters}
            onChange={changeFilter}
            onReset={resetFilters}
            onClose={() => setShowFilters(false)}
            onTab={setSideTab}
            detailCount={marked.size}
          />
        ) : sideTab === 'data' ? (
          <DataPanel
            dataset={dataset}
            editing={editing}
            filterCount={filterCount}
            onTab={setSideTab}
            onClose={() => setShowFilters(false)}
            onAddColumn={() => setDialog({ kind: 'calc' })}
            onRemoveColumn={removeCalculatedColumn}
            onMarkRows={(ids) => setMarked(new Set(ids))}
            tables={doc.tables}
            onAddReference={() => setDialog({ kind: 'data', reference: true })}
          />
        ) : sideTab === 'details' ? (
          <DetailsPanel
            rows={filtered}
            columns={dataset.columns}
            marked={marked}
            onClearMarking={() => setMarked(new Set())}
            onTab={setSideTab}
            onClose={() => setShowFilters(false)}
          />
        ) : sideTab === 'process' ? (
          <ProcessPanel
            rows={filtered}
            columns={dataset.columns}
            onTab={setSideTab}
            onClose={() => setShowFilters(false)}
          />
        ) : sideTab === 'whatif' ? (
          <ScenarioPanel
            rows={filtered}
            columns={dataset.columns}
            onTab={setSideTab}
            onClose={() => setShowFilters(false)}
          />
        ) : sideTab === 'explore' ? (
          <ExplorePanel
            rows={filtered}
            columns={dataset.columns}
            editing={editing}
            aiKey={aiKey}
            aiModel={aiModel}
            onAiKey={setAiKey}
            onAiModel={setAiModel}
            onAddViz={(viz) => {
              const id = `viz-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
              saveViz({ ...viz, id });
              flash(`Added "${viz.title}" to ${activePage?.title ?? 'this page'}.`);
            }}
            onTab={setSideTab}
            onClose={() => setShowFilters(false)}
          />
        ) : sideTab === 'alerts' ? (
          <AlertsPanel
            alerts={alerts}
            states={alertStates}
            columns={dataset.columns}
            editing={editing}
            onAlerts={updateAlerts}
            onTab={setSideTab}
            onClose={() => setShowFilters(false)}
          />
        ) : (
          <StatisticsPanel
            rows={filtered}
            columns={dataset.columns}
            marked={marked}
            mapLayers={mapLayers}
            onMark={mark}
            onTab={setSideTab}
            onClose={() => setShowFilters(false)}
          />
        ))}
      </div>

      <div className="tabs">
        {pages.map((p) =>
          renaming?.id === p.id ? (
            <input
              key={p.id}
              className="tab-rename"
              autoFocus
              value={renaming.value}
              onChange={(e) => setRenaming({ id: p.id, value: e.target.value })}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename();
                if (e.key === 'Escape') setRenaming(null);
              }}
            />
          ) : (
            <button
              key={p.id}
              className={`tab ${p.id === activePage?.id ? 'active' : ''}`}
              onClick={() => setActivePageId(p.id)}
              onDoubleClick={() => editing && setRenaming({ id: p.id, value: p.title })}
              title="Double-click to rename"
            >
              {p.title}
              {editing && pages.length > 1 && (
                <span
                  className="tab-close"
                  title="Close page"
                  onClick={(e) => { e.stopPropagation(); closePage(p.id); }}
                >
                  ✕
                </span>
              )}
            </button>
          )
        )}
        {editing && <button className="tab-add" onClick={addPage} title="Add page">＋</button>}
      </div>

      <div className="statusbar">
        {urlSource && (
          <span className="status-refresh">
            <span className={`live-badge live-${liveState(urlSource)}`} title={`Live source state: ${liveState(urlSource)}`}>
              {liveState(urlSource)}
            </span>
            <span aria-live="polite">{refreshSummary(urlSource)}</span>
            <select
              value={urlSource.intervalSeconds}
              onChange={(e) => setUrlSource({ ...urlSource, intervalSeconds: Number(e.target.value) })}
              aria-label="Live refresh interval"
            >
              {[0, 5, 15, 30, 60, 300, 900].map((seconds) => (
                <option key={seconds} value={seconds}>
                  {seconds ? `every ${seconds < 60 ? `${seconds}s` : `${seconds / 60}m`}` : 'manual only'}
                </option>
              ))}
            </select>
            <select
              value={urlSource.mode}
              onChange={(e) => setUrlSource({ ...urlSource, mode: e.target.value as LiveMode })}
              aria-label="Live mode"
            >
              <option value="replace">Replace rows</option>
              <option value="append">Append rows</option>
            </select>
            {urlSource.mode === 'append' && (
              <select
                value={urlSource.keyColumn}
                onChange={(e) => setUrlSource({ ...urlSource, keyColumn: e.target.value })}
                aria-label="Live key column"
                title="Skip incoming rows whose key already exists"
              >
                <option value="">No key</option>
                {dataset.columns.map((column) => (
                  <option key={column.name} value={column.name}>{column.name}</option>
                ))}
              </select>
            )}
            {urlSource.intervalSeconds > 0 && (
              <button className="tbtn" onClick={() => setUrlSource({ ...urlSource, paused: !urlSource.paused })}>
                {urlSource.paused ? 'Resume' : 'Pause'}
              </button>
            )}
            <button
              className="tbtn"
              onClick={refreshNow}
              title={`Fetch the URL again and re-apply preparation. Buffer ${urlSource.maxRows.toLocaleString()} rows · ${urlSource.dropped.toLocaleString()} dropped.`}
            >
              Refresh now
            </button>
          </span>
        )}
        <span className="status-reports">
          <input
            value={reportName}
            onChange={(e) => setReportName(e.target.value)}
            placeholder="Report name"
            aria-label="Report name"
          />
          <button className="tbtn" onClick={saveReport}>Save report</button>
          <button className="tbtn" onClick={saveAnalysisDownload}>Save analysis</button>
          {activeReport && (
            <>
              <select
                value={activeReport.id}
                onChange={(e) => setActiveReportId(e.target.value)}
                aria-label="Saved report"
              >
                {reports.map((report) => (
                  <option key={report.id} value={report.id}>{report.name}</option>
                ))}
              </select>
              <select
                value={activeReport.intervalMinutes}
                onChange={(e) => updateReport({ intervalMinutes: Number(e.target.value) })}
                aria-label="Report interval"
              >
                {[0, 1, 5, 15, 30].map((minutes) => (
                  <option key={minutes} value={minutes}>{minutes ? `every ${minutes} min` : 'manual'}</option>
                ))}
              </select>
              <button className="tbtn" onClick={runActiveReport}>Run now</button>
              <span className="muted">{describeRun(activeReport)}</span>
            </>
          )}
        </span>
        <span className="status-automation">
          <span>Analysis</span>
          <select
            value={schedule.intervalMinutes}
            onChange={(e) => setSchedule({ ...schedule, intervalMinutes: Number(e.target.value) })}
            aria-label="Analysis run interval"
          >
            {[0, 1, 5, 15, 30].map((minutes) => (
              <option key={minutes} value={minutes}>{minutes ? `every ${minutes} min` : 'manual'}</option>
            ))}
          </select>
          <button className="tbtn" onClick={runAutomation} title="Re-apply the preparation and refresh the URL source">Run analysis now</button>
          <span className="muted">{describeSchedule(schedule)}</span>
        </span>
        <span>{filtered.length.toLocaleString()} of {dataset.rows.length.toLocaleString()} rows</span>
        <span>{marked.size.toLocaleString()} marked</span>
        <span>{dataset.columns.length} columns{calculatedCount ? ` · ${calculatedCount} calculated` : ''}</span>
        <span>{dataset.name}</span>
        <span className="spacer" />
        <span>{filterCount ? `${filterCount} filter${filterCount === 1 ? '' : 's'} applied` : 'no filters applied'}</span>
        <span>
          {alerts.length
            ? `${triggeredAlerts} of ${alerts.length} alert${alerts.length === 1 ? '' : 's'} triggered`
            : 'no alerts'}
        </span>
        <span>{bookmarks.length ? `${bookmarks.length} bookmark${bookmarks.length === 1 ? '' : 's'}` : 'no bookmarks'}</span>
        <span title={notice || undefined}>{notice || (canUndo ? 'Undo available' : 'Local analysis engine')}</span>
      </div>

      {guideOpen && guideList.length > 0 && (
        <GuideBar
          steps={guideList}
          index={Math.min(guideAt, guideList.length - 1)}
          onGo={goToGuideStep}
          onClose={stopGuide}
        />
      )}
      {findOpen && (
        <FindDialog
          pages={pages}
          columns={dataset.columns}
          actions={findActions}
          onNavigatePage={setActivePageId}
          onNavigateViz={navigateToViz}
          onNavigateColumn={navigateToColumn}
          onClose={() => setFindOpen(false)}
        />
      )}
      {dialog?.kind === 'data' && (
        <DataSourceDialog
          onLoad={(ds, sourceUrl) => {
            if (dialog.reference) addReferenceTable(ds);
            else loadDataset(ds);
            if (!dialog.reference && sourceUrl) {
              setUrlSource(createUrlSource(sourceUrl));
            }
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'join' && <JoinDialog dataset={dataset} onJoin={applyJoin} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'clean' && <CleanDataDialog dataset={dataset} onApply={applyClean} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'transform' && (
        <TransformDataDialog dataset={dataset} tables={doc.tables} onApply={applyTransform} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'viz' && (
        <VizDialog columns={dataset.columns} initial={dialog.viz} onSave={saveViz} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'calc' && (
        <CalculatedColumnDialog
          columns={dataset.columns}
          rows={dataset.rows}
          onSave={addCalculatedColumn}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'component' && (
        <DashboardComponentDialog
          pages={pages}
          initial={dialog.component}
          onSave={saveComponent}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'appearance' && (
        <AppearanceDialog appearance={appearance} onChange={changeAppearance} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'templates' && (
        <PageTemplatesDialog
          page={activePage}
          columns={dataset.columns}
          onApply={applyTemplatePage}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'mapLayers' && (
        <MapLayersDialog
          layers={mapLayers}
          showBasemap={showMapBasemap}
          onChange={setMapLayers}
          onBasemap={setShowMapBasemap}
          onAdd={openLayerDialog}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'admin' && <DeploymentStatusDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === 'about' && <AboutDialog info={desktopInfo} onClose={() => setDialog(null)} />}

      <input
        ref={analysisInput}
        type="file"
        accept=".asteron,.dxp,.dxp.json,.json,application/json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) openAnalysisFile(f);
          e.currentTarget.value = '';
        }}
      />
      <input
        ref={layerInput}
        type="file"
        accept=".geojson,.json,.shp,.dbf,.prj,application/geo+json"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) void openLayerFiles(files);
          e.currentTarget.value = '';
        }}
      />
    </div>
  );
}
