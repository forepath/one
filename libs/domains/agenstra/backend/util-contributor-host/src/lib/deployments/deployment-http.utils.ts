import { BadGatewayException, GatewayTimeoutException, HttpException } from '@nestjs/common';

import { INTEGRATION_MAX_REDIRECTS } from '../network/constants/integration-url.constants';
import { IntegrationUrlRejectedError } from '../network/integration-url-rejected.error';
import { assertOutboundIntegrationUrl, stripCredentialHeaders } from '../network/outbound-integration-url.utils';

import { DEPLOYMENT_HTTP_TIMEOUT_MS } from './constants/deployment-http.constants';
import { deploymentProviderHttpError } from './deployment-errors.utils';
import type { DeploymentHttpContext, DeploymentRequestInit } from './deployment-http.types';
import { readResponseText } from './deployment-response.utils';

/**
 * `fetch` with timeout (AbortController) and sanitized transport errors. Returns the response for any HTTP status.
 * Every target is checked against the outbound SSRF policy first (public addresses only unless the host is listed in
 * `INTEGRATION_ALLOWED_INTERNAL_HOSTS`); redirects are never followed implicitly (see `followRedirects`).
 */
export async function deploymentFetch(
  url: string,
  init: DeploymentRequestInit,
  ctx: DeploymentHttpContext,
): Promise<Response> {
  const { timeoutMs: initTimeout, followRedirects, ...rest } = init;
  const timeoutMs = initTimeout ?? ctx.timeoutMs ?? DEPLOYMENT_HTTP_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let currentUrl = url;
  let headers = rest.headers;

  try {
    for (let hop = 0; ; hop += 1) {
      await assertDeploymentTargetAllowed(currentUrl, ctx);
      const res = await fetch(currentUrl, { ...rest, headers, redirect: 'manual', signal: controller.signal });
      const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;

      if (!followRedirects || !location) {
        return res;
      }

      if (hop >= INTEGRATION_MAX_REDIRECTS) {
        throw new BadGatewayException(`${ctx.providerLabel}: failed to ${ctx.action} (too many redirects)`);
      }

      const next = new URL(location, currentUrl);

      if (next.origin !== new URL(currentUrl).origin) {
        headers = stripCredentialHeaders(headers);
      }

      await res.body?.cancel().catch(() => undefined);
      currentUrl = next.toString();
    }
  } catch (error) {
    if (error instanceof HttpException) {
      throw error;
    }

    if ((error as Error)?.name === 'AbortError' || controller.signal.aborted) {
      throw new GatewayTimeoutException(`${ctx.providerLabel}: failed to ${ctx.action} (timed out)`);
    }

    throw new BadGatewayException(`${ctx.providerLabel}: failed to ${ctx.action} (provider unreachable)`);
  } finally {
    clearTimeout(timer);
  }
}

async function assertDeploymentTargetAllowed(url: string, ctx: DeploymentHttpContext): Promise<void> {
  try {
    await assertOutboundIntegrationUrl(url);
  } catch (error) {
    const reason = error instanceof IntegrationUrlRejectedError ? error.message : 'Integration URL rejected';

    throw new BadGatewayException(`${ctx.providerLabel}: failed to ${ctx.action} (${reason})`);
  }
}

/** {@link deploymentFetch} that throws the mapped provider error for non-2xx (and non-3xx with `redirect: manual`). */
export async function deploymentRequest(
  url: string,
  init: DeploymentRequestInit,
  ctx: DeploymentHttpContext,
): Promise<Response> {
  const res = await deploymentFetch(url, init, ctx);
  const okManualRedirect = init.redirect === 'manual' && res.status >= 300 && res.status < 400;

  if (!res.ok && !okManualRedirect) {
    const body = await readResponseText(res);

    throw deploymentProviderHttpError(res.status, body, ctx);
  }

  return res;
}

/** Performs a request and parses the JSON body (`undefined` for empty bodies). */
export async function deploymentRequestJson<T>(
  url: string,
  init: DeploymentRequestInit,
  ctx: DeploymentHttpContext,
): Promise<T> {
  const res = await deploymentRequest(url, init, ctx);

  return await readDeploymentJson<T>(res, ctx);
}

export async function readDeploymentJson<T>(res: Response, ctx: DeploymentHttpContext): Promise<T> {
  const text = await readResponseText(res);

  if (!text.trim()) {
    return undefined as T;
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    throw new BadGatewayException(`${ctx.providerLabel}: failed to ${ctx.action} (invalid JSON response)`);
  }
}
