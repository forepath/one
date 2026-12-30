import { randomUUID } from 'node:crypto';
import { type IncomingHttpHeaders, request as httpRequest } from 'node:http';

import { Injectable } from '@nestjs/common';

import type { McpHttpBinding, McpOperation, McpParameter } from '../catalog/mcp-catalog.types';
import { API_GLOBAL_PREFIX, MCP_CALL_MAX_MS, MCP_MAX_RESPONSE_BYTES } from '../constants/mcp.constants';
import type { McpPrincipal } from '../mcp-module.options';

import { INTERNAL_HOST, McpInternalConnectionService } from './internal-connection.service';
import { type McpCallInput, type McpCallResult, type McpFileInput, McpInputError } from './mcp-call.types';

interface RawResponse {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

/** Runs REST operations through the application's own HTTP stack. */
@Injectable()
export class McpHttpDispatcher {
  constructor(private readonly connections: McpInternalConnectionService) {}

  /**
   * Settles when the API has answered, even if nobody waits any more (`abandoned`): the route keeps working after a
   * disconnect, so an earlier answer would hide it from the limits. Only a response that is already arriving is cut off,
   * which ends streams.
   */
  async run(
    principal: McpPrincipal,
    binding: McpHttpBinding,
    input: McpCallInput,
    abandoned?: AbortSignal,
  ): Promise<McpCallResult> {
    const path = buildRequestPath(binding, input);
    const { body, contentType } = await buildRequestBody(binding, input);
    const headers: Record<string, string> = {
      ...buildHeaders(binding, input),
      host: INTERNAL_HOST,
      authorization: `Bearer ${principal.sessionToken}`,
      'x-tenant': principal.tenantId,
      'x-correlation-id': randomUUID(),
      accept: 'application/json, */*;q=0.8',
      ...(principal.language ? { 'accept-language': principal.language } : {}),
      ...(body ? { 'content-type': contentType, 'content-length': String(body.length) } : {}),
    };
    const response = await this.send(
      principal,
      binding.method,
      `${API_GLOBAL_PREFIX}${path}`,
      headers,
      body,
      abandoned,
    );

    return toResult(response);
  }

  private send(
    principal: McpPrincipal,
    method: string,
    path: string,
    headers: Record<string, string>,
    body: Buffer | undefined,
    abandoned: AbortSignal | undefined,
  ): Promise<RawResponse> {
    const timeout = AbortSignal.timeout(MCP_CALL_MAX_MS);

    return new Promise((resolve, reject) => {
      const request = httpRequest(
        {
          method,
          path,
          headers,
          agent: this.connections.createAgent(principal),
          signal: timeout,
        },
        (response) => {
          const chunks: Buffer[] = [];
          let size = 0;
          const finish = () =>
            resolve({ status: response.statusCode ?? 500, headers: response.headers, body: Buffer.concat(chunks) });
          const cutOff = () => {
            finish();
            request.destroy();
          };

          response.on('error', reject);
          response.on('close', () => abandoned?.removeEventListener('abort', cutOff));

          if (abandoned?.aborted) {
            cutOff();

            return;
          }

          abandoned?.addEventListener('abort', cutOff, { once: true });

          response.on('data', (chunk: Buffer) => {
            size += chunk.length;

            if (size > MCP_MAX_RESPONSE_BYTES) {
              reject(
                new McpInputError(
                  `The response is larger than ${MCP_MAX_RESPONSE_BYTES / 1024 / 1024} MB. The operation ran, but its result cannot be returned here. Narrow lists with paging or filters; open large files in the console.`,
                ),
              );
              request.destroy();

              return;
            }

            chunks.push(chunk);
          });
          response.on('end', finish);
        },
      );

      request.on('error', (error) =>
        reject(timeout.aborted ? new McpInputError('The operation did not finish in time.') : error),
      );
      request.end(body);
    });
  }
}

/**
 * Operation a filled path would reach instead of the intended one: a route with fixed text where this one has a
 * parameter (`/invoices/{id}` with the id `open-overdue`). Rules and activity are tied to the operation, so such a
 * value must not switch it silently. Routes ignore upper and lower case.
 */
export function findShadowingOperation(
  operation: McpOperation,
  requestPath: string,
  operations: readonly McpOperation[],
): McpOperation | undefined {
  const binding = operation.http;

  if (!binding) {
    return undefined;
  }

  const own = binding.path.split('/');
  const actual = (requestPath.split('?')[0] ?? '')
    .split('/')
    .map((segment) => decodeURIComponent(segment).toLowerCase());

  return operations.find((other) => {
    if (other === operation || other.type !== 'request' || !other.path) {
      return false;
    }

    const template = other.path.split('/');
    const isParameter = (segment: string | undefined) => segment === undefined || segment.startsWith('{');

    return (
      template.length === actual.length &&
      template.every((segment, index) => isParameter(segment) || segment.toLowerCase() === actual[index]) &&
      template.some((segment, index) => !isParameter(segment) && isParameter(own[index])) &&
      other.http?.method === binding.method
    );
  });
}

/** Text with half a surrogate pair cannot be encoded. */
function isWellFormed(value: string): boolean {
  return !/[\ud800-\udfff]/u.test(value);
}

/** Fill the path template and append the query; rejects unknown, missing and unsafe values. */
export function buildRequestPath(binding: McpHttpBinding, input: McpCallInput): string {
  const pathValues = input.pathParameters ?? {};
  const queryValues = input.query ?? {};

  assertKnown('path parameter', pathValues, binding.parameters, 'path');
  assertKnown('query parameter', queryValues, binding.parameters, 'query');

  const path = binding.path.replace(/\{([^}]+)\}/g, (_match, name: string) => {
    const { value, multiSegment } = lookupPathValue(binding, pathValues, name);
    const segments = multiSegment ? value.split('/') : [value];

    // Dot segments would address a different route.
    if (!isWellFormed(value) || segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
      throw new McpInputError(`Path parameter "${name}" is missing or invalid.`);
    }

    return segments.map(encodeURIComponent).join('/');
  });
  const query = new URLSearchParams();

