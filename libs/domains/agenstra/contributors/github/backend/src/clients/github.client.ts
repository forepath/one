import { createHash } from 'node:crypto';

import {
  type DeploymentHttpContext,
  type DeploymentProviderConnection,
  deploymentRequest,
  type DeploymentRequestInit,
  deploymentRequestJson,
  encodeDeploymentPathSegment,
  parseDeploymentDate,
  readDeploymentJson,
} from '@forepath/agenstra/backend/util-contributor-host';
import { BadGatewayException, BadRequestException, HttpException } from '@nestjs/common';

import { GITHUB_NAME } from '../constants/github.constants';
import type { GitHubInstallationToken } from '../types/github.types';
import { createGitHubAppJwt } from '../utils/github-app-jwt.utils';
import { bearerHeaders } from '../utils/github-headers.utils';
import { apiBaseOf } from '../utils/github-path.utils';

/** Refresh minted installation tokens this long before GitHub expires them. */
const INSTALLATION_TOKEN_REFRESH_MARGIN_MS = 60_000;

/** Requests to GitHub with a token, or as a GitHub App with an installation token that is kept in memory. */
export class GitHubClient {
  private readonly installationTokens = new Map<string, GitHubInstallationToken>();

  contextOf(connection: DeploymentProviderConnection, action: string): DeploymentHttpContext {
    return {
      providerLabel: GITHUB_NAME,
      action,
      secrets: [
        connection.secrets.token,
        connection.secrets.privateKey,
        this.installationTokens.get(connection.id)?.token,
      ],
    };
  }

  async getJson<T>(connection: DeploymentProviderConnection, action: string, path: string): Promise<T> {
    const ctx = this.contextOf(connection, action);
    const res = await this.request(connection, path, ctx, {});

    return await readDeploymentJson<T>(res, ctx);
  }

  async request(
    connection: DeploymentProviderConnection,
    path: string,
    ctx: DeploymentHttpContext,
    init: DeploymentRequestInit,
  ): Promise<Response> {
    try {
      return await deploymentRequest(
        `${apiBaseOf(connection)}${path}`,
        { ...init, headers: { ...(await this.headersOf(connection)), ...(init.headers as Record<string, string>) } },
        ctx,
      );
    } catch (error) {
      if (error instanceof HttpException && connection.authType === 'app' && error.message.includes('HTTP 401')) {
        this.installationTokens.delete(connection.id);
      }

      throw error;
    }
  }

  async headersOf(connection: DeploymentProviderConnection): Promise<Record<string, string>> {
    const token =
      connection.authType === 'app' ? await this.getInstallationToken(connection) : connection.secrets.token;

    if (!token) {
      throw new BadRequestException('GitHub connection has no access token configured');
    }

    return bearerHeaders(token);
  }

  private async getInstallationToken(connection: DeploymentProviderConnection): Promise<string> {
    const { appId, installationId } = connection;
    const privateKey = connection.secrets.privateKey;

    if (!appId || !installationId || !privateKey) {
      throw new BadRequestException('GitHub App connection requires appId, installationId and privateKey');
    }

    const fingerprint = createHash('sha256')
      .update(`${apiBaseOf(connection)}\n${appId}\n${installationId}\n${privateKey}`)
      .digest('hex');
    const cached = this.installationTokens.get(connection.id);

    if (
      cached &&
      cached.fingerprint === fingerprint &&
      cached.expiresAt - INSTALLATION_TOKEN_REFRESH_MARGIN_MS > Date.now()
    ) {
      return cached.token;
    }

    const jwt = createGitHubAppJwt(appId, privateKey);
    const ctx: DeploymentHttpContext = {
      providerLabel: GITHUB_NAME,
      action: 'mint installation token',
      secrets: [privateKey, jwt],
    };
    const res = await deploymentRequestJson<{ token?: string; expires_at?: string }>(
      `${apiBaseOf(connection)}/app/installations/${encodeDeploymentPathSegment(installationId, 'Installation id')}/access_tokens`,
      {
        method: 'POST',
        headers: bearerHeaders(jwt),
      },
      ctx,
    );

    if (!res?.token) {
      throw new BadGatewayException('GitHub: failed to mint installation token (no token returned)');
    }

    const expiresAt = parseDeploymentDate(res.expires_at)?.getTime() ?? Date.now() + 10 * 60_000;

    this.installationTokens.set(connection.id, { fingerprint, token: res.token, expiresAt });

    return res.token;
  }
}
