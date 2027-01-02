import { CloudHttp, CloudProviderError } from '@forepath/shared/backend/util-cloud-providers';

import { CAPACITY_CODES } from '../constants/dataforest.constants';
import { readError } from '../utils/dataforest.utils';

/** Access to one project: requests with its token, and errors. */
export class DataforestApiClient {
  private readonly http: CloudHttp;
  private readonly headers: Record<string, string>;

  constructor(apiToken: string) {
    this.headers = { Authorization: `Bearer ${apiToken}`, Accept: 'application/json' };
    this.http = new CloudHttp({
      baseUrl: 'https://api.dataforest.net/api/v1/public',
      provider: 'dataforest',
      secrets: [apiToken],
      readError,
    });
  }

  async request<T>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    options: { data?: unknown; params?: Record<string, string | number>; headers?: Record<string, string> } = {},
  ): Promise<{ data: T }> {
    try {
      return await this.http.request<T>(method, path, {
        ...options,
        headers: { ...this.headers, ...options.headers },
      });
    } catch (error) {
      // These come as 403 and 503, but neither another token nor a repeated request helps.
      if (error instanceof CloudProviderError && CAPACITY_CODES.has(error.providerCode ?? '')) {
        throw new CloudProviderError('capacity', error.message, error.providerCode);
      }

      throw error;
    }
  }
}
