import { RuleTester } from '@typescript-eslint/rule-tester';
import type { RuleTesterConfig } from '@typescript-eslint/rule-tester';

import { rule, RULE_NAME } from './structure-content';

const ruleTester = new RuleTester({
  languageOptions: {
    parser: require('@typescript-eslint/parser'),
  },
} as RuleTesterConfig);
const backend = (file: string): string => `/repo/libs/domains/decabill/areas/offers/backend/src/${file}`;
const service = backend('services/offer-issue.service.ts');

ruleTester.run(RULE_NAME, rule, {
  valid: [
    {
      filename: service,
      code: 'const PAGE_SIZE = 50;\ninterface Row { id: string }\nexport class OfferIssueService {}',
    },
    { filename: backend('services/user-dns.service.ts'), code: 'export class UserDNSService {}' },
    { filename: backend('dto/offer.dto.ts'), code: 'export class OfferDto {}\nexport class OfferLineDto {}' },
    { filename: backend('constants/offer.constants.ts'), code: 'export const OFFER_LIMIT = 1;' },
    { filename: backend('offers.area.ts'), code: 'export const OFFERS = 1;' },
    { filename: backend('utils/offer.utils.ts'), code: 'export const toOfferDto = () => 1;' },
    { filename: backend('services/offer-issue.service.spec.ts'), code: 'export const A = 1;\nexport class B {}' },
    { filename: '/repo/apps/a/src/b.service.ts', code: 'export class C {}\nexport interface D {}' },
  ],
  invalid: [
    { filename: service, code: 'export class OfferService {}', errors: [{ messageId: 'className' }] },
    {
      filename: service,
      code: 'export interface Row {}\nexport type Id = string;\nexport function a() {}\nexport class OfferIssueService {}',
      errors: [{ messageId: 'type' }, { messageId: 'type' }, { messageId: 'function' }],
    },
    {
      filename: service,
      code: 'export const OFFER_LIMIT = 1;\nexport class OfferIssueService {}\nconst a = 1;',
      errors: [{ messageId: 'constant' }, { messageId: 'afterClass' }],
    },
    {
      filename: backend('utils/offer.utils.ts'),
      code: 'export const OFFER_LIMIT = 1, other = 2;',
      errors: [{ messageId: 'constant', data: { name: 'OFFER_LIMIT' } }],
    },
  ],
});
