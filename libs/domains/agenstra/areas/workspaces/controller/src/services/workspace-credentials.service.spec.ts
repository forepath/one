import { AuthenticationType, type ClientEntity } from '@forepath/identity/backend';
import { BadRequestException } from '@nestjs/common';

// Test-only PKI builder of the identity domain.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { createTestPki } from '../../../../../../identity/backend/util-auth/src/lib/mtls/testing/mtls-test-pki';
import type { CreateClientDto } from '../dto/create-client.dto';
import type { UpdateClientDto } from '../dto/update-client.dto';
import {
  API_KEY_CLIENT,
  OIDC_CLIENT,
  TRUSTED_OIDC_ISSUER,
  useSignInWithAccounts,
  WorkspaceServicesFixture,
} from '../testing/workspace-services.testing';
import { validateClientEndpointWithDnsOrThrow } from '../utils/client-endpoint-security.utils';

jest.mock('../utils/client-endpoint-security.utils', () => ({
  ...jest.requireActual('../utils/client-endpoint-security.utils'),
  validateClientEndpointWithDnsOrThrow: jest.fn().mockResolvedValue(undefined),
}));

describe('WorkspaceCredentialsService', () => {
  let fixture: WorkspaceServicesFixture;

  useSignInWithAccounts(process.env);

  beforeEach(() => {
    jest.clearAllMocks();
    fixture = new WorkspaceServicesFixture();
  });

  describe('of a new workspace', () => {
    it('should create client with OIDC credentials for OIDC type', async () => {
      const createDto: CreateClientDto = {
        name: 'New Client',
        endpoint: 'https://example.com/api',
        authenticationType: AuthenticationType.OIDC,
        oidcClientId: 'oidc-client-id',
        oidcClientSecret: 'oidc-client-secret',
        oidcScope: ' manager:access ',
      };
      const createdClient: ClientEntity = {
        ...OIDC_CLIENT,
        name: createDto.name,
        endpoint: createDto.endpoint,
        authenticationType: createDto.authenticationType,
        oidcScope: 'manager:access',
      };

      fixture.repository.findByName.mockResolvedValue(null);
      fixture.repository.create.mockResolvedValue(createdClient);

      const result = await fixture.create(createDto);

      expect(result.name).toBe(createDto.name);
      expect(result.authenticationType).toBe(AuthenticationType.OIDC);
      expect(result.apiKey).toBeUndefined();
      expect(fixture.repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: createDto.name,
          description: undefined,
          endpoint: createDto.endpoint,
          authenticationType: createDto.authenticationType,
          apiKey: undefined,
          oidcClientId: createDto.oidcClientId,
          oidcClientSecret: createDto.oidcClientSecret,
          oidcIssuer: null,
          oidcScope: 'manager:access',
          userId: undefined,
        }),
      );
      // Default (operator configured) issuer is trusted: no SSRF validation.
      expect(validateClientEndpointWithDnsOrThrow).not.toHaveBeenCalled();
    });

    it('should validate a per-client OIDC issuer with the client endpoint SSRF policy', async () => {
      const createDto: CreateClientDto = {
        name: 'New Client',
        endpoint: 'https://example.com/api',
        authenticationType: AuthenticationType.OIDC,
        oidcClientId: 'oidc-client-id',
        oidcClientSecret: 'oidc-client-secret',
        oidcIssuer: 'https://other-idp.example.org/realms/x',
      };

      fixture.repository.findByName.mockResolvedValue(null);
      fixture.repository.create.mockResolvedValue({ ...OIDC_CLIENT, oidcIssuer: createDto.oidcIssuer });

      await fixture.create(createDto);

      expect(validateClientEndpointWithDnsOrThrow).toHaveBeenCalledWith('https://other-idp.example.org/realms/x');
    });

    it('should reject a per-client OIDC issuer that violates the SSRF policy', async () => {
      (validateClientEndpointWithDnsOrThrow as jest.Mock).mockRejectedValueOnce(
        new BadRequestException('Client endpoint must not target private or loopback IP ranges'),
      );
      fixture.repository.findByName.mockResolvedValue(null);

      await expect(
        fixture.create({
          name: 'New Client',
          endpoint: 'https://example.com/api',
          authenticationType: AuthenticationType.OIDC,
          oidcClientId: 'oidc-client-id',
          oidcClientSecret: 'oidc-client-secret',
          oidcIssuer: 'http://169.254.169.254/latest',
        }),
      ).rejects.toThrow('Client endpoint must not target private or loopback IP ranges');
      expect(fixture.repository.create).not.toHaveBeenCalled();
    });

    it('should require an issuer when OIDC_ISSUER is not configured', async () => {
      delete process.env.OIDC_ISSUER;
      fixture.repository.findByName.mockResolvedValue(null);

      await expect(
        fixture.create({
          name: 'New Client',
          endpoint: 'https://example.com/api',
          authenticationType: AuthenticationType.OIDC,
          oidcClientId: 'oidc-client-id',
          oidcClientSecret: 'oidc-client-secret',
        }),
      ).rejects.toThrow('OIDC issuer is required because OIDC_ISSUER is not configured on the controller');
    });

    it('should throw BadRequestException when OIDC type is missing credentials', async () => {
      const createDto: CreateClientDto = {
        name: 'New Client',
        endpoint: 'https://example.com/api',
        authenticationType: AuthenticationType.OIDC,
      };

      fixture.repository.findByName.mockResolvedValue(null);

      await expect(fixture.create(createDto)).rejects.toThrow(BadRequestException);
      await expect(fixture.create(createDto)).rejects.toThrow(
        'OIDC client ID and client secret are required for OIDC authentication type',
      );
    });

    describe('mtls', () => {
      const pki = createTestPki();

      it('should store a validated certificate / key pair and never return the key', async () => {
        const createDto: CreateClientDto = {
          name: 'mTLS Client',
          endpoint: 'https://manager.example.com',
          authenticationType: AuthenticationType.MTLS,
          mtlsCertificate: pki.client.pem,
          mtlsPrivateKey: pki.client.privateKeyPem,
        };

        fixture.repository.findByName.mockResolvedValue(null);
        fixture.repository.create.mockImplementation(async (data) => ({ ...API_KEY_CLIENT, ...data }) as ClientEntity);

        const result = await fixture.create(createDto);

        expect(fixture.repository.create).toHaveBeenCalledWith(
          expect.objectContaining({
            authenticationType: AuthenticationType.MTLS,
            apiKey: undefined,
            mtlsCertificate: pki.client.pem,
            mtlsPrivateKey: pki.client.privateKeyPem,
          }),
        );
        expect(result.apiKey).toBeUndefined();
        expect(result.mtlsCertificate).toEqual({
          fingerprint256: pki.client.fingerprint256,
          commonName: 'api-client',
          validTo: expect.any(String),
        });
        expect(JSON.stringify(result)).not.toContain('PRIVATE KEY');
      });

      it.each([
        [{}, 'Client certificate and private key are required for the mtls authentication type'],
        [{ mtlsCertificate: 'x' }, 'Client certificate and private key are required for the mtls authentication type'],
        [
          { mtlsCertificate: pki.client.pem, mtlsPrivateKey: pki.foreignClient.privateKeyPem },
          'The private key does not belong to the client certificate (the leaf certificate must come first).',
        ],
      ])('should reject invalid credentials %#', async (credentials, message) => {
        fixture.repository.findByName.mockResolvedValue(null);

        await expect(
          fixture.create({
            name: 'mTLS Client',
            endpoint: 'https://manager.example.com',
            authenticationType: AuthenticationType.MTLS,
            ...credentials,
          }),
        ).rejects.toThrow(new BadRequestException(message));
        expect(fixture.repository.create).not.toHaveBeenCalled();
      });
    });

    it('generates a different key with 32 letters and digits each time', async () => {
      const dto = { name: 'New', endpoint: 'https://example.com', authenticationType: AuthenticationType.API_KEY };
      const keys = [await fixture.credentials.prepareNew(dto), await fixture.credentials.prepareNew(dto)];

      expect(keys[0].apiKey).toMatch(/^[a-zA-Z0-9]{32}$/);
      expect(keys[1].apiKey).toMatch(/^[a-zA-Z0-9]{32}$/);
      expect(keys[0].apiKey).not.toBe(keys[1].apiKey);
    });
  });

  describe('after a change', () => {
    it('should update authentication type to OIDC with credentials', async () => {
      const updateDto: UpdateClientDto = {
        authenticationType: AuthenticationType.OIDC,
        oidcClientId: 'oidc-client-id',
        oidcClientSecret: 'oidc-client-secret',
      };
      const updatedClient = {
        ...API_KEY_CLIENT,
        authenticationType: updateDto.authenticationType,
        oidcClientId: updateDto.oidcClientId,
        oidcClientSecret: updateDto.oidcClientSecret,
      } as ClientEntity;

      fixture.repository.getById.mockResolvedValue(API_KEY_CLIENT);
      fixture.repository.findByName.mockResolvedValue(null);
      fixture.repository.findById.mockResolvedValue(API_KEY_CLIENT);
      fixture.repository.update.mockResolvedValue(updatedClient);

      const result = await fixture.update('test-uuid', updateDto, undefined, undefined, true);

      expect(result.authenticationType).toBe(AuthenticationType.OIDC);
    });

    it('should throw BadRequestException when changing to OIDC without credentials', async () => {
      const updateDto: UpdateClientDto = {
        authenticationType: AuthenticationType.OIDC,
      };

      fixture.repository.getById.mockResolvedValue(API_KEY_CLIENT);
      fixture.repository.findByName.mockResolvedValue(null);
      fixture.repository.findById.mockResolvedValue(API_KEY_CLIENT);

      await expect(fixture.update('test-uuid', updateDto, undefined, undefined, true)).rejects.toThrow(
        BadRequestException,
      );
      await expect(fixture.update('test-uuid', updateDto, undefined, undefined, true)).rejects.toThrow(
        'OIDC client ID and client secret are required when changing authentication type to OIDC',
      );
    });

    it('should require both OIDC credentials when updating one of them', async () => {
      fixture.repository.getById.mockResolvedValue(OIDC_CLIENT);
      fixture.repository.findByName.mockResolvedValue(null);
      fixture.repository.findById.mockResolvedValue(OIDC_CLIENT);

      await expect(
        fixture.update('oidc-client-uuid', { oidcClientId: 'only-id' }, undefined, undefined, true),
      ).rejects.toThrow('OIDC client ID and client secret must both be provided when updating credentials');
    });

    it('should require an issuer on update when OIDC_ISSUER is not configured', async () => {
      delete process.env.OIDC_ISSUER;
      fixture.repository.getById.mockResolvedValue(API_KEY_CLIENT);
      fixture.repository.findByName.mockResolvedValue(null);
      fixture.repository.findById.mockResolvedValue(API_KEY_CLIENT);

      await expect(
        fixture.update(
          'test-uuid',
          {
            authenticationType: AuthenticationType.OIDC,
            oidcClientId: 'oidc-client-id',
            oidcClientSecret: 'oidc-client-secret',
            oidcIssuer: '',
          },
          undefined,
          undefined,
          true,
        ),
      ).rejects.toThrow('OIDC issuer is required because OIDC_ISSUER is not configured on the controller');
    });

    it('should validate a changed per-client issuer on update', async () => {
      fixture.repository.getById.mockResolvedValue(OIDC_CLIENT);
      fixture.repository.findByName.mockResolvedValue(null);
      fixture.repository.findById.mockResolvedValue(OIDC_CLIENT);
      fixture.repository.update.mockResolvedValue(OIDC_CLIENT);

      await fixture.update(
        'oidc-client-uuid',
        {
          oidcIssuer: 'https://other-idp.example.org/realms/x',
          oidcClientId: 'oidc-client-id',
          oidcClientSecret: 'oidc-client-secret',
        },
        undefined,
        undefined,
        true,
      );

      expect(validateClientEndpointWithDnsOrThrow).toHaveBeenCalledWith('https://other-idp.example.org/realms/x');
      expect(fixture.repository.update).toHaveBeenCalledWith(
        'oidc-client-uuid',
        expect.objectContaining({ oidcIssuer: 'https://other-idp.example.org/realms/x' }),
      );
    });

    it('should update OIDC credentials and clear the cache of the previous configuration', async () => {
      const updateDto: UpdateClientDto = {
        oidcClientId: 'new-client-id',
        oidcClientSecret: 'new-client-secret',
      };

      fixture.repository.getById.mockResolvedValue(OIDC_CLIENT);
      fixture.repository.findByName.mockResolvedValue(null);
      fixture.repository.findById.mockResolvedValue(OIDC_CLIENT);
      fixture.repository.update.mockResolvedValue({ ...OIDC_CLIENT, ...updateDto });

      await fixture.update('oidc-client-uuid', updateDto, undefined, undefined, true);

      expect(fixture.tokens.clearCache).toHaveBeenCalledWith(TRUSTED_OIDC_ISSUER, 'oidc-client-id');
    });

    it('should not clear the token cache when nothing OIDC related changes', async () => {
      fixture.repository.getById.mockResolvedValue(OIDC_CLIENT);
      fixture.repository.findByName.mockResolvedValue(null);
      fixture.repository.findById.mockResolvedValue(OIDC_CLIENT);
      fixture.repository.update.mockResolvedValue({ ...OIDC_CLIENT, name: 'Renamed' });

      await fixture.update('oidc-client-uuid', { name: 'Renamed' }, undefined, undefined, true);

      expect(fixture.tokens.clearCache).not.toHaveBeenCalled();
    });

    describe('mtls', () => {
      const pki = createTestPki();
      const mtlsClient = {
        ...API_KEY_CLIENT,
        authenticationType: AuthenticationType.MTLS,
        mtlsCertificate: pki.client.pem,
        mtlsPrivateKey: pki.client.privateKeyPem,
      } as ClientEntity;
      const arrange = (before: ClientEntity) => {
        fixture.repository.getById.mockResolvedValue(before);
        fixture.repository.findByName.mockResolvedValue(null);
        fixture.repository.findById.mockResolvedValue(before);
        fixture.repository.update.mockImplementation(async (_id, data) => ({ ...before, ...data }) as ClientEntity);
      };

      it('should require a valid pair when switching to mtls', async () => {
        arrange(API_KEY_CLIENT);

        await expect(
          fixture.update('test-uuid', { authenticationType: AuthenticationType.MTLS }, undefined, undefined, true),
        ).rejects.toThrow('Client certificate and private key are required for the mtls authentication type');

        await fixture.update(
          'test-uuid',
          {
            authenticationType: AuthenticationType.MTLS,
            mtlsCertificate: pki.client.pem,
            mtlsPrivateKey: pki.client.privateKeyPem,
          },
          undefined,
          undefined,
          true,
        );

        expect(fixture.repository.update).toHaveBeenCalledWith(
          'test-uuid',
          expect.objectContaining({ mtlsCertificate: pki.client.pem, mtlsPrivateKey: pki.client.privateKeyPem }),
        );
      });

      it('should keep the stored pair for unrelated updates and require both to rotate it', async () => {
        arrange(mtlsClient);

        await fixture.update('test-uuid', { name: 'Renamed' }, undefined, undefined, true);

        expect(fixture.repository.update).toHaveBeenLastCalledWith('test-uuid', { name: 'Renamed' });

        await expect(
          fixture.update('test-uuid', { mtlsCertificate: pki.intermediateClient.pem }, undefined, undefined, true),
        ).rejects.toThrow(BadRequestException);
      });

      it('should drop the stored certificate and key when switching away from mtls', async () => {
        arrange(mtlsClient);

        await fixture.update(
          'test-uuid',
          { authenticationType: AuthenticationType.API_KEY, apiKey: 'new-key' },
          undefined,
          undefined,
          true,
        );

        expect(fixture.repository.update).toHaveBeenCalledWith(
          'test-uuid',
          expect.objectContaining({ mtlsCertificate: null, mtlsPrivateKey: null, apiKey: 'new-key' }),
        );
      });

      it('should reject certificates for other authentication types', async () => {
        arrange(API_KEY_CLIENT);

        await expect(
          fixture.update('test-uuid', { mtlsCertificate: pki.client.pem }, undefined, undefined, true),
        ).rejects.toThrow('Client certificates are only used with the mtls authentication type');
      });
    });

    describe('credential re-entry on target changes', () => {
      const arrangeBefore = (before: ClientEntity) => {
        fixture.repository.getById.mockResolvedValue(before);
        fixture.repository.findByName.mockResolvedValue(null);
        fixture.repository.findById.mockResolvedValue(before);
        fixture.repository.update.mockImplementation(async (_id, data) => ({ ...before, ...data }) as ClientEntity);
      };

      it('rejects an endpoint change of an API key workspace without a new API key', async () => {
        arrangeBefore(API_KEY_CLIENT);

        await expect(
          fixture.update('test-uuid', { endpoint: 'https://attacker.example.net' }, undefined, undefined, true),
        ).rejects.toThrow(
          'The API key must be re-entered when the endpoint or authentication type of a workspace changes',
        );
        expect(fixture.repository.update).not.toHaveBeenCalled();
      });

      it('treats a cosmetically different endpoint as unchanged', async () => {
        arrangeBefore(API_KEY_CLIENT);

        await fixture.update('test-uuid', { endpoint: 'HTTPS://Example.com/api/' }, undefined, undefined, true);

        expect(fixture.repository.update).toHaveBeenCalled();
      });

      it('rejects an endpoint change of an OIDC workspace without the client credentials', async () => {
        arrangeBefore(OIDC_CLIENT);

        await expect(
          fixture.update('oidc-client-uuid', { endpoint: 'https://attacker.example.net' }, undefined, undefined, true),
        ).rejects.toThrow(BadRequestException);
        expect(fixture.repository.update).not.toHaveBeenCalled();
      });

      it('rejects an OIDC issuer change without the client credentials', async () => {
        arrangeBefore(OIDC_CLIENT);

        await expect(
          fixture.update(
            'oidc-client-uuid',
            { oidcIssuer: 'https://other-idp.example.org/realms/x' },
            undefined,
            undefined,
            true,
          ),
        ).rejects.toThrow(/OIDC client ID and client secret must be re-entered/);
      });

      it('rejects an endpoint change of an mTLS workspace without the key material', async () => {
        const pki = createTestPki();

        arrangeBefore({
          ...API_KEY_CLIENT,
          authenticationType: AuthenticationType.MTLS,
          mtlsCertificate: pki.client.pem,
          mtlsPrivateKey: pki.client.privateKeyPem,
        } as ClientEntity);

        await expect(
          fixture.update('test-uuid', { endpoint: 'https://attacker.example.net' }, undefined, undefined, true),
        ).rejects.toThrow(/client certificate and private key must be re-entered/);
      });

      it('requires a new API key when switching to API key authentication', async () => {
        arrangeBefore(OIDC_CLIENT);

        await expect(
          fixture.update(
            'oidc-client-uuid',
            { authenticationType: AuthenticationType.API_KEY },
            undefined,
            undefined,
            true,
          ),
        ).rejects.toThrow(/API key must be re-entered/);
      });
    });
  });
});
