import { describe, expect, it } from 'vitest';
import { checkEmbedUrl, embedFrameKey } from '../src/lib/embed';

describe('embedded page URLs', () => {
  it('accepts http and https pages and returns the host', () => {
    expect(checkEmbedUrl('https://example.com/report?id=1')).toMatchObject({
      ok: true,
      host: 'example.com',
    });
    expect(checkEmbedUrl(' http://127.0.0.1:5273/panel ')).toMatchObject({ ok: true, host: '127.0.0.1:5273' });
  });

  it('rejects script, data, file and credential URLs', () => {
    expect(checkEmbedUrl('javascript:alert(1)')).toMatchObject({ ok: false });
    expect(checkEmbedUrl('data:text/html,<b>x</b>')).toMatchObject({ ok: false });
    expect(checkEmbedUrl('file:///C:/secret.html')).toMatchObject({ ok: false });
    expect(checkEmbedUrl('https://user:secret@example.com/')).toMatchObject({ ok: false });
    expect(checkEmbedUrl('example.com')).toMatchObject({ ok: false });
    expect(checkEmbedUrl('')).toMatchObject({ ok: false });
  });

  it('gives a new frame key when the URL changes', () => {
    expect(embedFrameKey('https://example.com/a')).toBe(embedFrameKey('https://example.com/a'));
    expect(embedFrameKey('https://example.com/a')).not.toBe(embedFrameKey('https://example.com/b'));
  });
});
