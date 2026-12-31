import { DomainContactEntity } from './domain-contact.entity';
import { DomainOperationEntity } from './domain-operation.entity';
import { DomainRegistrarStateEntity } from './domain-registrar-state.entity';
import { DomainTldEntity } from './domain-tld.entity';
import { DomainEntity } from './domain.entity';

export const DOMAIN_MANAGER_ENTITIES = [
  DomainEntity,
  DomainContactEntity,
  DomainOperationEntity,
  DomainTldEntity,
  DomainRegistrarStateEntity,
];
