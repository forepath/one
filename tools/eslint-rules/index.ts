import { RULE_NAME as angularComponentFilesName, rule as angularComponentFiles } from './rules/angular-component-files';
import {
  RULE_NAME as angularComponentFolderName,
  rule as angularComponentFolder,
} from './rules/angular-component-folder';
import { RULE_NAME as structureContentName, rule as structureContent } from './rules/structure-content';
import { RULE_NAME as structureDependenciesName, rule as structureDependencies } from './rules/structure-dependencies';
import { RULE_NAME as structureMethodNamesName, rule as structureMethodNames } from './rules/structure-method-names';
import { RULE_NAME as structurePlaceName, rule as structurePlace } from './rules/structure-place';
/**
 * Import your custom workspace rules at the top of this file.
 *
 * For example:
 *
 * import { RULE_NAME as myCustomRuleName, rule as myCustomRule } from './rules/my-custom-rule';
 *
 * In order to quickly get started with writing rules you can use the
 * following generator command and provide your desired rule name:
 *
 * ```sh
 * npx nx g @nx/eslint:workspace-rule {{ NEW_RULE_NAME }}
 * ```
 */

module.exports = {
  /**
   * Apply the imported custom rules here.
   *
   * For example (using the example import above):
   *
   * rules: {
   *  [myCustomRuleName]: myCustomRule
   * }
   */
  rules: {
    [angularComponentFilesName]: angularComponentFiles,
    [angularComponentFolderName]: angularComponentFolder,
    [structureContentName]: structureContent,
    [structureDependenciesName]: structureDependencies,
    [structureMethodNamesName]: structureMethodNames,
    [structurePlaceName]: structurePlace,
  },
};
