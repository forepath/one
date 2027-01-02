import {
  type DeploymentHttpContext,
  type DeploymentProviderConnection,
  deploymentRequest,
  type DeploymentRequestInit,
  deploymentRequestJson,
} from '@forepath/agenstra/backend/util-contributor-host';
import { BadRequestException } from '@nestjs/common';

import { GITLAB_NAME } from '../constants/gitlab.constants';
import { apiBaseOf } from '../utils/gitlab-path.utils';

/** Requests to the API of GitLab with an access token. */
export class GitLabClient {
  headersOf(connection: DeploymentProviderConnection): Record<string, string> {
    if (!connection.secrets.token) {
      throw new BadRequestException('GitLab connection has no access token configured');
    }

    return { 'PRIVATE-TOKEN': connection.secrets.token, Accept: 'application/json' };
  }

  contextOf(connection: DeploymentProviderConnection, action: string): DeploymentHttpContext {
    return { providerLabel: GITLAB_NAME, action, secrets: [connection.secrets.token] };
  }

  async getJson<T>(connection: DeploymentProviderConnection, action: string, path: string): Promise<T> {
    return await deploymentRequestJson<T>(
      `${apiBaseOf(connection)}${path}`,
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
      `${apiBaseOf(connection)}${path}`,
      { ...init, headers: this.headersOf(connection) },
      this.contextOf(connection, action),
    );
  }
}
