import { CloudHttp, CloudProviderError, pollUntil } from '@forepath/shared/backend/util-cloud-providers';

import type { HetznerAction } from '../types/hetzner.types';

const MAX_PAGES = 20;
const PAGE_SIZE = 50;

interface RequestOptions {
  data?: unknown;
  params?: Record<string, string | number>;
}

/** Requests to the API of Hetzner Cloud with one token. */
export class HetznerApiClient {
  private readonly http: CloudHttp;

  constructor(
    private readonly apiToken: string,
    readonly pollIntervalMs: number,
  ) {
    this.http = new CloudHttp({
      baseUrl: 'https://api.hetzner.cloud/v1',
      provider: 'Hetzner',
      secrets: [apiToken],
      readError: (body) => (body as { error?: { message?: string; code?: string } } | undefined)?.error ?? {},
    });
  }

  async request<T>(method: 'GET' | 'POST' | 'DELETE', path: string, options: RequestOptions = {}): Promise<T> {
    const { data } = await this.http.request<T>(method, path, {
      ...options,
      headers: { Authorization: `Bearer ${this.apiToken}` },
    });

    return data;
  }

  async listAll<T>(path: string, key: string, params: Record<string, string> = {}): Promise<T[]> {
    const items: T[] = [];
    let page: number | null = 1;

    for (let requests = 0; page !== null && requests < MAX_PAGES; requests++) {
      const data: Record<string, unknown> = await this.request('GET', path, {
        params: { ...params, per_page: PAGE_SIZE, page },
      });
      const { pagination } = (data['meta'] ?? {}) as { pagination?: { next_page?: number | null } };

      items.push(...((data[key] as T[] | undefined) ?? []));
      page = pagination?.next_page ?? null;
    }

    return items;
  }

  /** Starts an action of a server and waits for its end. */
  async runAction(path: string, data: unknown, timeoutMs: number): Promise<void> {
    let { action } = await this.request<{ action?: HetznerAction }>('POST', path, { data });

    if (!action) return;

    const { id } = action;

    await pollUntil(
      async () => {
        if (action?.status === 'error') {
          throw new CloudProviderError(
            'failed',
            `Hetzner action failed: ${action.error?.message ?? 'no reason given'}`,
          );
        }

        if (action?.status === 'success') return true;

        ({ action } = await this.request<{ action?: HetznerAction }>('GET', `/actions/${id}`));

        return action?.status === 'success' ? true : undefined;
      },
      { intervalMs: this.pollIntervalMs, timeoutMs, description: 'an action of Hetzner' },
    );
  }
}
