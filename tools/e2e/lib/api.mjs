import { assertAllowed } from './address.mjs';

export class ApiError extends Error {
  constructor(method, path, status, body) {
    super(
      `${method} ${path} answers ${status}: ${JSON.stringify(body).slice(0, 500)}`,
    );
    this.status = status;
    this.body = body;
  }
}

/** Requests to one product. Sessions add the sign-in, see `sessions.mjs`. */
export class Api {
  constructor(base, { headers = {}, request = fetch } = {}) {
    this.base = assertAllowed(base);
    this.headers = headers;
    this.request = request;
  }

  async call(method, path, body, headers = {}) {
    const response = await this.request(`${this.base}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...this.headers,
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      // A redirect could lead away from the local application
      redirect: 'manual',
    });
    const text = await response.text();
    const isJson = response.headers.get('content-type')?.includes('json');
    const content = isJson && text ? JSON.parse(text) : text;

    if (!response.ok)
      throw new ApiError(method, path, response.status, content);

    return {
      status: response.status,
      body: content,
      headers: response.headers,
    };
  }
}
