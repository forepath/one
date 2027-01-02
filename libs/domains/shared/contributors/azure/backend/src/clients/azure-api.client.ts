import {
  CloudHttp,
  CloudProviderError,
  delay,
  pollUntil,
  requirePattern,
  retryAfterMs,
} from '@forepath/shared/backend/util-cloud-providers';
import type { AxiosResponse } from 'axios';

import { CAPACITY_CODES, EXPLANATIONS, GUID, OPERATION_TIMEOUT_MS } from '../constants/azure.constants';
import type { AzureCredentials, AzureOperation } from '../types/azure.types';
import { operationPath } from '../utils/azure.utils';

/** Access to one subscription: sign-in, requests to the management API and its asynchronous operations. */
export class AzureApiClient {
  readonly subscriptionPath: string;
  private readonly management: CloudHttp;
  private readonly login: CloudHttp;
  private token: { value: string; expiresAt: number } | null = null;

  constructor(
    private readonly credentials: AzureCredentials,
    private readonly pollIntervalMs: number,
  ) {
    requirePattern(credentials.tenantId, GUID, 'Azure tenant ID');
    requirePattern(credentials.clientId, GUID, 'Azure client ID');
    this.subscriptionPath = `/subscriptions/${requirePattern(credentials.subscriptionId, GUID, 'Azure subscription ID')}`;

    const secrets = [credentials.clientSecret];

    this.management = new CloudHttp({
      baseUrl: 'https://management.azure.com',
      provider: 'Azure',
      secrets,
      readError: (body) => {
        const error = (body as { error?: { code?: string; message?: string } } | undefined)?.error;

        return { message: (error?.code && EXPLANATIONS[error.code]) || error?.message, code: error?.code };
      },
    });
    this.login = new CloudHttp({
      baseUrl: 'https://login.microsoftonline.com',
      provider: 'Azure sign-in',
      secrets,
      readError: (body) => {
        const error = body as { error?: string } | undefined;

        return { message: error?.error, code: error?.error };
      },
    });
  }

  async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now()) {
      return this.token.value;
    }

    const { tenantId, clientId, clientSecret } = this.credentials;
    const { data } = await this.login.request<{ access_token?: string; expires_in?: number }>(
      'POST',
      `/${tenantId}/oauth2/v2.0/token`,
      {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        data: new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: clientId,
          client_secret: clientSecret,
          scope: 'https://management.azure.com/.default',
        }).toString(),
      },
    );

    if (!data.access_token) {
      throw new CloudProviderError('credentials', 'Azure sign-in returned no token');
    }

    this.token = {
      value: data.access_token,
      expiresAt: Date.now() + Math.max(60, (data.expires_in ?? 3600) - 300) * 1000,
    };

    return this.token.value;
  }

  async request<T = unknown>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    apiVersion: string,
    data?: unknown,
    params: Record<string, string> = {},
  ): Promise<AxiosResponse<T>> {
    try {
      return await this.management.request<T>(method, path, {
        // Actions without a body still need a content length.
        data: method === 'POST' ? (data ?? {}) : data,
        params: { 'api-version': apiVersion, ...params },
        headers: { Authorization: `Bearer ${await this.accessToken()}` },
      });
    } catch (error) {
      if (error instanceof CloudProviderError && error.providerCode && CAPACITY_CODES.has(error.providerCode)) {
        throw new CloudProviderError('capacity', error.message, error.providerCode);
      }

      // Azure names client, scope and subscription here, and customers may see the text.
      if (error instanceof CloudProviderError && error.code === 'forbidden') {
        throw new CloudProviderError(
          'forbidden',
          'Azure request failed: the application lacks a required permission',
          error.providerCode,
        );
      }

      throw error;
    }
  }

  /** Runs a request and follows its asynchronous operation until it finished. */
  async requestAndWait(
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    apiVersion: string,
    data?: unknown,
    timeoutMs = OPERATION_TIMEOUT_MS,
  ): Promise<void> {
    const response = await this.request<{ properties?: { provisioningState?: string } }>(
      method,
      path,
      apiVersion,
      data,
    );
    const operation = operationPath(response.headers?.['azure-asyncoperation']);
    const location = operationPath(response.headers?.['location']);

    if (operation) {
      await this.followOperation(operation, response.headers?.['retry-after'], timeoutMs);
    } else if (response.status === 202 && location) {
      await this.followLocation(location, response.headers?.['retry-after'], timeoutMs);
    }
  }

  private async followOperation(operation: AzureOperation, retryAfter: unknown, timeoutMs: number): Promise<void> {
    await pollUntil(
      async () => {
        await this.pause(retryAfter);

        const { data } = await this.management.request<{
          status?: string;
          error?: { code?: string; message?: string };
        }>('GET', operation.path, {
          params: operation.params,
          headers: { Authorization: `Bearer ${await this.accessToken()}` },
        });

        if (data.status === 'Succeeded') {
          return true;
        }

        if (data.status === 'Failed' || data.status === 'Canceled') {
          const code = data.error?.code ?? '';
          const detail = EXPLANATIONS[code] ?? data.error?.message?.replace(/\s+/g, ' ').slice(0, 300) ?? data.status;

          throw new CloudProviderError(
            CAPACITY_CODES.has(code) ? 'capacity' : 'failed',
            `Azure request failed: ${detail}`,
            code || undefined,
          );
        }

        return undefined;
      },
      { intervalMs: this.pollIntervalMs, timeoutMs, description: 'the Azure operation' },
    );
  }

  private async followLocation(operation: AzureOperation, retryAfter: unknown, timeoutMs: number): Promise<void> {
    await pollUntil(
      async () => {
        await this.pause(retryAfter);

        const { status } = await this.management.request('GET', operation.path, {
          params: operation.params,
          headers: { Authorization: `Bearer ${await this.accessToken()}` },
        });

        return status === 202 ? undefined : true;
      },
      { intervalMs: this.pollIntervalMs, timeoutMs, description: 'the Azure operation' },
    );
  }

  /** Azure asks for at least `Retry-After` seconds; the regular interval comes on top. */
  private async pause(retryAfter: unknown): Promise<void> {
    const extra = retryAfterMs(retryAfter, 0) - this.pollIntervalMs;

    if (extra > 0) {
      await delay(extra);
    }
  }
}
