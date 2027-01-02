import { ClientEntity } from '@forepath/identity/backend';
import { version } from '@forepath/shared/backend/util-versions';

/** Everything that the form of a workspace can change. Nobody can guess the secrets from it. */
export const WORKSPACE_ENTRY_VERSION = version(ClientEntity, [
  'name',
  'description',
  'endpoint',
  'authenticationType',
  'apiKey',
  'oidcClientId',
  'oidcClientSecret',
  'oidcIssuer',
  'oidcScope',
  'mtlsCertificate',
  'mtlsPrivateKey',
]);
