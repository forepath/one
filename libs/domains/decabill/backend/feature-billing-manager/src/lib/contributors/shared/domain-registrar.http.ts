import axios, { type AxiosError, type AxiosRequestConfig } from 'axios';

import { RegistrarError } from './domain-registrar.types';

const REQUEST_TIMEOUT_MS = 30_000;
/** The connection was never made, so nothing was sent. */
const NOT_SENT_CODES: ReadonlySet<string> = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'CERT_HAS_EXPIRED',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
]);

/**
 * One request to a registrar. Answers with a status are returned as they are; failures say whether the request may have
 * been executed. Errors never carry the request, which contains credentials and personal data.
 */
export async function requestRegistrar<T>(
  registrar: string,
  config: AxiosRequestConfig,
): Promise<{ status: number; data: T; headers: Record<string, unknown> }> {
  try {
    const response = await axios.request<T>({
      timeout: REQUEST_TIMEOUT_MS,
      maxRedirects: 0,
      ...config,
      validateStatus: () => true,
    });

    if (response.status === 429) {
      throw new RegistrarError(`${registrar}: too many requests`, 'not_sent', 'rate_limited');
    }

    if (response.status >= 500) {
      throw new RegistrarError(`${registrar}: server error ${response.status}`, 'unknown', 'unreachable');
    }

    return { status: response.status, data: response.data, headers: { ...response.headers } };
  } catch (error) {
    if (error instanceof RegistrarError) throw error;

    const code = (error as AxiosError).code ?? 'network';

    throw new RegistrarError(
      `${registrar}: request failed (${code})`,
      NOT_SENT_CODES.has(code) ? 'not_sent' : 'unknown',
      'unreachable',
    );
  }
}

/** Runs calls with the same key one after the other (registrars that allow one request at a time per account). */
export class RegistrarQueue {
  private readonly tails = new Map<string, Promise<unknown>>();

  constructor(private readonly pauseMs = 0) {}

  async run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    const result = previous.then(task, task);
    const tail = result
      .catch(() => undefined)
      .then(() => (this.pauseMs > 0 ? new Promise((resolve) => setTimeout(resolve, this.pauseMs)) : undefined));

    this.tails.set(key, tail);
    void tail.then(() => {
      if (this.tails.get(key) === tail) this.tails.delete(key);
    });

    return await result;
  }
}

/** A price as registrars write it (`12.50`, `$12.50`, `--`); null when it is none. */
export function parseRegistrarPrice(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;

  const match = typeof value === 'string' ? /\d[\d,]*(?:\.\d+)?/.exec(value) : null;
  const price = match ? Number(match[0].replace(/,/g, '')) : NaN;

  return Number.isFinite(price) ? price : null;
}

/** `+4930123456` as country code and number, for registrars that want them apart. */
export function splitPhone(phone: string): { countryCode: string; number: string } {
  const digits = phone.replace(/\D/g, '');
  // Codes with one digit: 1 (North America) and 7; two digits by the ITU zones; everything else has three.
  const two = /^(2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58])/;
  const length = /^[17]/.test(digits) ? 1 : two.test(digits) ? 2 : 3;

  return { countryCode: digits.slice(0, length), number: digits.slice(length) };
}
