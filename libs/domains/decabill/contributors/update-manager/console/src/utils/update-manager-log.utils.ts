import type { UpdateManagerLogToken, UpdateManagerLogTokenKind } from '../types/update-manager-log.types';

/** Prefix of `docker logs --timestamps`: RFC 3339 with nanoseconds, followed by one space. */
const DOCKER_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})\s/;
/** Ordered alternatives; the first group that matches decides the kind. */
const TOKEN_PATTERN = new RegExp(
  [
    String.raw`(\b(?:ERROR|ERR|FATAL|CRIT(?:ICAL)?|PANIC|EMERG|ALERT|error|fatal|panic|crit)\b|\[error\]|\[crit\]|\[alert\]|\[emerg\])`,
    String.raw`(\b(?:WARN(?:ING)?|warn(?:ing)?)\b|\[warn\])`,
    String.raw`(\b(?:INFO|NOTICE|info|notice)\b|\[info\]|\[notice\])`,
    String.raw`(\b(?:DEBUG|TRACE|debug|trace)\b|\[debug\])`,
    String.raw`("(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) [^"]{0,2000}"|\b(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)(?= /))`,
    String.raw`((?<=" |HTTP\/\d(?:\.\d)? )[1-5]\d\d\b)`,
    String.raw`(\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b)`,
    String.raw`("(?:[^"\\]|\\.){0,200}")`,
  ].join('|'),
  'g',
);
const GROUP_KINDS: Array<UpdateManagerLogTokenKind | 'status' | 'method'> = [
  'error',
  'warn',
  'info',
  'debug',
  'method',
  'status',
  'ip',
  'string',
];

function statusKind(code: string): UpdateManagerLogTokenKind {
  switch (code[0]) {
    case '2':
      return 'status-ok';
    case '3':
      return 'status-redirect';
    case '4':
      return 'status-client';
    case '5':
      return 'status-server';
    default:
      return 'text';
  }
}

/** Splits one log line into highlighted tokens (plain text stays `text`; the line is never interpreted as HTML). */
export function highlightLogLine(line: string): UpdateManagerLogToken[] {
  const tokens: UpdateManagerLogToken[] = [];
  let rest = line;
  const timestamp = DOCKER_TIMESTAMP.exec(rest);

  if (timestamp) {
    tokens.push({ kind: 'timestamp', text: timestamp[0] });
    rest = rest.slice(timestamp[0].length);
  }

  let last = 0;

  for (const match of rest.matchAll(TOKEN_PATTERN)) {
    const index = match.index ?? 0;
    const group = match.slice(1).findIndex((value) => value !== undefined);
    const kind = GROUP_KINDS[group];

    if (index > last) tokens.push({ kind: 'text', text: rest.slice(last, index) });

    if (kind === 'method' && match[0].startsWith('"')) {
      // A quoted request line ("GET /path HTTP/1.1"): highlight the method, keep path and protocol plain.
      const method = match[0].slice(1, match[0].indexOf(' ') + 1);

      tokens.push(
        { kind: 'text', text: '"' },
        { kind: 'method', text: method },
        { kind: 'text', text: match[0].slice(1 + method.length) },
      );
    } else {
      tokens.push({ kind: kind === 'status' ? statusKind(match[0]) : (kind ?? 'text'), text: match[0] });
    }

    last = index + match[0].length;
  }

  if (last < rest.length) tokens.push({ kind: 'text', text: rest.slice(last) });

  return tokens;
}

/** The lines of an output, without the empty one after the last line break. */
export function highlightLogLines(output: string): UpdateManagerLogToken[][] {
  return output
    .replace(/\r/g, '')
    .split('\n')
    .filter((line, index, all) => !(index === all.length - 1 && line === ''))
    .map((line) => highlightLogLine(line));
}
