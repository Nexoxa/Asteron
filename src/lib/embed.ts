/**
 * Embedded pages are opt-in. A component stores a URL only; the iframe is not
 * created until the reader presses Load, and the frame is sandboxed without
 * same-origin access, so embedded content cannot read the analysis.
 */

export type EmbedCheck =
  | { ok: true; url: string; host: string }
  | { ok: false; error: string };

export function checkEmbedUrl(raw: string | undefined): EmbedCheck {
  const value = (raw ?? '').trim();
  if (!value) return { ok: false, error: 'Add the URL of the page to embed.' };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, error: 'Enter a complete URL, for example https://example.com/report.' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, error: 'Embedded pages must use an http(s) URL.' };
  }
  if (url.username || url.password) {
    return { ok: false, error: 'Remove the user name and password from the URL.' };
  }
  if (!url.hostname) return { ok: false, error: 'The URL needs a host name.' };
  return { ok: true, url: url.toString(), host: url.host };
}

/** A stable key so a changed URL gets a fresh frame instead of a cached one. */
export function embedFrameKey(url: string): string {
  let hash = 0;
  for (let index = 0; index < url.length; index += 1) {
    hash = (hash * 31 + url.charCodeAt(index)) >>> 0;
  }
  return `embed-${hash.toString(36)}`;
}
