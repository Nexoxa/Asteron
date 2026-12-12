'use strict';

// One-line logs for the deployment host. JSON is the default so a collector
// can ship stdout to a log database without parsing prose. No row content,
// query string, header, cookie or client address is logged.
const LEVELS = new Set(['info', 'warn', 'error']);

function createLogger(options = {}) {
  const format = options.format === 'text' ? 'text' : 'json';
  const stream = options.stream ?? process.stdout;

  return function log(entry = {}) {
    const record = {
      time: new Date().toISOString(),
      ...entry,
      level: LEVELS.has(entry.level) ? entry.level : 'info',
    };

    let line;
    if (format === 'text') {
      const detail = record.event === 'request'
        ? `${record.method ?? 'GET'} ${record.path ?? '/'} ${record.status ?? 0} ${record.durationMs ?? 0}ms id=${record.requestId ?? '-'}`
        : String(record.message ?? record.event ?? 'log');
      const error = record.error ? ` - ${String(record.error).replace(/\s+/g, ' ')}` : '';
      line = `[serve] ${record.time} ${record.level} ${detail}${error}\n`;
    } else {
      line = `${JSON.stringify(record)}\n`;
    }

    try {
      stream.write(line);
    } catch {
      // Logging must never break a request or the process.
    }
  };
}

module.exports = { createLogger };
