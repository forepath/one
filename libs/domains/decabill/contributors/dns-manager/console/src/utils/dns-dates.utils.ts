import { type FpcDateInput, fpcFormatDate, fpcFormatDateTime } from '@forepath/shared/frontend/ui-components';

const locale = (): string => $localize.locale || 'en-US';

export const formatDnsDate = (value: FpcDateInput): string => fpcFormatDate(value, locale(), '-');

export const formatDnsDateTime = (value: FpcDateInput): string => fpcFormatDateTime(value, locale(), '-');
