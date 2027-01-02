import { randomInt } from 'node:crypto';

import {
  AuthenticationType,
  type ClientEntity,
  MtlsClientCredentialError,
  OidcClientCredentialsService,
  validateMtlsClientCredential,
} from '@forepath/identity/backend';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';

import { WORKSPACES_SETTINGS } from '../constants/workspaces.settings';
import type { CreateClientDto } from '../dto/create-client.dto';
import type { UpdateClientDto } from '../dto/update-client.dto';
import { isTrustedOidcIssuer, resolveOidcIssuer } from '../utils/client-access-token.utils';
import { normalizeClientEndpoint, validateClientEndpointWithDnsOrThrow } from '../utils/client-endpoint-security.utils';

type CredentialFields = Pick<
  ClientEntity,
  'apiKey' | 'oidcClientId' | 'oidcClientSecret' | 'oidcIssuer' | 'oidcScope' | 'mtlsCertificate' | 'mtlsPrivateKey'
>;

const API_KEY_LENGTH = 32;
const API_KEY_CHARACTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function generateApiKey(): string {
  // randomInt is even. The remainder of a random byte would prefer the first characters.
  return Array.from({ length: API_KEY_LENGTH }, () => API_KEY_CHARACTERS[randomInt(API_KEY_CHARACTERS.length)]).join(
    '',
  );
}

function assertCertificate(certificate: string | undefined, privateKey: string | undefined): void {
  if (!certificate || !privateKey) {
    throw new BadRequestException('Client certificate and private key are required for the mtls authentication type');
  }

  try {
    validateMtlsClientCredential(certificate, privateKey);
  } catch (error) {
    throw new BadRequestException(
      error instanceof MtlsClientCredentialError ? error.message : 'Invalid client certificate or private key',
    );
  }
}

/** Certificate and key are only replaced together, and removed when the workspace signs in with something else. */
function prepareCertificateChange(
  { mtlsCertificate, mtlsPrivateKey }: UpdateClientDto,
  previousType: AuthenticationType | undefined,
  type: AuthenticationType | undefined,
): Partial<Pick<ClientEntity, 'mtlsCertificate' | 'mtlsPrivateKey'>> {
  const isEntered = mtlsCertificate !== undefined || mtlsPrivateKey !== undefined;

  if (type !== AuthenticationType.MTLS) {
    if (isEntered) {
      throw new BadRequestException('Client certificates are only used with the mtls authentication type');
    }

    return previousType === AuthenticationType.MTLS ? { mtlsCertificate: null, mtlsPrivateKey: null } : {};
  }

  if (previousType === AuthenticationType.MTLS && !isEntered) return {};

  assertCertificate(mtlsCertificate, mtlsPrivateKey);

  return { mtlsCertificate, mtlsPrivateKey };
}

/**
 * Stored credentials are only for the address they were entered for. Otherwise somebody who may change the workspace
 * could send it to a computer of their own and collect the API key, the client secret or a token there.
 */
function assertEnteredAgain(dto: UpdateClientDto, before: ClientEntity): void {
  const type = dto.authenticationType ?? before.authenticationType;
  const hasNewEndpoint =
    dto.endpoint !== undefined && normalizeClientEndpoint(dto.endpoint) !== normalizeClientEndpoint(before.endpoint);
  const hasNewType = type !== before.authenticationType;
  const hasNewIssuer =
    type === AuthenticationType.OIDC &&
    dto.oidcIssuer !== undefined &&
    (dto.oidcIssuer.trim() || null) !== (before.oidcIssuer?.trim() || null);

  if (!hasNewEndpoint && !hasNewType && !hasNewIssuer) return;

  if (type === AuthenticationType.API_KEY && !dto.apiKey) {
    throw new BadRequestException(
      'The API key must be re-entered when the endpoint or authentication type of a workspace changes',
    );
  }

  if (type === AuthenticationType.OIDC && (!dto.oidcClientId || !dto.oidcClientSecret)) {
    throw new BadRequestException(
      'OIDC client ID and client secret must be re-entered when the endpoint, OIDC issuer or authentication type of a workspace changes',
    );
  }

  if (type === AuthenticationType.MTLS && (!dto.mtlsCertificate || !dto.mtlsPrivateKey)) {
    throw new BadRequestException(
      'The client certificate and private key must be re-entered when the endpoint or authentication type of a workspace changes',
    );
  }
}

