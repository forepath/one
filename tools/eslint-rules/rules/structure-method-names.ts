/** The first word of a method says what happens, and `find` may come back empty-handed. */
import { ESLintUtils, type TSESTree } from '@typescript-eslint/utils';

import { checkedFile, structure } from './utils/layout';

// NOTE: The rule will be available in ESLint configs as "@nx/workspace-structure-method-names"
export const RULE_NAME = 'structure-method-names';

const firstWord = (name: string): string => /^[a-z]+/.exec(name)?.[0] ?? '';

/** `Promise<A | null>` and `A | null` contain `null`, `Promise<A>` does not. */
function allowsNull(type: TSESTree.TypeNode): boolean {
  if (type.type === 'TSNullKeyword') return true;

  if (type.type === 'TSUnionType') return type.types.some(allowsNull);

  return type.type === 'TSTypeReference' && (type.typeArguments?.params.some(allowsNull) ?? false);
}

export const rule = ESLintUtils.RuleCreator(() => __filename)({
  name: RULE_NAME,
  meta: {
    type: 'suggestion',
    docs: { description: 'Methods start with a word that says what happens.' },
    schema: [],
    messages: {
      emptyWord:
        "'{{word}}' does not say what happens. Name the action, such as get, list, create, issue or cancel: '{{name}}'.",
      nullable:
        "'{{name}}' returns null if nothing is found. Add null to the return type, or use get (error if missing) or list (several).",
    },
  },
  defaultOptions: [],
  create(context) {
    const file = checkedFile(context.filename);

    if (!file) {
      return {};
    }

    const { emptyWords, allowedFolders, nullableWords, nullableFolders } = structure.layout.methodNames;

    return {
      MethodDefinition(node) {
        if (node.key.type !== 'Identifier' || node.kind !== 'method') return;

        const { name } = node.key;
        const word = firstWord(name);

        if (emptyWords.includes(word) && !(name === word && allowedFolders.includes(file.folder))) {
          context.report({ node: node.key, messageId: 'emptyWord', data: { word, name } });
        }

        const returns = node.value.returnType?.typeAnnotation;

        if (nullableWords.includes(word) && nullableFolders.includes(file.folder) && returns && !allowsNull(returns)) {
          context.report({ node: node.key, messageId: 'nullable', data: { name } });
        }
      },
    };
  },
});
