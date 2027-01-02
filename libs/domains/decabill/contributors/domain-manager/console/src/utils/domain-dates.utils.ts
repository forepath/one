import { type FpcDateInput, fpcFormatDate, fpcFormatDateTime } from '@forepath/shared/frontend/ui-components';

const locale = (): string => $localize.locale || 'en-US';

export const formatDomainDate = (value: FpcDateInput): string => fpcFormatDate(value, locale(), '-');

export const formatDomainDateTime = (value: FpcDateInput): string => fpcFormatDateTime(value, locale(), '-');
