import type { StorybookConfig } from '@storybook/angular';

const config: StorybookConfig = {
  stories: [
    '../**/*.@(mdx|stories.@(js|jsx|ts|tsx))',
    '../../ui-charts/src/**/*.stories.ts',
    '../../ui-code-editor/src/**/*.stories.ts',
    // Dot-directories (`.storybook`) are skipped by `../**`; load foundation MDX explicitly.
    './docs/**/*.mdx',
  ],
  addons: ['@storybook/addon-docs'],
  staticDirs: ['./public'],
  framework: {
    name: '@storybook/angular',
    options: {},
  },
};

export default config;