  for (const parameter of binding.parameters.filter((item) => item.in === 'query')) {
    const value = queryValues[parameter.name];

    if (value === undefined || value === null) {
      if (parameter.required) {
        throw new McpInputError(`Query parameter "${parameter.name}" is required.`);
      }

      continue;
    }

    for (const item of Array.isArray(value) ? value : [value]) {
      query.append(parameter.name, typeof item === 'object' ? JSON.stringify(item) : String(item));
    }
  }

  const suffix = query.toString();

  return suffix ? `${path}?${suffix}` : path;
}

function lookupPathValue(
  binding: McpHttpBinding,
  values: Record<string, unknown>,
  name: string,
): { value: string; multiSegment: boolean } {
  const parameter = binding.parameters.find((item) => item.in === 'path' && item.name === name);

  if (!parameter) {
    throw new McpInputError(`Path parameter "${name}" is not described for this operation.`);
  }

  const value = values[name];

  return {
    value: ['string', 'number', 'boolean'].includes(typeof value) ? String(value) : '',
    multiSegment: parameter.multiSegment ?? false,
  };
}

function assertKnown(
  label: string,
  values: Record<string, unknown>,
  parameters: readonly McpParameter[],
  location: McpParameter['in'],
): void {
  const known = parameters.filter((parameter) => parameter.in === location).map((parameter) => parameter.name);
  const unknown = Object.keys(values).filter((name) => !known.includes(name));

  if (unknown.length > 0) {
    throw new McpInputError(
      `Unknown ${label}: ${unknown.join(', ')}. ${known.length > 0 ? `Allowed: ${known.join(', ')}.` : 'This operation has none.'}`,
    );
  }
}

function buildHeaders(binding: McpHttpBinding, input: McpCallInput): Record<string, string> {
  const values = input.headers ?? {};
  const headers: Record<string, string> = {};

  assertKnown('header', values, binding.parameters, 'header');

  for (const [name, value] of Object.entries(values)) {
    const text = String(value);

    if (/[\r\n\0]/.test(text)) {
      throw new McpInputError(`Header "${name}" contains invalid characters.`);
    }

    headers[name.toLowerCase()] = text;
  }

  return headers;
}

