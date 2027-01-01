import { RuleTester } from '@typescript-eslint/rule-tester';
import type { RuleTesterConfig } from '@typescript-eslint/rule-tester';

import { rule, RULE_NAME } from './structure-dependencies';

const ruleTester = new RuleTester({
  languageOptions: {
    parser: require('@typescript-eslint/parser'),
  },
} as RuleTesterConfig);
const backend = (file: string): string => `/repo/libs/domains/decabill/areas/offers/backend/src/${file}`;
const page = '/repo/libs/domains/decabill/areas/offers/console/src/pages/offers/offers.component.ts';

ruleTester.run(RULE_NAME, rule, {
  valid: [
    { filename: backend('controllers/a.controller.ts'), code: "import { A } from '../services/a.service';" },
    { filename: backend('controllers/a.controller.ts'), code: "import type { A } from '../entities/a.entity';" },
    { filename: backend('repositories/a.repository.ts'), code: "import { Repository } from 'typeorm';" },
    { filename: backend('services/a.service.ts'), code: "import { type DataSource } from 'typeorm';" },
    { filename: backend('services/a.service.spec.ts'), code: "import { DataSource } from 'typeorm';" },
    { filename: page, code: "import { OffersFacade } from '../../state/offers/offers.facade';" },
    { filename: backend('jobs/a.job.ts'), code: "import { A } from '../repositories/a.repository';" },
  ],
  invalid: [
    {
      filename: backend('controllers/a.controller.ts'),
      code: "import { A } from '../repositories/a.repository';",
      errors: [{ messageId: 'folder' }],
    },
    {
      filename: backend('services/a.service.ts'),
      code: "import { InjectRepository } from '@nestjs/typeorm';\nimport { In, Repository } from 'typeorm';",
      errors: [
        {
          messageId: 'name',
          data: { used: 'InjectRepository', folder: 'services', why: 'A service reaches tables through a repository' },
        },
        { messageId: 'name' },
      ],
    },
    {
      filename: page,
      code: "import { OffersApiService } from '../../services/offers-api.service';",
      errors: [{ messageId: 'folder' }],
    },
  ],
});
