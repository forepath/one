import { IDENTITY_USER_DELETION_GUARD } from '@forepath/identity/backend';
import { Global, Module } from '@nestjs/common';

import { BillingUserDeletionGuard } from '../auth/billing-user-deletion.guard';

/** Keeps accounts with invoices or subscriptions from being deleted. */
@Global()
@Module({
  providers: [
    BillingUserDeletionGuard,
    { provide: IDENTITY_USER_DELETION_GUARD, useExisting: BillingUserDeletionGuard },
  ],
  exports: [IDENTITY_USER_DELETION_GUARD],
})
export class BillingUserDeletionModule {}