async function buildRequestBody(
  binding: McpHttpBinding,
  input: McpCallInput,
): Promise<{ body?: Buffer; contentType: string }> {
  const { body: definition } = binding;
  const files = input.files ?? [];

  if (!definition) {
    if (files.length > 0 || (input.body !== undefined && input.body !== null)) {
      throw new McpInputError('This operation takes no body and no files.');
    }

    return { contentType: '' };
  }

  if (definition.contentType === 'multipart/form-data') {
    return await buildMultipart(definition.fileFields, parseJsonText(input.body), files);
  }

  if (files.length > 0) {
    if (definition.contentType === 'application/json') {
      throw new McpInputError('This operation takes a JSON body, not files.');
    }

    return { body: decodeFile(files[0]), contentType: files[0].contentType ?? 'application/octet-stream' };
  }

  if (input.body === undefined || input.body === null) {
    if (definition.required) {
      throw new McpInputError('This operation needs a "body". Use describe_operation to see its fields.');
    }

    return { contentType: '' };
  }

  // Raw content, e.g. the new text of a file.
  if (typeof input.body === 'string' && !/json|urlencoded/.test(definition.contentType)) {
    return { body: Buffer.from(input.body), contentType: definition.contentType };
  }

  const body = parseJsonText(input.body);

  if (definition.contentType === 'application/x-www-form-urlencoded') {
    const form = new URLSearchParams(
      Object.entries(body as object).map(([key, value]) => [key, String(value)]),
    ).toString();

    return { body: Buffer.from(form), contentType: definition.contentType };
  }

  // Streaming answers cannot be relayed in one result: always ask for the complete one.
  const streams = binding.responseContentTypes.includes('text/event-stream');
  const payload = streams && typeof body === 'object' ? { ...body, stream: false } : body;

  return { body: Buffer.from(JSON.stringify(payload)), contentType: 'application/json' };
}

/** Some clients send nested objects as JSON text because `body` has no fixed type. */
export function parseJsonText(body: unknown): unknown {
  if (typeof body === 'string' && /^\s*[[{]/.test(body)) {
    try {
      return JSON.parse(body) as unknown;
    } catch {
      return body;
    }
  }

  return body;
}

async function buildMultipart(
  fileFields: readonly string[],
  body: unknown,
  files: readonly McpFileInput[],
): Promise<{ body: Buffer; contentType: string }> {
  const form = new FormData();

  for (const [name, value] of Object.entries((body ?? {}) as object)) {
    if (value !== undefined && value !== null) {
      form.append(name, typeof value === 'object' ? JSON.stringify(value) : String(value));
    }
  }

  for (const file of files) {
    const field = file.field ?? fileFields[0] ?? 'file';

    form.append(
      field,
      new Blob([new Uint8Array(decodeFile(file))], { type: file.contentType ?? 'application/octet-stream' }),
      file.filename,
    );
  }

  // `Response` does the multipart encoding, boundary included.
  const encoded = new Response(form);

  return {
    body: Buffer.from(await encoded.arrayBuffer()),
    contentType: encoded.headers.get('content-type') ?? 'multipart/form-data',
  };
}

function decodeFile(file: McpFileInput): Buffer {
  const data = file.data.replace(/\s+/g, '');

  if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(data)) {
    throw new McpInputError(`File "${file.filename}" is not valid base64.`);
  }

  return Buffer.from(data, 'base64');
}

/** The text of a file without a specific type (source code, Markdown, ...), or `undefined` for binary content. */
function decodeText(content: Buffer): string | undefined {
  if (content.includes(0)) {
    return undefined;
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(content);
  } catch {
    return undefined;
  }
}

function toResult(response: RawResponse): McpCallResult {
  const { status, headers, body } = response;
  const ok = status >= 200 && status < 300;
  const contentType = String(headers['content-type'] ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase();

  if (body.length === 0) {
    return { status, ok };
  }

  if (contentType === 'application/json' || contentType.endsWith('+json')) {
    try {
      return { status, ok, data: JSON.parse(body.toString('utf8')) as unknown };
    } catch {
      return { status, ok, data: body.toString('utf8') };
    }
  }

  if (contentType.startsWith('text/') || contentType === 'application/xml' || contentType.endsWith('+xml')) {
    return { status, ok, data: body.toString('utf8') };
  }

  const text = contentType === '' || contentType === 'application/octet-stream' ? decodeText(body) : undefined;

  if (text !== undefined) {
    return { status, ok, data: text };
  }

  return {
    status,
    ok,
    file: {
      contentType: contentType || 'application/octet-stream',
      filename: /filename="?([^";]+)"?/i.exec(String(headers['content-disposition'] ?? ''))?.[1],
      base64: body.toString('base64'),
      size: body.length,
    },
  };
}
