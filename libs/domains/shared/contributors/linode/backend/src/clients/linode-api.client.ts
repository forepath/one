import { CloudHttp } from '@forepath/shared/backend/util-cloud-providers';

import { MAX_PAGES } from '../constants/linode.constants';
import type { LinodeResponse } from '../types/linode.types';
import { readError } from '../utils/linode.utils';

/** Access to one account: requests with its token, lists with several pages, and errors. */
export class LinodeApiClient {
  private readonly http: CloudHttp;
  private readonly headers: Record<string, string>;

  constructor(apiToken: string) {
    this.headers = { Authorization: `Bearer ${apiToken}` };
    this.http = new CloudHttp({
      baseUrl: 'https://api.linode.com/v4',
      provider: 'Akamai (Linode)',
      secrets: [apiToken],
      readError,
    });
  }

  async request<T = unknown>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    options: { data?: unknown; params?: Record<string, string | number> } = {},
  ): Promise<LinodeResponse<T>> {
    return await this.http.request<T>(method, path, { ...options, headers: this.headers });
  }

  async listAll<T>(path: string): Promise<T[]> {
    const items: T[] = [];

    for (let page = 1; page <= MAX_PAGES; page++) {
      const { data } = await this.request<{ data?: T[]; pages?: number }>('GET', path, {
        params: { page, page_size: 500 },
      });

      items.push(...(data.data ?? []));

      if (page >= (data.pages ?? 1)) {
        break;
      }
    }

    return items;
  }
}