/** How a workspace signs in to its agent manager: what has to be entered, and when it has to be entered again. */
@Injectable()
export class WorkspaceCredentialsService {
  constructor(
    private readonly tokens: OidcClientCredentialsService,
    @Inject(WORKSPACES_SETTINGS.token) private readonly settings: SettingsOf<typeof WORKSPACES_SETTINGS>,
  ) {}

  /** The fields for a new workspace. Throws `BadRequestException` when something is missing. */
  async prepareNew(dto: CreateClientDto): Promise<Partial<CredentialFields>> {
    const { authenticationType: type, mtlsCertificate, mtlsPrivateKey } = dto;

    if (type === AuthenticationType.OIDC) {
      if (!dto.oidcClientId || !dto.oidcClientSecret) {
        throw new BadRequestException('OIDC client ID and client secret are required for OIDC authentication type');
      }

      await this.assertIssuer(dto.oidcIssuer);
    }

    if (type === AuthenticationType.MTLS) assertCertificate(mtlsCertificate, mtlsPrivateKey);

    return {
      apiKey: type === AuthenticationType.API_KEY ? dto.apiKey || generateApiKey() : undefined,
      oidcClientId: dto.oidcClientId,
      oidcClientSecret: dto.oidcClientSecret,
      oidcIssuer: dto.oidcIssuer?.trim() || null,
      oidcScope: dto.oidcScope?.trim() || null,
      ...(type === AuthenticationType.MTLS ? { mtlsCertificate, mtlsPrivateKey } : {}),
    };
  }

  /** The fields that change. `undefined` stands for those that stay as they are. */
  async prepareChange(dto: UpdateClientDto, before: ClientEntity | null): Promise<Partial<CredentialFields>> {
    const type = dto.authenticationType ?? before?.authenticationType;

    if (type === AuthenticationType.OIDC) await this.assertOidcChange(dto, before);

    const certificate = prepareCertificateChange(dto, before?.authenticationType, type);

    if (before) assertEnteredAgain(dto, before);

    return {
      apiKey: dto.apiKey,
      oidcClientId: dto.oidcClientId,
      oidcClientSecret: dto.oidcClientSecret,
      oidcIssuer: dto.oidcIssuer === undefined ? undefined : dto.oidcIssuer.trim() || null,
      oidcScope: dto.oidcScope === undefined ? undefined : dto.oidcScope.trim() || null,
      ...certificate,
    };
  }

  /** Tokens of the old configuration must not be used any longer. */
  forgetTokensAfterChange(dto: UpdateClientDto, before: ClientEntity | null): void {
    const fields = [dto.oidcClientId, dto.oidcClientSecret, dto.oidcIssuer, dto.oidcScope, dto.authenticationType];

    if (before?.oidcClientId && fields.some((value) => value !== undefined)) this.forgetTokens(before);
  }

  forgetTokens(client: Pick<ClientEntity, 'oidcIssuer' | 'oidcClientId'>): void {
    const issuer = resolveOidcIssuer(client);

    if (issuer && client.oidcClientId) this.tokens.clearCache(issuer, client.oidcClientId);
  }

  private async assertOidcChange(dto: UpdateClientDto, before: ClientEntity | null): Promise<void> {
    const isComplete = !!dto.oidcClientId && !!dto.oidcClientSecret;

    if (before?.authenticationType !== AuthenticationType.OIDC) {
      if (!isComplete) {
        throw new BadRequestException(
          'OIDC client ID and client secret are required when changing authentication type to OIDC',
        );
      }
    } else if ((dto.oidcClientId !== undefined || dto.oidcClientSecret !== undefined) && !isComplete) {
      throw new BadRequestException('OIDC client ID and client secret must both be provided when updating credentials');
    }

    if (dto.oidcIssuer !== undefined) await this.assertIssuer(dto.oidcIssuer);
  }

  /** Issuers that users enter follow the same rules as the addresses of agent managers. */
  private async assertIssuer(entered: string | undefined): Promise<void> {
    const issuer = entered?.trim();

    if (!issuer) {
      if (this.settings.oidcIssuer) return;

      throw new BadRequestException('OIDC issuer is required because OIDC_ISSUER is not configured on the controller');
    }

    if (!isTrustedOidcIssuer(issuer)) await validateClientEndpointWithDnsOrThrow(issuer);
  }
}
