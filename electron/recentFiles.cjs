'use strict';

// Recent analyses are a machine-local convenience. They are never written into
// the analysis document, so a shared .asteron file cannot leak other paths.
const MAX_RECENT = 8;
const MAX_PATH = 4096;

function cleanPath(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_PATH) return '';
  return trimmed;
}

function parseRecent(raw) {
  let value;
  try {
    // A hand-edited file can carry a UTF-8 byte-order mark.
    const text = typeof raw === 'string' ? raw.replace(/^\uFEFF/, '') : raw;
    value = typeof text === 'string' ? JSON.parse(text) : text;
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const files = [];
  for (const entry of value) {
    const file = cleanPath(entry);
    if (!file) continue;
    // Windows paths are case-insensitive, and the desktop target is Windows.
    const key = file.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    files.push(file);
    if (files.length === MAX_RECENT) break;
  }
  return files;
}

function addRecent(list, filePath) {
  const file = cleanPath(filePath);
  const current = parseRecent(list);
  if (!file) return current;
  return [file, ...current.filter((entry) => entry.toLowerCase() !== file.toLowerCase())].slice(0, MAX_RECENT);
}

function removeRecent(list, filePath) {
  const file = cleanPath(filePath);
  if (!file) return parseRecent(list);
  return parseRecent(list).filter((entry) => entry.toLowerCase() !== file.toLowerCase());
}

module.exports = { MAX_RECENT, parseRecent, addRecent, removeRecent };
