import {
  asNumber,
  asRecord,
  asString,
  type ToolEmbedDiffLine,
  type ToolEmbedSearchHit,
  type ToolEmbedWebSearchHit,
} from '@forepath/agenstra/frontend/util-contributor-host';

/** Paths of a file search, one per line or as a list. */
export function parsePathList(result: unknown): string[] {
  if (typeof result === 'string') {
    return result
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith('('));
  }

  if (Array.isArray(result)) {
    return result
      .map((item) => {
        if (typeof item === 'string') {
          return item;
        }

        const rec = asRecord(item);

        return asString(rec?.['path']) ?? asString(rec?.['file']) ?? asString(rec?.['name']) ?? '';
      })
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }

  const obj = asRecord(result);
  const files = obj?.['files'] ?? obj?.['paths'] ?? obj?.['matches'];

  if (Array.isArray(files)) {
    return parsePathList(files);
  }

  return [];
}

/** Hits of a text search, as `path:line:text` or as a list. */
export function parseGrepHits(result: unknown): ToolEmbedSearchHit[] {
  if (typeof result === 'string') {
    const hits: ToolEmbedSearchHit[] = [];

    for (const line of result.split('\n')) {
      const trimmed = line.trim();

      if (!trimmed) {
        continue;
      }

      // path:line:snippet or path:snippet
      const m = /^(.+?):(\d+):(.*)$/.exec(trimmed);

      if (m) {
        hits.push({ path: m[1] ?? '', line: Number(m[2]), snippet: (m[3] ?? '').trim() });
        continue;
      }

      const m2 = /^(.+?):\s*(.*)$/.exec(trimmed);

      if (m2) {
        hits.push({ path: m2[1] ?? '', snippet: (m2[2] ?? '').trim() });
        continue;
      }

      hits.push({ path: trimmed, snippet: '' });
    }

    return hits;
  }

  if (Array.isArray(result)) {
    const hits: ToolEmbedSearchHit[] = [];

    for (const item of result) {
      if (typeof item === 'string') {
        hits.push(...parseGrepHits(item));
        continue;
      }

      const rec = asRecord(item);

      if (!rec) {
        continue;
      }

      const path = asString(rec['path']) ?? asString(rec['file']) ?? asString(rec['filename']) ?? '';
      const snippet =
        asString(rec['snippet']) ??
        asString(rec['lineText']) ??
        asString(rec['text']) ??
        asString(rec['content']) ??
        '';
      const line = asNumber(rec['line']) ?? asNumber(rec['lineNumber']) ?? asNumber(rec['line_number']);

      if (path || snippet) {
        hits.push({ path: path || '-', line, snippet });
      }
    }

    return hits;
  }

  const obj = asRecord(result);
  const matches = obj?.['matches'] ?? obj?.['hits'] ?? obj?.['results'];

  if (matches !== undefined) {
    return parseGrepHits(matches);
  }

  return [];
}

/** Hits of a web search. */
export function parseWebSearchHits(result: unknown): ToolEmbedWebSearchHit[] {
  if (typeof result === 'string') {
    try {
      return parseWebSearchHits(JSON.parse(result));
    } catch {
      return [{ title: result.slice(0, 200), snippet: result }];
    }
  }

  if (Array.isArray(result)) {
    const hits: ToolEmbedWebSearchHit[] = [];

    for (const item of result) {
      const rec = asRecord(item);

      if (!rec) {
        if (typeof item === 'string') {
          hits.push({ title: item });
        }

        continue;
      }

      hits.push({
        title: asString(rec['title']) ?? asString(rec['name']) ?? asString(rec['url']) ?? 'Result',
        url: asString(rec['url']) ?? asString(rec['link']),
        snippet: asString(rec['snippet']) ?? asString(rec['description']) ?? asString(rec['content']),
      });
    }

    return hits;
  }

  const obj = asRecord(result);
  const results = obj?.['results'] ?? obj?.['hits'] ?? obj?.['items'];

  if (results !== undefined) {
    return parseWebSearchHits(results);
  }

  return [];
}

/** Lines of a patch with what each of them does. */
export function parseUnifiedDiffLines(patchText: string): ToolEmbedDiffLine[] {
  const lines = patchText.replace(/\r\n/g, '\n').split('\n');
  const out: ToolEmbedDiffLine[] = [];

  for (const line of lines) {
    if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('diff ') || line.startsWith('@@')) {
      out.push({ kind: 'header', text: line });
    } else if (line.startsWith('+')) {
      out.push({ kind: 'add', text: line });
    } else if (line.startsWith('-')) {
      out.push({ kind: 'remove', text: line });
    } else {
      out.push({ kind: 'context', text: line });
    }
  }

  return out;
}
