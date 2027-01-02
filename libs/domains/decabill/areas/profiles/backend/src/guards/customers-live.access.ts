import { ADMINISTRATIVE_USER_ROLES } from '@forepath/shared/backend/util-access';
import type { LiveAccess, LiveViewer } from '@forepath/shared/backend/util-live';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';

/** Like the routes: staff reads all customers, and customers their own profile. */
@Injectable()
export class CustomersLiveAccess implements LiveAccess {
  /** The live module creates the rule outside of the area, so it has to look for the repository. */
  constructor(private readonly moduleRef: ModuleRef) {}

  canReadAll({ roles, hasScope }: LiveViewer): boolean {
    return ADMINISTRATIVE_USER_ROLES.some((role) => roles.includes(role)) && hasScope('customer_profile:admin');
  }

  async readersOf(ids: readonly string[]): Promise<ReadonlyMap<string, readonly string[]>> {
    const owners = await this.moduleRef.get(CustomerProfilesRepository, { strict: false }).listOwners(ids);

    return new Map(owners.map(({ id, userId }) => [id, [userId]]));
  }
}
