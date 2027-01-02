import { TOOL_EMBED_TEXT_LIMIT } from '../constants/tool-embed.constants';

/** The value if it is an object. */
export function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return undefined;
}

/** The value if it is a text. */
export function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/** The value if it is a finite number. */
export function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** Cuts a long text and says whether it was cut. */
export function truncateText(text: string, max = TOOL_EMBED_TEXT_LIMIT): { text: string; truncated: boolean } {
  if (text.length <= max) {
    return { text, truncated: false };
  }

  return { text: `${text.slice(0, max)}\n...`, truncated: true };
}

/** The answer of a tool as text. */
export function toResultText(result: unknown): string {
  if (result === undefined || result === null) {
    return '';
  }

  if (typeof result === 'string') {
    return result;
  }

  if (typeof result === 'number' || typeof result === 'boolean') {
    return String(result);
  }

  try {
    return JSON.stringify(result, null, 2);
  } catch {
    return String(result);
  }
}
