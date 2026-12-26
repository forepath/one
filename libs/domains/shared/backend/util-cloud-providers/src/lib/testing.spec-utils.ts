import axios, { type AxiosRequestConfig } from 'axios';

export interface FakeResponse {
  status?: number;
  data?: unknown;
  headers?: Record<string, string>;
}

/** Answers `axios.request` from a handler and records every request. */
export function fakeHttp(handler: (method: string, url: string, config: AxiosRequestConfig) => FakeResponse) {
  const requests: Array<{ method: string; url: string; config: AxiosRequestConfig }> = [];

  jest.spyOn(axios, 'request').mockImplementation(async (config: AxiosRequestConfig) => {
    const method = String(config.method);
    const url = String(config.url);

    requests.push({ method, url, config });

    const response = { status: 200, headers: {}, data: {}, ...handler(method, url, config) };

    if (response.status >= 400) {
      throw Object.assign(new Error(`HTTP ${response.status}`), { response });
    }

    return response as never;
  });

  return requests;
}
