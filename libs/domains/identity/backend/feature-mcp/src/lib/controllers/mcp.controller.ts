import { once } from 'node:events';

import {
  type AuthenticatedUsersRequestUser,
  getExchangedPatUserId,
  MCP_ACCESS_SCOPE,
  RequireScopes,
  SignedIn,
} from '@forepath/identity/backend';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import {
  All,
  BadRequestException,
  Controller,
  ForbiddenException,
  Inject,
  NotFoundException,
  Param,
  PayloadTooLargeException,
  Req,
  RequestTimeoutException,
  Res,
  SetMetadata,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';

import {
  MCP_BODY_TIMEOUT_MS,
  MCP_MAX_REQUEST_BYTES,
  MCP_MODULE_OPTIONS,
  MCP_REQUESTS_PER_MINUTE,
} from '../constants/mcp.constants';
import type { McpModuleOptions, McpPrincipal } from '../mcp-module.options';
import { getMcpContentType, isSingleMessage, readMcpBody } from '../middleware/mcp-body.middleware';
import { MCP_EXCLUDED_CONTROLLER } from '../services/mcp-catalog.service';
import { McpLimitsService } from '../services/mcp-limits.service';
import { getMcpUnavailableReason, McpPolicyService } from '../services/mcp-policy.service';
import { McpServerService } from '../services/mcp-server.service';

/** Request headers the protocol handler needs; credentials and cookies stay behind. */
const FORWARDED_HEADERS = /^(accept|last-event-id|mcp-.+)$/;

/**
 * Remote MCP endpoint (streamable HTTP). Personal access tokens only: console sessions, app access tokens and the
 * static API key are refused, and so are session tokens issued for a personal access token: only the token itself is
 * counted per user before the guards run. The token needs {@link MCP_ACCESS_SCOPE} on top of the scopes of what it runs.
 */
@SetMetadata(MCP_EXCLUDED_CONTROLLER, true)
@SignedIn()
@Controller('mcp')
@RequireScopes(MCP_ACCESS_SCOPE)
@Throttle({ default: { limit: MCP_REQUESTS_PER_MINUTE, ttl: 60_000 } })
export class McpController {
  constructor(
    private readonly server: McpServerService,
    private readonly policies: McpPolicyService,
    private readonly limits: McpLimitsService,
    @Inject(MCP_MODULE_OPTIONS) private readonly options: McpModuleOptions,
  ) {}

  @All()
  async handle(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.serve(req, res);
  }

  @All(':tenant')
  async handleTenant(@Param('tenant') tenant: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    if (!this.options.tenantPath || tenant !== getTenantIdOrDefault()) {
      throw new NotFoundException();
    }

    await this.serve(req, res);
  }

  private async serve(req: Request, res: Response): Promise<void> {
    if (getMcpUnavailableReason()) {
      throw new NotFoundException('The MCP server is not available in this installation.');
    }

    const principal = toPrincipal(req);
    const policy = await this.policies.getPolicy(principal.tenantId);

    if (!policy.enabled) {
      throw new ForbiddenException('An administrator switched off the MCP server.');
    }

    const body = req.method === 'POST' ? await this.receive(req, res, principal) : undefined;
    const aborted = new AbortController();

    res.on('close', () => aborted.abort());

    const response = await this.server.handle(
      toWebRequest(req, body, aborted.signal),
      { ...principal, blockedAreas: policy.disabledAreas },
      policy,
    );

    await sendWebResponse(response, res);
  }

  private async receive(req: Request, res: Response, principal: McpPrincipal): Promise<Buffer> {
    const body = await this.limits.receive(principal.userId, () =>
      readMcpBody(req, MCP_MAX_REQUEST_BYTES, MCP_BODY_TIMEOUT_MS),
    );

    if (body === 'aborted') {
      throw new BadRequestException('The request was cancelled.');
    }

    if (typeof body === 'string') {
      // The rest of the body is never read, so the connection cannot be used again.
      res.setHeader('Connection', 'close');
      throw body === 'timeout'
        ? new RequestTimeoutException('The request body did not arrive in time.')
        : new PayloadTooLargeException(`Requests are limited to ${MCP_MAX_REQUEST_BYTES / 1024 / 1024} MB.`);
    }

    if (!isSingleMessage(body)) {
      throw new BadRequestException('Send one JSON-RPC message per request; batches are not supported.');
    }

    return body;
  }
}

function toPrincipal(req: Request): McpPrincipal {
  const user = (req as Request & { user?: AuthenticatedUsersRequestUser }).user;
  const amr = user?.amr ?? [];

  if (!user?.patId || !amr.includes('pat') || amr.includes('app')) {
    throw new ForbiddenException('The MCP server accepts personal access tokens only.');
  }

  if (getExchangedPatUserId(req) === undefined) {
    throw new ForbiddenException(
      'Send the personal access token itself (fp_pat_...), not a session token issued for it.',
    );
  }

  return {
    userId: user.id,
    role: user.roles[0] ?? '',
    tokenId: user.patId,
    scopes: user.scopes ?? [],
    sessionToken: (req.headers.authorization ?? '').replace(/^Bearer /, ''),
    tenantId: getTenantIdOrDefault(),
    clientAddress: req.ip ?? req.socket.remoteAddress ?? '127.0.0.1',
    language: req.headers['accept-language'],
  };
}

function toWebRequest(req: Request, body: Buffer | undefined, signal: AbortSignal): globalThis.Request {
  const headers = new Headers();
  const contentType = getMcpContentType(req);

  for (const [name, value] of Object.entries(req.headers)) {
    if (FORWARDED_HEADERS.test(name) && value !== undefined) {
      headers.set(name, Array.isArray(value) ? value.join(', ') : value);
    }
  }

  if (contentType) {
    headers.set('content-type', contentType);
  }

  return new globalThis.Request('http://mcp.internal/api/mcp', {
    method: req.method,
    headers,
    body: body ? new Uint8Array(body) : undefined,
    signal,
  });
}

async function sendWebResponse(response: globalThis.Response, res: Response): Promise<void> {
  res.status(response.status);
  response.headers.forEach((value, name) => res.setHeader(name, value));
  // Results are personal data, and proxies must pass event streams on at once.
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Accel-Buffering', 'no');

  if (response.body) {
    res.flushHeaders();

    for await (const chunk of response.body) {
      if (res.closed) {
        break;
      }

      if (!res.write(chunk)) {
        await Promise.race([once(res, 'drain'), once(res, 'close')]);
      }
    }
  }

  res.end();
}
