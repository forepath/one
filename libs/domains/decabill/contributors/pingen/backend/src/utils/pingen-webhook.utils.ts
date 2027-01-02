import type { PingenWebhookBody } from '../types/pingen.types';

export function parseWebhookBody(rawBody: string): PingenWebhookBody | null {
  try {
    const parsed = JSON.parse(rawBody) as unknown;

    return parsed && typeof parsed === 'object' ? (parsed as PingenWebhookBody) : null;
  } catch {
    return null;
  }
}
