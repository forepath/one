import type { QuickSearchedRecord } from '@forepath/decabill/frontend/util-contributor-host';
import type { QuickSearchLink } from '@forepath/shared/frontend/util-contributor-ui';

export type OpenRecord = (record: QuickSearchedRecord) => QuickSearchLink;

/** What finds the record in its list. */
export const textOf = ({ number, title }: Pick<QuickSearchedRecord, 'number' | 'title'>): string => number ?? title;

export const page = (...commands: string[]): QuickSearchLink => ({ commands });

/** For records without a page of their own: their list, filtered to them. */
export const list =
  (path: string, key: string): ((record: Pick<QuickSearchedRecord, 'number' | 'title'>) => QuickSearchLink) =>
  (record) => ({ commands: [path], queryParams: { [key]: textOf(record) } });

/** Stays in the area of the record, so that the console mode follows. */
export const openInArea =
  ({
    customer = list('/orders/subscriptions', 'sub-q'),
    admin,
  }: {
    customer?: OpenRecord;
    admin: OpenRecord;
  }): OpenRecord =>
  (record) =>
    (record.area === 'admin' ? admin : customer)(record);
