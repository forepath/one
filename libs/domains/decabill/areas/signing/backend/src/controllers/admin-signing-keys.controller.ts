import {
  type PaginatedSigningKeysResponse,
  SigningKeyKind,
  type SigningKeyResponse,
  SigningKeyOwnerType,
} from '@decabill/signing-api';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { BadRequestException, Controller, Get, Post, Query, StreamableFile } from '@nestjs/common';

import { DOCUMENTS_ADMIN_SCOPE } from '../constants/signing.constants';
import { SigningKeysService } from '../services/signing-keys.service';
import { toSigningKeyResponse } from '../utils/signing-key-response.utils';

/**
 * Document signing PKI of the tenant (admins only): list keys (public data only; private keys are never returned),
 * rotate the platform seal key and download the root certificates (to trust them in PDF readers).
 */
@Controller('admin/billing/signing-keys')
@UsersRoles(UserRole.ADMIN)
@RequireScopes(DOCUMENTS_ADMIN_SCOPE)
export class AdminSigningKeysController {
  constructor(private readonly keys: SigningKeysService) {}

  @Get()
  async list(
    @Query('kind') kind?: string,
    @Query('ownerType') ownerType?: string,
    @Query('ownerId') ownerId?: string,
    @Query('limit') limitRaw?: string,
    @Query('offset') offsetRaw?: string,
    @Query('search') searchRaw?: string,
  ): Promise<PaginatedSigningKeysResponse> {
    if (kind && !Object.values(SigningKeyKind).includes(kind as SigningKeyKind)) {
      throw new BadRequestException('Unknown key kind');
    }

    if (ownerType && !Object.values(SigningKeyOwnerType).includes(ownerType as SigningKeyOwnerType)) {
      throw new BadRequestException('Unknown owner type');
    }

    if (ownerId && !/^[0-9a-f-]{36}$/i.test(ownerId)) {
      throw new BadRequestException('Owner id must be a UUID');
    }

    const limit = Math.min(Math.max(Number(limitRaw) || 50, 1), 200);
    const offset = Math.max(Number(offsetRaw) || 0, 0);
    const { items, total } = await this.keys.listKeys(
      getTenantIdOrDefault(),
      {
        ...(kind ? { kind: kind as SigningKeyKind } : {}),
        ...(ownerType ? { ownerType: ownerType as SigningKeyOwnerType } : {}),
        ...(ownerId ? { ownerId } : {}),
        ...(searchRaw?.trim() ? { search: searchRaw.trim().slice(0, 200) } : {}),
      },
      limit,
      offset,
    );

    return { items: items.map(toSigningKeyResponse), total, limit, offset };
  }

  /** Retires the platform seal key and issues a new one; documents sealed before keep verifying. */
  @Post('platform/rotate')
  async rotatePlatformKey(): Promise<SigningKeyResponse> {
    return toSigningKeyResponse((await this.keys.rotatePlatformSealKey(getTenantIdOrDefault())).entity);
  }

  /** Root certificates (active first, then retired) as PEM bundle; creates the CA on first use. */
  @Get('root-certificates')
  async rootCertificates(): Promise<StreamableFile> {
    const pem = await this.keys.exportRootCertificates(getTenantIdOrDefault());

    return new StreamableFile(Buffer.from(pem, 'utf8'), {
      type: 'application/x-pem-file',
      disposition: 'attachment; filename="document-signing-root-certificates.pem"',
    });
  }
}
