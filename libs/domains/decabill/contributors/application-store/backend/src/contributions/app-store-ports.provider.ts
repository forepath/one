import type { PortClaim, PortClaimSource } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { AppStoreApiService } from '../services/app-store-api.service';

/** Ports that applications publish on a server. */
@Injectable()
export class AppStorePortsProvider implements PortClaimSource {
  constructor(private readonly store: AppStoreApiService) {}

  async listPortClaims(serviceId: string): Promise<PortClaim[]> {
    return await this.store.portClaims(serviceId);
  }
}
