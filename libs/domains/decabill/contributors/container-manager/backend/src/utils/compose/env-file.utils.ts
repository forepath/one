import { ComposeDocumentError } from './compose-document-error.utils';

const ENV_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** Would change how Docker or the shell itself run; `_dcb_`: values of our own scripts. */
const RESERVED_ENV_KEYS = /^(PATH|IFS|HOME|ENV|BASH_ENV|SHELL|LD_.*|DOCKER_.*|_dcb_.*|_DCB_.*)$/;
const ENV_ESCAPES: Readonly<Record<string, string>> = { n: '\n', r: '\r', t: '\t', '"': '"', '\\': '\\', $: '$' };

/** Value behind `KEY=` (trimmed). Reads every character once: the text comes from users and may be long. */
function envValue(raw: string): string {
  const quote = raw[0];

  if (quote === '"' || quote === "'") {
    const parts: string[] = [];

    for (let index = 1; index < raw.length; index += 1) {
      const char = raw[index] as string;

      if (char === quote) {
        if (isCommentOrEnd(raw, index + 1)) return parts.join('');

        break;
      }

      if (char !== '\\' || index + 1 >= raw.length) {
        parts.push(char);
        continue;
      }

      const next = raw[index + 1] as string;

      // Only double quotes resolve escapes; behind a backslash no quote ends the value in either.
      parts.push(quote === '"' ? (ENV_ESCAPES[next] ?? char + next) : char + next);
      index += 1;
    }
  }

  for (let index = raw.indexOf('#'); index > 0; index = raw.indexOf('#', index + 1)) {
    if (isSpace(raw[index - 1] as string)) return raw.slice(0, index).trimEnd();
  }

  return raw;
}

function isSpace(char: string): boolean {
  return char.trim() === '';
}

/** Nothing behind the closing quote, or white space and a comment. */
function isCommentOrEnd(raw: string, start: number): boolean {
  let index = start;

  while (index < raw.length && isSpace(raw[index] as string)) index += 1;

  return index >= raw.length || (index > start && raw[index] === '#');
}

/** Variables of an `.env` file as Compose reads them (comments, quotes, `export`). Throws for unusable names. */
export function parseEnvFile(text: string): Array<[string, string]> {
  const values = new Map<string, string>();

  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim().replace(/^export\s+/, '');

    if (!line || line.startsWith('#')) continue;

    const index = line.indexOf('=');
    const key = (index < 0 ? line : line.slice(0, index)).trim();

    if (!ENV_KEY_PATTERN.test(key))
      throw new ComposeDocumentError(`Invalid variable name in .env: ${key.slice(0, 40)}`);

    if (RESERVED_ENV_KEYS.test(key)) throw new ComposeDocumentError(`The variable ${key} cannot be set in .env`);

    if (index < 0) continue;

    values.set(key, envValue(line.slice(index + 1).trim()));
  }

  return [...values];
}
