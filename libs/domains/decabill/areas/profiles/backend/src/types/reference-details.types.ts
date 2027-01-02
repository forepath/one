import type { CustomerReferenceEntity } from '../entities/customer-reference.entity';

/** What is known about a reference besides its value. */
export type ReferenceDetails = Partial<
  Pick<CustomerReferenceEntity, 'issuedOn' | 'validUntil' | 'label' | 'notificationRoute'>
>;
