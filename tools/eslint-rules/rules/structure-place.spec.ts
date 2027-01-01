import { RuleTester } from '@typescript-eslint/rule-tester';
import type { RuleTesterConfig } from '@typescript-eslint/rule-tester';

import { rule, RULE_NAME } from './structure-place';

const ruleTester = new RuleTester({
  languageOptions: {
    parser: require('@typescript-eslint/parser'),
  },
} as RuleTesterConfig);
const backend = (file: string): string => `/repo/libs/domains/decabill/areas/offers/backend/src/${file}`;

ruleTester.run(RULE_NAME, rule, {
  valid: [
    { filename: backend('services/offer.service.ts'), code: 'export class OfferService {}' },
    { filename: '/repo/libs/domains/shared/backend/util-x/src/lib/any.helper.ts', code: '' },
  ],
  invalid: [
    { filename: backend('controllers/offer.service.ts'), code: '', errors: [{ messageId: 'place' }] },
    { filename: backend('offer-format.ts'), code: '', errors: [{ messageId: 'place' }] },
  ],
});
