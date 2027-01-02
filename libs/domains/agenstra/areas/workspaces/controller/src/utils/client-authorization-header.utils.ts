import { AuthenticationType, type ClientEntity } from '@forepath/identity/backend';
import { BadRequestException } from '@nestjs/common';

import { createClientMtlsAuthorizationHeader } from './client-mtls-authorization.utils';

/** How the controller signs in to the agent manager of a workspace, for each kind of sign-in. */
export async function createClientAuthorizationHeader(
  client: ClientEntity,
  getAccessToken: () => Promise<string>,
): Promise<string> {
  switch (client.authenticationType) {
    case AuthenticationType.API_KEY:
      if (!client.apiKey) {
        throw new BadRequestException('API key is not configured for this client');
      }

      return `Bearer ${client.apiKey}`;
    case AuthenticationType.OIDC:
      return `Bearer ${await getAccessToken()}`;
    case AuthenticationType.MTLS:
      return createClientMtlsAuthorizationHeader(client);
    default:
      throw new BadRequestException(`Unsupported authentication type: ${client.authenticationType}`);
  }
}
