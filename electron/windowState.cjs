'use strict';

// Window size and position are a machine-local preference. The saved state is
// validated before use so a disconnected monitor or a damaged file cannot put
// the window off screen.
const DEFAULT_WIDTH = 1500;
const DEFAULT_HEIGHT = 940;
const MIN_WIDTH = 1080;
const MIN_HEIGHT = 680;
const MIN_OVERLAP_X = 80;
const MIN_OVERLAP_Y = 40;

function parseWindowState(raw) {
  let value;
  try {
    // A hand-edited file can carry a UTF-8 byte-order mark.
    const text = typeof raw === 'string' ? raw.replace(/^\uFEFF/, '') : raw;
    value = typeof text === 'string' ? JSON.parse(text) : text;
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const width = Number(value.width);
  const height = Number(value.height);
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null;

  const state = {
    width: Math.max(MIN_WIDTH, Math.round(width)),
    height: Math.max(MIN_HEIGHT, Math.round(height)),
    maximized: value.maximized === true,
  };
  const x = Number(value.x);
  const y = Number(value.y);
  if (Number.isFinite(x) && Number.isFinite(y)) {
    state.x = Math.round(x);
    state.y = Math.round(y);
  }
  return state;
}

function overlaps(bounds, area) {
  const overlapX = Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x);
  const overlapY = Math.min(bounds.y + bounds.height, area.y + area.height) - Math.max(bounds.y, area.y);
  return overlapX >= MIN_OVERLAP_X && overlapY >= MIN_OVERLAP_Y;
}

function isVisibleOn(bounds, workAreas) {
  if (!Array.isArray(workAreas) || typeof bounds.x !== 'number' || typeof bounds.y !== 'number') return false;
  return workAreas.some((area) => area && overlaps(bounds, area));
}

function restoreBounds(saved, workAreas) {
  if (!saved) return { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
  if (!isVisibleOn(saved, workAreas)) return { width: saved.width, height: saved.height };
  return { x: saved.x, y: saved.y, width: saved.width, height: saved.height };
}

module.exports = {
  DEFAULT_WIDTH,
  DEFAULT_HEIGHT,
  MIN_WIDTH,
  MIN_HEIGHT,
  parseWindowState,
  isVisibleOn,
  restoreBounds,
};
