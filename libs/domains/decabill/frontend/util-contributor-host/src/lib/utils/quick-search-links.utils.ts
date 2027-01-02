import type { QuickSearchLink, QuickSearchTarget } from '@forepath/shared/frontend/util-contributor-ui';

type Link = (record: QuickSearchTarget) => QuickSearchLink;

const pagePath = (record: QuickSearchTarget, pageId: string): string =>
  `${record.area === 'admin' ? '/administration/extensions' : '/addons'}/${pageId}`;

/** Page of a module's navigation entry, for records that only have their list. */
export const modulePage =
  (pageId: string): Link =>
  (record) => ({ commands: [pagePath(record, pageId)] });

/** Detail page of the record below a navigation entry. */
export const moduleDetail =
  (pageId: string): Link =>
  (record) => ({ commands: [pagePath(record, pageId), record.id] });

/** Tab of the service the record belongs to; the list page while the service is unknown. */
export const moduleServiceTab =
  (tabId: string, pageId: string): Link =>
  (record) =>
    record.parentId && record.itemId
      ? {
          commands: [
            record.area === 'admin' ? '/administration/subscriptions' : '/subscriptions',
            record.parentId,
            'services',
            record.itemId,
            tabId,
          ],
        }
      : modulePage(pageId)(record);
