import { RuleTester } from '@typescript-eslint/rule-tester';
import type { RuleTesterConfig } from '@typescript-eslint/rule-tester';

import { rule, RULE_NAME } from './angular-component-folder';

const componentImport = "import { Component } from '@angular/core';\n";
const component = (className: string): string =>
  `@Component({ selector: 'test', template: '' })\nexport class ${className} {}\n`;
const ruleTester = new RuleTester({
  languageOptions: {
    parser: require('@typescript-eslint/parser'),
  },
} as RuleTesterConfig);

ruleTester.run(RULE_NAME, rule, {
  valid: [
    { filename: '/repo/src/lib/vehicle-form/vehicle-form.component.ts', code: componentImport + component('A') },
    // Specs and stories may declare host components anywhere.
    {
      filename: '/repo/src/lib/vehicles/vehicle-form.component.spec.ts',
      code: componentImport + component('A') + component('B'),
    },
    { filename: '/repo/src/lib/vehicles/vehicle.stories.ts', code: componentImport + component('A') },
    { filename: '/repo/src/lib/vehicles/vehicle-geo.ts', code: 'export const geo = 1;\n' },
  ],
  invalid: [
    {
      filename: '/repo/src/lib/vehicles/vehicle-form.component.ts',
      code: componentImport + component('A'),
      errors: [
        {
          messageId: 'folder',
          data: { file: 'vehicle-form.component.ts', expected: 'vehicle-form/vehicle-form.component.ts' },
        },
      ],
    },
    {
      filename: '/repo/src/lib/vehicle-form/vehicle-form.component.ts',
      code: componentImport + component('A') + component('B'),
      errors: [{ messageId: 'multipleComponents' }],
    },
  ],
});
