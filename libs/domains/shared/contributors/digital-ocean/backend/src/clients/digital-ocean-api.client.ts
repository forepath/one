import { CloudHttp, CloudProviderError, pollUntil } from '@forepath/shared/backend/util-cloud-providers';

import type { DigitalOceanAction } from '../types/digital-ocean.types';

const MAX_PAGES = 20;
const PAGE_SIZE = 200;

interface RequestOptions {
  data?: unknown;
  params?: Record<string, string | number>;
}

/** Requests to the API of DigitalOcean with one token. */
export class DigitalOceanApiClient {
  private readonly http: CloudHttp;

  constructor(
    private readonly apiToken: string,
    readonly pollIntervalMs: number,
  ) {
    this.http = new CloudHttp({
      baseUrl: 'https://api.digitalocean.com/v2',
      provider: 'DigitalOcean',
      secrets: [apiToken],
      readError: (body) => {
        const { id, message } = (body ?? {}) as { id?: string; message?: string };

        return { code: id, message };
      },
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

    for (let page = 1; page <= MAX_PAGES; page++) {
      const data = await this.request<Record<string, unknown>>('GET', path, {
        params: { ...params, per_page: PAGE_SIZE, page },
      });
      const links = data['links'] as { pages?: { next?: string } } | undefined;

      items.push(...((data[key] as T[] | undefined) ?? []));

      if (!links?.pages?.next) break;
    }

    return items;
  }

  async startAction(serverPath: string, data: { type: string } & Record<string, unknown>): Promise<number | undefined> {
    const { action } = await this.request<{ action?: DigitalOceanAction }>('POST', `${serverPath}/actions`, { data });

    return action?.id;
  }

  async waitForAction(id: number, timeoutMs: number): Promise<void> {
    await pollUntil(
      async () => {
        const { action } = await this.request<{ action?: DigitalOceanAction }>('GET', `/actions/${id}`);

        if (action?.status === 'errored') {
          throw new CloudProviderError('failed', `DigitalOcean action ${id} failed`);
        }

        return action?.status === 'completed' ? true : undefined;
      },
      { intervalMs: this.pollIntervalMs, timeoutMs, description: `DigitalOcean action ${id}` },
    );
  }
}
