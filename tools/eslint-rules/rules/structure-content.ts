/** One exported class per file, named after it and last in it. Everything else that is exported has its own folder. */
import { ESLintUtils, type TSESTree } from '@typescript-eslint/utils';

import { checkedFile, structure } from './utils/layout';

// NOTE: The rule will be available in ESLint configs as "@nx/workspace-structure-content"
export const RULE_NAME = 'structure-content';

const CONSTANT_NAME = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/;

export const rule = ESLintUtils.RuleCreator(() => __filename)({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: { description: 'A file contains what its folder is for, and its class is named after the file.' },
    schema: [],
    messages: {
      className: "The class of {{file}} has to be called '{{expected}}', or the file is renamed.",
      afterClass: 'Move this above the class. Nothing comes after it.',
      type: "Types that others use belong in types/, or in the api part if other areas need them. Move '{{name}}'.",
      function: "Functions that others use belong in utils/. Move '{{name}}'.",
      constant: "Constants that are exported belong in constants/. Move '{{name}}'.",
    },
  },
  defaultOptions: [],
  create(context) {
    const file = checkedFile(context.filename);

    if (!file) {
      return {};
    }

    const { layout, classNameFor } = structure;
    const holdsClass = layout.classFolders.includes(file.folder) && !file.name.endsWith('.routes.ts');
    const holdsConstants = file.folder === '' || layout.constantFolders.includes(file.folder);
    const className = (node: TSESTree.ClassDeclaration) => {
      const expected = classNameFor(file.name);

      // `OfferUsersDnsService` and `OfferUsersDNSService` are the same name.
      if (node.id && node.id.name.toLowerCase() !== expected.toLowerCase()) {
        context.report({ node: node.id, messageId: 'className', data: { file: file.name, expected } });
      }
    };
    const exported = (node: TSESTree.ExportNamedDeclaration) => {
      const { declaration } = node;

      if (!declaration) return;

      if (declaration.type === 'ClassDeclaration') {
        if (holdsClass) className(declaration);
      } else if (declaration.type === 'TSInterfaceDeclaration' || declaration.type === 'TSTypeAliasDeclaration') {
        if (holdsClass) context.report({ node, messageId: 'type', data: { name: declaration.id.name } });
      } else if (declaration.type === 'FunctionDeclaration') {
        if (holdsClass) context.report({ node, messageId: 'function', data: { name: declaration.id?.name ?? '' } });
      } else if (declaration.type === 'VariableDeclaration' && !holdsConstants) {
        for (const { id } of declaration.declarations) {
          if (id.type === 'Identifier' && CONSTANT_NAME.test(id.name)) {
            context.report({ node, messageId: 'constant', data: { name: id.name } });
          }
        }
      }
    };

    return {
      ExportNamedDeclaration: exported,
      'Program:exit'(program: TSESTree.Program) {
        if (!holdsClass) return;

        const position = program.body.findIndex(
          (node) => node.type === 'ExportNamedDeclaration' && node.declaration?.type === 'ClassDeclaration',
        );

        if (position >= 0 && position < program.body.length - 1) {
          context.report({ node: program.body[position + 1], messageId: 'afterClass' });
        }
      },
    };
  },
});
