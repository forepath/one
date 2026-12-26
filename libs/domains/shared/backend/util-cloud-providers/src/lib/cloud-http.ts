import axios, { type AxiosError, type AxiosRequestConfig, type AxiosResponse } from 'axios';

import { CloudProviderError, codeForHttpStatus, safeProviderMessage } from './cloud-provider.error';

const REQUEST_TIMEOUT_MS = 30_000;
const MAX_THROTTLE_RETRIES = 3;
const MAX_RETRY_AFTER_MS = 30_000;

export interface CloudHttpOptions {
  baseUrl: string;
  provider: string;
  /** Values removed from every error message. */
  secrets: readonly string[];
  /** Reads the provider's error text and code from a response body. */
  readError: (body: unknown) => { message?: string; code?: string };
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Small JSON client for provider REST APIs: fixed base URL, no redirects (credentials never follow one), waits for
 * `Retry-After` when throttled and turns failures into {@link CloudProviderError}.
 */
export class CloudHttp {
  constructor(private readonly options: CloudHttpOptions) {}

  async request<T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    request: { data?: unknown; params?: Record<string, string | number>; headers?: Record<string, string> } = {},
  ): Promise<AxiosResponse<T>> {
    const config: AxiosRequestConfig = {
      method,
      url: `${this.options.baseUrl}${path}`,
      data: request.data,
      params: request.params,
      headers: request.headers,
      timeout: REQUEST_TIMEOUT_MS,
      maxRedirects: 0,
    };

    for (let attempt = 0; ; attempt++) {
      try {
        return await axios.request<T>(config);
      } catch (error) {
        const response = (error as AxiosError).response;

        // A throttled request was not executed, so repeating it is safe for every method.
        if (response?.status === 429 && attempt < MAX_THROTTLE_RETRIES) {
          await delay(retryAfterMs(response.headers?.['retry-after'], (attempt + 1) * 1000));
          continue;
        }

        throw this.toError(error as AxiosError);
      }
    }
  }

  private toError(error: AxiosError): CloudProviderError {
    const status = error.response?.status;
    const { message, code } = error.response ? this.options.readError(error.response.data) : {};
    const detail = safeProviderMessage(message, this.options.secrets);
    const suffix = detail ? `: ${detail}` : status ? ` (HTTP ${status})` : ': the API could not be reached';

    return new CloudProviderError(
      codeForHttpStatus(status),
      `${this.options.provider} request failed${suffix}`,
      safeProviderMessage(code, this.options.secrets) || undefined,
    );
  }
}

export function retryAfterMs(header: unknown, fallbackMs: number): number {
  const seconds = Number(header);

  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, MAX_RETRY_AFTER_MS) : fallbackMs;
}

/**
 * Creates a server; when the answer got lost (time-out, server error), looks for the server under its unique mark, as
 * it may exist and cost money although the request failed.
 */
export async function createOrRecover(
  create: () => Promise<string>,
  find: () => Promise<string | undefined>,
  intervalMs: number,
): Promise<string> {
  try {
    return await create();
  } catch (error) {
    if (!(error instanceof CloudProviderError) || error.code !== 'unavailable') {
      throw error;
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      await delay(intervalMs);

      const serverId = await find().catch(() => undefined);

      if (serverId) {
        return serverId;
      }
    }

    throw error;
  }
}

/** Polls until `check` returns a value; throws a `timeout` error otherwise. */
export async function pollUntil<T>(
  check: () => Promise<T | undefined>,
  options: { intervalMs: number; timeoutMs: number; description: string },
): Promise<T> {
  const deadline = Date.now() + options.timeoutMs;

  for (;;) {
    const result = await check();

    if (result !== undefined) {
      return result;
    }

    if (Date.now() + options.intervalMs > deadline) {
      throw new CloudProviderError('timeout', `Timed out waiting for ${options.description}`);
    }

    await delay(options.intervalMs);
  }
}
