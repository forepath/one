import type { ContributorNotices } from '@forepath/shared/frontend/util-contributor-ui';

/** Words of the message that staff get when the search index could not be rebuilt. */
export function searchNotices(): ContributorNotices {
  return {
    events: {
      'search.reindex.failed': {
        title: $localize`:@@search-notice-reindexFailedTitle:Search index rebuild failed`,
        message: $localize`:@@search-notice-reindexFailedMessage:The search index could not be rebuilt. Search results may be incomplete.`,
      },
    },
  };
}
