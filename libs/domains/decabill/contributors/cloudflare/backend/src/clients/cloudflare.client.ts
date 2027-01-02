import { DnsProviderError } from '@forepath/decabill/backend/util-contributor-host';
import { Logger } from '@nestjs/common';
import axios, { type AxiosError, type AxiosRequestConfig } from 'axios';

import type { CloudflareEnvelope } from '../types/cloudflare.types';

const API_BASE = 'https://api.cloudflare.com/client/v4';
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_ERROR_MESSAGE_LENGTH = 300;

/** Requests to the API of Cloudflare. The token is read for every request. */
export class CloudflareClient {
  private readonly logger = new Logger(CloudflareClient.name);

  constructor(private readonly token: () => string) {}

  async request<T>(config: AxiosRequestConfig): Promise<T> {
    return (await this.requestEnvelope<T>(config)).result;
  }

  async requestEnvelope<T>(config: AxiosRequestConfig): Promise<CloudflareEnvelope<T>> {
    const token = this.token();

    if (!token) {
      throw new DnsProviderError('Cloudflare DNS is not configured (CLOUDFLARE_API_TOKEN)', false);
    }

    try {
      const response = await axios.request<CloudflareEnvelope<T>>({
        ...config,
        baseURL: API_BASE,
        timeout: REQUEST_TIMEOUT_MS,
        maxRedirects: 0,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });

      return response.data;
    } catch (error) {
      throw this.toProviderError(error as AxiosError<CloudflareEnvelope<unknown>>);
    }
  }

  private toProviderError(error: AxiosError<CloudflareEnvelope<unknown>>): DnsProviderError {
    const status = error.response?.status;
    const providerMessage = error.response?.data?.errors
      ?.map((entry) => entry.message)
      .filter((message): message is string => typeof message === 'string' && message.length > 0)
      .join('; ');
    const message = (providerMessage || error.message || 'Cloudflare request failed').slice(
      0,
      MAX_ERROR_MESSAGE_LENGTH,
    );
    const retryable = status === undefined || status === 429 || status >= 500;

    if (retryable) {
      this.logger.warn(`Cloudflare request failed (${status ?? 'network'}): ${message}`);
    }

    return new DnsProviderError(`Cloudflare: ${message}`, retryable, status);
  }
}
