/** Variables in values of a compose file, as `docker stack deploy` replaces them (pure; exported for tests). */
import { ComposeDocumentError } from './container-yaml.utils';

const NAME = /^[A-Za-z_][A-Za-z0-9_]*/;
const MAX_VALUE_LENGTH = 16_384;

/**
 * `$NAME`, `${NAME}`, `${NAME:-default}`, `${NAME-default}`, `${NAME:+other}`, `${NAME+other}`, `${NAME:?error}` and
 * `$$` for a dollar sign. Unknown variables are empty, as Docker treats them.
 */
export function resolveVariables(
  value: string,
  env: ReadonlyMap<string, string>,
  depth = 0,
  maxLength = MAX_VALUE_LENGTH,
): string {
  if (!value.includes('$')) return value;

  if (depth > 5) throw new ComposeDocumentError('Variables of the compose file are nested too deeply');

  const parts: string[] = [];
  let index = 0;

  while (index < value.length) {
    const dollar = value.indexOf('$', index);

    if (dollar < 0) {
      parts.push(value.slice(index));
      break;
    }

    parts.push(value.slice(index, dollar));

    const next = value[dollar + 1];

    if (next === '$') {
      parts.push('$');
      index = dollar + 2;
      continue;
    }

    if (next === '{') {
      const end = closingBrace(value, dollar + 2);

      parts.push(expression(value.slice(dollar + 2, end), env, depth, maxLength));
      index = end + 1;
      continue;
    }

    const name = NAME.exec(value.slice(dollar + 1, dollar + 257))?.[0];

    if (!name) throw invalid(value);

    parts.push(env.get(name) ?? '');
    index = dollar + 1 + name.length;
  }

  const result = parts.join('');

  if (result.length > maxLength) throw new ComposeDocumentError('A value of the compose file is too long');

  return result;
}

/** Text as it has to be written so Docker reads exactly this value. */
export function escapeVariables(value: string): string {
  return value.replaceAll('$', '$$$$');
}

function closingBrace(value: string, start: number): number {
  let open = 1;

  for (let index = start; index < value.length; index += 1) {
    if (value[index] === '$' && value[index + 1] === '{') open += 1;
    else if (value[index] === '}') open -= 1;

    if (open === 0) return index;
  }

  throw invalid(value);
}

function expression(text: string, env: ReadonlyMap<string, string>, depth: number, maxLength: number): string {
  const name = NAME.exec(text)?.[0];

  if (!name) throw invalid(text);

  const rest = text.slice(name.length);
  const value = env.get(name);

  if (!rest) return value ?? '';

  const operator = /^:?[-+?]/.exec(rest)?.[0];

  if (!operator) throw invalid(text);

  // With a colon an empty value counts as missing.
  const set = operator.startsWith(':') ? !!value : value !== undefined;
  const other = () => resolveVariables(rest.slice(operator.length), env, depth + 1, maxLength);

  if (operator.endsWith('-')) return set ? (value as string) : other();

  if (operator.endsWith('+')) return set ? other() : '';

  if (!set) throw new ComposeDocumentError(`The variable ${name.slice(0, 60)} is required but not set`);

  return value as string;
}

function invalid(value: string): ComposeDocumentError {
  return new ComposeDocumentError(`Invalid variable in the compose file: ${value.slice(0, 60)}`);
}
