import type { NoticeData } from '../types/notice-rules.types';

/** Text in a field of an event, empty without one. */
export const textOf = (data: NoticeData, field: string): string => {
  const value = data[field];

  return typeof value === 'string' ? value : '';
};

/** Key of a problem from a field of the event: `<prefix>:<value>`. `null` without a value. */
export const noticeKey =
  (prefix: string, field: string) =>
  (data: NoticeData): string | null => {
    const value = textOf(data, field);

    return value ? `${prefix}:${value}` : null;
  };
