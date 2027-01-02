/** Shows the message of the structure check for a wrong folder or file name already in the editor. */
import { ESLintUtils } from '@typescript-eslint/utils';

import { structure } from './utils/layout';

// NOTE: The rule will be available in ESLint configs as "@nx/workspace-structure-place"
export const RULE_NAME = 'structure-place';

export const rule = ESLintUtils.RuleCreator(() => __filename)({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: { description: 'Files of areas and contributors are in the folder that tools/structure/layout.json names.' },
    schema: [],
    messages: { place: '{{message}}' },
  },
  defaultOptions: [],
  create(context) {
    return {
      Program(node) {
        const message = structure.checkPlace(context.filename);

        if (message) {
          context.report({ node, messageId: 'place', data: { message } });
        }
      },
    };
  },
});
