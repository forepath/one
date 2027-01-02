import { RuleTester } from '@typescript-eslint/rule-tester';
import type { RuleTesterConfig } from '@typescript-eslint/rule-tester';

import { rule, RULE_NAME } from './structure-method-names';

const ruleTester = new RuleTester({
  languageOptions: {
    parser: require('@typescript-eslint/parser'),
  },
} as RuleTesterConfig);
const backend = (file: string): string => `/repo/libs/domains/decabill/areas/offers/backend/src/${file}`;
const service = backend('services/a.service.ts');

ruleTester.run(RULE_NAME, rule, {
  valid: [
    { filename: service, code: 'class A { async findOffer(): Promise<Offer | null> { return null; } }' },
    { filename: service, code: 'class A { find(): null | string { return null; } issue() {} constructor() {} }' },
    { filename: service, code: 'class A { finish(): number { return 1; } domains(): string[] { return []; } }' },
    { filename: backend('webhooks/a.webhook.ts'), code: 'class A { handle() {} }' },
    { filename: backend('jobs/a.job.ts'), code: 'class A { find(): Promise<Payload[]> { return []; } }' },
    { filename: '/repo/apps/a/src/b.service.ts', code: 'class A { handleAll() {} }' },
  ],
  invalid: [
    {
      filename: service,
      code: 'class A { handleOffer() {} process() {} }',
      errors: [{ messageId: 'emptyWord' }, { messageId: 'emptyWord' }],
    },
    {
      filename: backend('webhooks/a.webhook.ts'),
      code: 'class A { handleStripe() {} }',
      errors: [{ messageId: 'emptyWord' }],
    },
    {
      filename: service,
      code: 'class A { findAll(): Promise<Offer[]> { return []; } findOne(): Offer | undefined { return undefined; } }',
      errors: [{ messageId: 'nullable' }, { messageId: 'nullable' }],
    },
  ],
});
