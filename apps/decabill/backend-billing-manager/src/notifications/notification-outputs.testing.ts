import { createHash } from 'node:crypto';

const DATE = new Date('2026-08-01T10:20:30.000Z');
const LISTS = /^(items|levels|changes|addons|targets|meterCharges)$/;
const NAMES = /^(languages|applicable\w*Ids|includedTenantIds|missingFields|appliedSteps)$/;
const NUMBERS =
  /(total|net|tax|gross|amount|price|count|minutes|hours|sequence|attempts|days|level$|quantity|size|year|month|cost|charges|due$|length|index|order$|km$|rate|value$|balance|fee)/i;
const FLAGS =
  /^(is[A-Z]|has[A-Z]|bill[A-Z]\w*(?<!Type|Until|dAt)$|supplementary|acceptedByAdmin|customerReferenceRequired|locked$)/;
const ALWAYS = /(^id|Id|^createdAt|^updatedAt|^status|^kind|^number|Number|^currency|^name|^title|^type)$/;

function valueOf(owner: string, key: string, sparse: boolean): unknown {
  if (sparse && !ALWAYS.test(key)) return undefined;

  if (key === 'currency') return 'EUR';

  if (key === 'language') return 'de';

  if (LISTS.test(key)) return [example(key, sparse)];

  if (NAMES.test(key)) return [`${key}-1`];

  if (FLAGS.test(key)) return true;

  if (/(At|Date|Until|Start|End|deadline|Through|From|To)$/.test(key)) return DATE;

  if (/(Id|Number|Key|Name|Type|Ref|Reference|Url|Label)$/.test(key)) return `${owner}-${key}`;

  return NUMBERS.test(key) ? 1234.5 : `${owner}-${key}`;
}

/** A record of any kind: every field has a value that only depends on its name. Sparse ones only have the basics. */
export function example(owner: string, sparse = false): object {
  return new Proxy(
    {},
    {
      get: (_target, key) =>
        typeof key === 'symbol' || key === 'toJSON' || key === 'then' ? undefined : valueOf(owner, key, sparse),
      has: () => true,
    },
  );
}

/** Turns the stored description of an argument into the argument. */
export function revive(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(revive);

  if (!value || typeof value !== 'object') return value;

  const { $, name } = value as { $?: string; name?: string };

  if ($ === 'date') return new Date(DATE);

  if ($) return example(name ?? '', $ === 'sparse');

  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, revive(entry)]));
}

export const hashOf = (value: unknown): string =>
  createHash('sha256')
    .update(typeof value === 'string' ? value : (JSON.stringify(value) ?? 'undefined'))
    .digest('hex')
    .slice(0, 16);
