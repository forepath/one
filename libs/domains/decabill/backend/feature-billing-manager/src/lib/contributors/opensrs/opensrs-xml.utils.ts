/** The OPS envelope of OpenSRS: nested associative arrays, lists and scalars. */
export type OpsValue = string | OpsValue[] | { [key: string]: OpsValue };

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function unescapeXml(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (raw, name: string) => {
    if (name[0] !== '#') return ENTITIES[name] ?? raw;

    const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));

    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : raw;
  });
}

function serialize(value: OpsValue): string {
  if (typeof value === 'string') return escapeXml(value);

  const entries = Array.isArray(value)
    ? value.map((entry, index) => [String(index), entry] as const)
    : Object.entries(value);
  const items = entries.map(([key, entry]) => `<item key="${escapeXml(key)}">${serialize(entry)}</item>`).join('');

  return Array.isArray(value) ? `<dt_array>${items}</dt_array>` : `<dt_assoc>${items}</dt_assoc>`;
}

export function buildOpsRequest(action: string, object: string, attributes: Record<string, OpsValue>): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="no"?><!DOCTYPE OPS_envelope SYSTEM "ops.dtd"><OPS_envelope><header><version>0.9</version></header><body><data_block>${serialize(
    { protocol: 'XCP', action, object, attributes },
  )}</data_block></body></OPS_envelope>`;
}

/**
 * Reads the data block. Only the tags of the envelope are known and entities of the document are never expanded, so
 * nothing outside the answer is read. Null when it is not an envelope.
 */
export function parseOpsResponse(xml: string): Record<string, OpsValue> | null {
  const start = xml.indexOf('<data_block>');
  const end = xml.lastIndexOf('</data_block>');

  if (start < 0 || end < start) return null;

  const tokens = xml.slice(start + '<data_block>'.length, end).match(/<!--[\s\S]*?-->|<[^>]+>|[^<]+/g) ?? [];
  let position = 0;
  const read = (): OpsValue => {
    let text = '';

    while (position < tokens.length) {
      const token = tokens[position];

      if (token === '<dt_assoc>' || token === '<dt_array>') {
        position++;

        return readItems(token === '<dt_array>');
      }

      if (token.startsWith('</')) break;

      if (!token.startsWith('<')) text += token;

      position++;
    }

    return unescapeXml(text.trim());
  };
  const readItems = (list: boolean): OpsValue => {
    const entries: Array<[string, OpsValue]> = [];

    while (position < tokens.length) {
      const token = tokens[position++];

      if (token === '</dt_assoc>' || token === '</dt_array>') break;

      const key = /^<item\s+key\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(token);

      if (!key) continue;

      entries.push([unescapeXml(key[1] ?? key[2]), token.endsWith('/>') ? '' : read()]);

      while (position < tokens.length && tokens[position] !== '</item>' && !token.endsWith('/>')) position++;

      if (!token.endsWith('/>')) position++;
    }

    return list
      ? entries.sort(([a], [b]) => Number(a) - Number(b)).map(([, value]) => value)
      : Object.assign(Object.create(null) as Record<string, OpsValue>, Object.fromEntries(entries));
  };
  const value = read();

  return typeof value === 'object' && !Array.isArray(value) ? value : null;
}
