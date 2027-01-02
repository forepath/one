import type { PortClaim, PortClaimsApi, PortClaimSource } from '@forepath/decabill/backend/util-contributor-host';
import { assertRegistrationKey } from '@forepath/shared/shared/util-contributor-contract';
import { Injectable } from '@nestjs/common';

/** Which ports contributors take on servers. They ask here before they choose one, without knowing each other. */
@Injectable()
export class PortClaimsService implements PortClaimsApi {
  private readonly sources = new Map<string, PortClaimSource>();

  register(key: string, source: PortClaimSource): void {
    assertRegistrationKey(key);
    this.sources.set(key, source);
  }

  async listClaimsOfOthers(ownKey: string, serviceId: string): Promise<PortClaim[]> {
    const others = [...this.sources].filter(([key]) => key !== ownKey);

    return (await Promise.all(others.map(async ([, source]) => await source.listPortClaims(serviceId)))).flat();
  }
}
