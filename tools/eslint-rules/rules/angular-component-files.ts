/**
 * Angular components keep markup and styles in their own files next to `<name>.component.ts`:
 * `templateUrl: './<name>.component.html'` and, when the component has styles, `styleUrl: './<name>.component.scss'`.
 * Inline `template`/`styles`, foreign or shared stylesheets, empty files and unreferenced sibling files are errors.
 * Shared styles live in SCSS partials that the component's own stylesheet pulls in with `@use`.
 * The only exception is `template: ''` for components that render nothing.
 */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { AST_NODE_TYPES, ESLintUtils, type TSESTree } from '@typescript-eslint/utils';

import {
  collectComponentImport,
  componentMetadata,
  componentNameFromFile,
  isBlankFile,
  isExemptFile,
  metadataProperties,
  pointsAtOwnFile,
  staticString,
} from './utils/angular-component';

// NOTE: The rule will be available in ESLint configs as "@nx/workspace-angular-component-files"
export const RULE_NAME = 'angular-component-files';

const STYLE_EXTENSIONS = ['scss', 'css', 'sass', 'less'];

type MessageIds =
  | 'fileName'
  | 'inlineTemplate'
  | 'missingTemplate'
  | 'templateUrl'
  | 'inlineStyles'
  | 'styleUrl'
  | 'styleUrls'
  | 'missingFile'
  | 'emptyFile'
  | 'unreferencedFile';

export const rule = ESLintUtils.RuleCreator(() => __filename)<[], MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: {
      description:
        'Angular components keep their template and styles in <name>.component.html and <name>.component.scss next to <name>.component.ts.',
    },
    fixable: 'code',
    schema: [],
    messages: {
      fileName: 'Components must be declared in a file named <name>.component.ts.',
      inlineTemplate:
        "Move the inline template into '{{expected}}' and reference it with templateUrl. Only template: '' is allowed inline.",
      missingTemplate: "Add the component template as '{{expected}}' and reference it with templateUrl.",
      templateUrl: "templateUrl must be '{{expected}}'.",
      inlineStyles:
        "Move the inline styles into '{{expected}}' and reference it with styleUrl. Shared styles belong in an SCSS partial pulled in with @use.",
      styleUrl:
        "styleUrl must be the component's own '{{expected}}'. Shared styles belong in an SCSS partial pulled in with @use.",
      styleUrls: "Use a single styleUrl: '{{expected}}'.",
      missingFile: "'{{file}}' does not exist.",
      emptyFile: "'{{file}}' is empty. Delete it and drop its reference instead of keeping an empty file.",
      unreferencedFile: "'{{file}}' is not referenced by the component. Reference it or delete it.",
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
    const folder = dirname(filename);
    const checkOwnFile = (node: TSESTree.Node, file: string): void => {
      const path = join(folder, file);

      if (!existsSync(path)) {
        context.report({ node, messageId: 'missingFile', data: { file } });
      } else if (isBlankFile(path)) {
        context.report({ node, messageId: 'emptyFile', data: { file } });
      }
    };
    /** Reports a wrong resource URL; fixes it only when it already points at the expected file (e.g. missing './'). */
    const checkUrl = (
      property: TSESTree.Property,
      valueNode: TSESTree.Node,
      expectedFile: string,
      messageId: 'templateUrl' | 'styleUrl',
    ): boolean => {
      const expected = `./${expectedFile}`;
      const url = staticString(valueNode);

      if (url === expected) {
        return true;
      }

      const sameFile = url !== null && pointsAtOwnFile(url, expectedFile);

      context.report({
        node: property,
        messageId,
        data: { expected },
        fix: sameFile ? (fixer) => fixer.replaceText(valueNode, `'${expected}'`) : null,
      });

      return sameFile;
    };

    return {
      ImportDeclaration(node) {
        collectComponentImport(node, componentNames);
      },
      Decorator(node) {
        const metadata = componentMetadata(node, componentNames);

        if (!metadata) {
          return;
        }

        if (!name) {
          context.report({ node, messageId: 'fileName' });

          return;
        }

        const htmlFile = `${name}.component.html`;
        const scssFile = `${name}.component.scss`;
        const properties = metadataProperties(metadata);
        const template = properties.get('template');
        const templateUrl = properties.get('templateUrl');
        const styles = properties.get('styles');
        const styleUrl = properties.get('styleUrl');
        const styleUrls = properties.get('styleUrls');
        let htmlReferenced = false;
        let styleReferenced = false;

        if (template && (templateUrl || staticString(template.value) !== '')) {
          context.report({ node: template, messageId: 'inlineTemplate', data: { expected: `./${htmlFile}` } });
        }

        if (templateUrl) {
          htmlReferenced = checkUrl(templateUrl, templateUrl.value, htmlFile, 'templateUrl');

          if (htmlReferenced) {
            checkOwnFile(templateUrl, htmlFile);
          }
        } else if (!template) {
          context.report({ node, messageId: 'missingTemplate', data: { expected: `./${htmlFile}` } });
        }

        if (styles) {
          context.report({ node: styles, messageId: 'inlineStyles', data: { expected: `./${scssFile}` } });
        }

        if (styleUrls) {
          const value = styleUrls.value;
          const single =
            value.type === AST_NODE_TYPES.ArrayExpression && value.elements.length === 1 ? value.elements[0] : null;
          const singleUrl = single ? staticString(single) : null;
          const canFix = !styleUrl && singleUrl !== null && pointsAtOwnFile(singleUrl, scssFile);

          context.report({
            node: styleUrls,
            messageId: 'styleUrls',
            data: { expected: `./${scssFile}` },
            fix: canFix ? (fixer) => fixer.replaceText(styleUrls, `styleUrl: './${scssFile}'`) : null,
          });

          if (canFix) {
            styleReferenced = true;
            checkOwnFile(styleUrls, scssFile);
          }
        }

        if (styleUrl) {
          styleReferenced = checkUrl(styleUrl, styleUrl.value, scssFile, 'styleUrl') || styleReferenced;

          if (styleReferenced) {
            checkOwnFile(styleUrl, scssFile);
          }
        }

        if (!htmlReferenced && existsSync(join(folder, htmlFile))) {
          context.report({ node, messageId: 'unreferencedFile', data: { file: htmlFile } });
        }

        for (const extension of STYLE_EXTENSIONS) {
          const file = `${name}.component.${extension}`;

          if ((file !== scssFile || !styleReferenced) && existsSync(join(folder, file))) {
            context.report({ node, messageId: 'unreferencedFile', data: { file } });
          }
        }
      },
    };
  },
});
