/**
 * One Angular component per folder: `<name>.component.ts` lives in a folder named `<name>`, together with its
 * template, stylesheet, spec and stories (and helpers only it uses), and declares exactly one component.
 */
import { basename, dirname } from 'node:path';

import { ESLintUtils } from '@typescript-eslint/utils';

import {
  collectComponentImport,
  componentMetadata,
  componentNameFromFile,
  isExemptFile,
} from './utils/angular-component';

// NOTE: The rule will be available in ESLint configs as "@nx/workspace-angular-component-folder"
export const RULE_NAME = 'angular-component-folder';

export const rule = ESLintUtils.RuleCreator(() => __filename)({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: {
      description:
        'Every Angular component lives in its own folder named like the component: <name>/<name>.component.ts.',
    },
    schema: [],
    messages: {
      folder: "Move '{{file}}' into its own folder: '{{expected}}'.",
      multipleComponents: 'Declare one component per file and folder; move this component into its own folder.',
    },
  },
  defaultOptions: [],
  create(context) {
    const filename = context.filename;

    if (isExemptFile(filename)) {
      return {};
    }

    const componentNames = new Set<string>();
    const name = componentNameFromFile(filename);
    let components = 0;

    return {
      ImportDeclaration(node) {
        collectComponentImport(node, componentNames);
      },
      Decorator(node) {
        if (!componentMetadata(node, componentNames)) {
          return;
        }

        components += 1;

        if (components > 1) {
          context.report({ node, messageId: 'multipleComponents' });

          return;
        }

        // Files not named <name>.component.ts are reported by angular-component-files.
        if (name && basename(dirname(filename)) !== name) {
          context.report({
            node,
            messageId: 'folder',
            data: { file: basename(filename), expected: `${name}/${name}.component.ts` },
          });
        }
      },
    };
  },
});
