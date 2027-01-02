import { type ContributionType, defineContributionType } from '@forepath/shared/backend/util-contributors';

import type { AssistantConfigurationProvider } from '../configuration/assistant-configuration.interface';
import type { BrowserPage } from '../pages/browser-page.types';
import type { SearchRecordsProvider } from '../search/search-records.interface';

const NAME_PATTERN = /^[a-z][a-z0-9_]*$/;
const PATH_PATTERN = /^[a-z0-9:][A-Za-z0-9:_-]*(\/[A-Za-z0-9:_-]+)*$/;
const ENTITY_TYPE_PATTERN = /^[a-z][a-z0-9-]*$/;

/**
 * Configuration of an assistant in the agent controller: `contributes: [assistantConfiguration(AcmeConfiguration)]`. It
 * belongs to the assistant that the contributor with the same key adds to the agent manager.
 */
export const assistantConfiguration: ContributionType<AssistantConfigurationProvider> =
  defineContributionType<AssistantConfigurationProvider>({
    id: 'agenstra.assistant-configuration',
    validate: (provider, { key }) => {
      if (provider.getType?.() !== key) return `its type "${provider.getType?.()}" is not "${key}"`;

      const table = provider.syncTables?.find((name) => !NAME_PATTERN.test(name));

      if (table !== undefined) return `"${table}" is not the name of a table`;

      return typeof provider.buildPlatformPolicy === 'function' ? null : 'it builds no policy for environments';
    },
  });

/** Records of a contributor that people can search. The name starts with the key of the contributor. */
export const searchRecords: ContributionType<SearchRecordsProvider> = defineContributionType<SearchRecordsProvider>({
  id: 'agenstra.search-records',
  validate: ({ entityType, listDocuments }, { key }) => {
    if (!ENTITY_TYPE_PATTERN.test(entityType ?? '') || !entityType.startsWith(`${key}-`)) {
      return `its name "${entityType}" does not start with "${key}-"`;
    }

    return typeof listDocuments === 'function' ? null : 'it lists no documents';
  },
});

/** The route is outside `/api` and may answer with a page: `contributes: [browserPage({ path: 'acme/callback' })]`. */
export const browserPage: ContributionType<BrowserPage> = defineContributionType<BrowserPage>({
  id: 'agenstra.browser-page',
  validate: ({ path }, { key }) => {
    if (!PATH_PATTERN.test(path ?? '')) return `"${path}" is not a path`;

    return path.split('/').includes(key) ? null : `its path "${path}" does not contain "${key}"`;
  },
});
