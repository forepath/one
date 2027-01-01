/** Who may use whom inside an area or contributor, for example no repository in a controller. */
import { ESLintUtils, type TSESTree } from '@typescript-eslint/utils';

import { checkedFile, structure } from './utils/layout';

// NOTE: The rule will be available in ESLint configs as "@nx/workspace-structure-dependencies"
export const RULE_NAME = 'structure-dependencies';

export const rule = ESLintUtils.RuleCreator(() => __filename)({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: { description: 'The kinds of files only use what tools/structure/layout.json allows.' },
    schema: [],
    messages: {
      folder: 'Do not use "{{used}}/" in "{{folder}}/". {{why}}.',
      name: 'Do not use {{used}} in "{{folder}}/". {{why}}.',
    },
  },
  defaultOptions: [],
  create(context) {
    const file = checkedFile(context.filename);
    const limits = file && structure.layout.mayNotUse[file.folder];

    if (!file || !limits) {
      return {};
    }

    const report = (node: TSESTree.Node, messageId: 'folder' | 'name', used: string) =>
      context.report({ node, messageId, data: { used, folder: file.folder, why: limits.why } });

    return {
      ImportDeclaration(node) {
        // Types vanish in the built code, so they create no dependency.
        if (node.importKind === 'type') return;

        const path = node.source.value;

        if (path.startsWith('.')) {
          const used = path.split('/').find((segment) => limits.folders?.includes(segment));

          if (used) report(node, 'folder', used);

          return;
        }

        for (const specifier of node.specifiers) {
          if (specifier.type !== 'ImportSpecifier' || specifier.importKind === 'type') continue;

          const name = specifier.imported.type === 'Identifier' ? specifier.imported.name : specifier.imported.value;

          if (limits.names?.includes(name)) report(specifier, 'name', name);
        }
      },
    };
  },
});
