import type { LogToken } from '../types/log-token.types';

import { highlightLogLine } from './log-highlight.utils';

const kinds = (tokens: LogToken[]) => tokens.filter((token) => token.kind !== 'text').map((t) => [t.kind, t.text]);

describe('highlightLogLine', () => {
  it('highlights an nginx access line', () => {
    const line =
      '2026-12-14T12:54:55.022268481Z 35.206.181.15 - - [14/Dec/2026:12:54:55 +0000] "GET /files/ HTTP/1.1" 404 154 "-" "Mozilla/5.0"';
    const tokens = highlightLogLine(line);

    expect(tokens.map((token) => token.text).join('')).toBe(line);
    expect(kinds(tokens)).toEqual([
      ['timestamp', '2026-12-14T12:54:55.022268481Z '],
      ['ip', '35.206.181.15'],
      ['method', 'GET '],
      ['status-client', '404'],
      ['string', '"-"'],
      ['string', '"Mozilla/5.0"'],
    ]);
  });

  it('marks log levels', () => {
    expect(kinds(highlightLogLine('2026/12/14 12:54:55 [error] 29#29: open() failed'))).toEqual([['error', '[error]']]);
    expect(kinds(highlightLogLine('level=WARN msg=slow'))).toEqual([['warn', 'WARN']]);
    expect(kinds(highlightLogLine('INFO ready, DEBUG details'))).toEqual([
      ['info', 'INFO'],
      ['debug', 'DEBUG'],
    ]);
  });

  it('keeps plain lines (and HTML-like text) as text', () => {
    expect(highlightLogLine('<script>alert(1)</script> started')).toEqual([
      { kind: 'text', text: '<script>alert(1)</script> started' },
    ]);
    expect(highlightLogLine('')).toEqual([]);
  });
});
