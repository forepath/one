import {
  buildDeploymentBasicAuthHeader,
  type DeploymentHttpContext,
  type DeploymentProviderConnection,
  deploymentRequest,
  type DeploymentRequestInit,
  deploymentRequestJson,
} from '@forepath/agenstra/backend/util-contributor-host';
import { BadRequestException } from '@nestjs/common';

import { JENKINS_NAME } from '../constants/jenkins.constants';

/** Requests to a Jenkins server with user name and API token (HTTP Basic, no CSRF crumb needed). */
export class JenkinsClient {
  async getJson<T>(connection: DeploymentProviderConnection, action: string, path: string): Promise<T> {
    return await deploymentRequestJson<T>(
      `${this.apiBaseOf(connection)}${path}`,
      { headers: this.headersOf(connection) },
      this.contextOf(connection, action),
    );
  }

  async send(
    connection: DeploymentProviderConnection,
    action: string,
    path: string,
    init: DeploymentRequestInit,
  ): Promise<Response> {
    return await deploymentRequest(
      `${this.apiBaseOf(connection)}${path}`,
      { ...init, headers: { ...this.headersOf(connection), ...((init.headers as Record<string, string>) ?? {}) } },
      this.contextOf(connection, action),
    );
  }

  private apiBaseOf(connection: DeploymentProviderConnection): string {
    if (!connection.baseUrl) {
      throw new BadRequestException('Jenkins connection requires a base URL');
    }

    return connection.baseUrl.replace(/\/+$/, '');
  }

  private headersOf(connection: DeploymentProviderConnection): Record<string, string> {
    if (!connection.username || !connection.secrets.token) {
      throw new BadRequestException('Jenkins connection requires a username and an API token');
    }

    return {
      Authorization: buildDeploymentBasicAuthHeader(connection.username, connection.secrets.token),
      Accept: 'application/json',
    };
  }

  private contextOf(connection: DeploymentProviderConnection, action: string): DeploymentHttpContext {
    return { providerLabel: JENKINS_NAME, action, secrets: [connection.secrets.token] };
  }
}
