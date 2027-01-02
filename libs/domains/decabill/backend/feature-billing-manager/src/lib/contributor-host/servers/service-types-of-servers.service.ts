import { Injectable } from '@nestjs/common';

import { ServiceTypesRepository } from '../../repositories/service-types.repository';
import type { ServerServiceType, ServerServiceTypesApi } from '../../servers/types/server-service-types.types';

/** Tells the area servers which providers a service type allows. Goes with the area catalog. */
@Injectable()
export class ServiceTypesOfServersService implements ServerServiceTypesApi {
  constructor(private readonly serviceTypes: ServiceTypesRepository) {}

  async get(serviceTypeId: string): Promise<ServerServiceType> {
    const { provider, allowedProviders, providerDefaults } = await this.serviceTypes.findByIdOrThrow(serviceTypeId);

    return { provider, allowedProviders, providerDefaults };
  }
}
