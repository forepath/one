import type {
  NotificationRoute,
  RecipientDirectory,
  RecipientProfile,
  ReferenceCarrier,
} from '@decabill/notifications-api';
import { CUSTOMERS, type CustomersApi, REFERENCE_LOOKUP, type ReferenceLookupApi } from '@decabill/profiles-api';
import { UsersRepository } from '@forepath/identity/backend';
import { Inject, Injectable, Logger } from '@nestjs/common';

/** Tells the area for notifications who customers are, and where their emails go. */
@Injectable()
export class RecipientDirectoryService implements RecipientDirectory {
  private readonly logger = new Logger(RecipientDirectoryService.name);

  constructor(
    @Inject(CUSTOMERS) private readonly customers: CustomersApi,
    private readonly users: UsersRepository,
    @Inject(REFERENCE_LOOKUP) private readonly references: ReferenceLookupApi,
  ) {}

  async findProfile(userId: string): Promise<RecipientProfile | null> {
    return await this.customers.findByUserId(userId);
  }

  async findAccountEmail(userId: string): Promise<string | undefined> {
    return (await this.users.findByIdForTenant(userId))?.email?.trim() || undefined;
  }

  /** Looked up when the email goes out, so a corrected address also counts for older documents. Errors are skipped. */
  async findReferenceRoute(userId: string, document: ReferenceCarrier): Promise<NotificationRoute | null> {
    try {
      return await this.references.findRoute(userId, document);
    } catch (error) {
      this.logger.warn(
        `Reference routing lookup failed for user ${userId}: ${error instanceof Error ? error.message : String(error)}`,
      );

      return null;
    }
  }
}
