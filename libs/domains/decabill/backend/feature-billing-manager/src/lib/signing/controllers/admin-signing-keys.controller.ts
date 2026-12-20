import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { BadRequestException, Controller, Get, Post, Query, StreamableFile } from '@nestjs/common';

import { SigningKeyKind, SigningKeyOwnerType } from '../constants/signing.constants';
import type { PaginatedSigningKeysResponseDto, SigningKeyResponseDto } from '../dto/document-verification.dto';
import type { SigningKeyEntity } from '../entities/signing-key.entity';
import { SigningKeysRepository } from '../repositories/signing-keys.repository';
import { SigningKeysService } from '../services/signing-keys.service';

function toResponse(row: SigningKeyEntity): SigningKeyResponseDto {
  return {
    id: row.id,
    kind: row.kind,
    ownerType: row.ownerType,
    ownerId: row.ownerId ?? null,
    algorithm: row.algorithm,
    subjectName: row.subjectName,
    fingerprint: row.fingerprint,
    certificateSerial: row.certificateSerial,
    notBefore: row.notBefore.toISOString(),
    notAfter: row.notAfter.toISOString(),
    createdAt: row.createdAt.toISOString(),
    retiredAt: row.retiredAt ? row.retiredAt.toISOString() : null,
  };
}

/**
 * Document signing PKI of the tenant (admins only): list keys (public data only; private keys are never returned),
 * rotate the platform seal key and download the root certificates (to trust them in PDF readers).
 */
@Controller('admin/billing/signing-keys')
@UsersRoles(UserRole.ADMIN)
@RequireScopes('documents:admin')
export class AdminSigningKeysController {
  constructor(
    private readonly keys: SigningKeysService,
    private readonly repository: SigningKeysRepository,
  ) {}

  @Get()
  async list(
    @Query('kind') kind?: string,
    @Query('ownerType') ownerType?: string,
    @Query('ownerId') ownerId?: string,
    @Query('limit') limitRaw?: string,
    @Query('offset') offsetRaw?: string,
    @Query('search') searchRaw?: string,
  ): Promise<PaginatedSigningKeysResponseDto> {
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
    const { items, total } = await this.repository.list(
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

    return { items: items.map(toResponse), total, limit, offset };
  }

  /** Retires the platform seal key and issues a new one; documents sealed before keep verifying. */
  @Post('platform/rotate')
  async rotatePlatformKey(): Promise<SigningKeyResponseDto> {
    return toResponse((await this.keys.rotatePlatformSealKey(getTenantIdOrDefault())).entity);
  }

  /** Root certificates (active first, then retired) as PEM bundle; creates the CA on first use. */
  @Get('root-certificates')
  async rootCertificates(): Promise<StreamableFile> {
    const tenantId = getTenantIdOrDefault();

    await this.keys.getTenantCa(tenantId);

    const roots = await this.repository.findTenantCas(tenantId);
    const pem = roots.map((row) => row.certificatePem.trim()).join('\n');

    return new StreamableFile(Buffer.from(`${pem}\n`, 'utf8'), {
      type: 'application/x-pem-file',
      disposition: 'attachment; filename="document-signing-root-certificates.pem"',
    });
  }
}
