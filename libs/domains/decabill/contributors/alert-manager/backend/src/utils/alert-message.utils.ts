import { ALERT_MESSAGE_TEXTS } from '../constants/alert-message.constants';
import type { AlertLanguage, AlertMessage, AlertMessageText } from '../types/alert-message.types';

const MAX_NOTICE_LENGTH = 500;

export function formatAlertValue(value: number | null, unit: string | null, language: AlertLanguage): string | null {
  if (value === null || !Number.isFinite(value)) return null;

  const number = (n: number): string =>
    new Intl.NumberFormat(language, { maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 1 }).format(n);

  switch (unit) {
    case 'percent':
      return `${number(value)} %`;
    case 'bytes':

    case 'bytes_per_second': {
      const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
      let scaled = value;
      let index = 0;

      // Same steps as the Monitoring charts.
      while (Math.abs(scaled) >= 1024 && index < units.length - 1) {
        scaled /= 1024;
        index += 1;
      }

      return `${number(scaled)} ${units[index]}${unit === 'bytes_per_second' ? '/s' : ''}`;
    }

    case 'ops_per_second':
    case 'packets_per_second':
      return `${number(value)}/s`;
    case 'seconds':
      return `${number(value)} s`;
    case 'count':
    case 'load':
    case null:
      return new Intl.NumberFormat(language, { maximumFractionDigits: 2 }).format(value);
    default:
      // Unit label of a usage meter.
      return `${new Intl.NumberFormat(language, { maximumFractionDigits: 2 }).format(value)} ${unit}`;
  }
}

function formatTime(value: Date, language: AlertLanguage): string {
  return `${new Intl.DateTimeFormat(language === 'de' ? 'de-DE' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(value)} UTC`;
}

export function alertMessageText(message: AlertMessage, language: AlertLanguage): AlertMessageText {
  const t = ALERT_MESSAGE_TEXTS[language];

  if (message.kind === 'test') return { title: t.test, facts: [{ label: t.test, value: t.testBody }] };

  const value = formatAlertValue(message.value, message.unit, language);
  const reason = (message.message?.[language] ?? message.message?.en)?.slice(0, MAX_NOTICE_LENGTH);
  const threshold = formatAlertValue(message.threshold, message.unit, language);

  return {
    title: `${t[message.kind]}: ${(language === 'de' && message.ruleNameDe) || message.ruleName} (${message.serviceName})`,
    facts: [
      { label: t.service, value: message.serviceName },
      ...(reason ? [{ label: t.reason, value: reason }] : []),
      ...(value ? [{ label: t.value, value }] : []),
      ...(threshold ? [{ label: t.threshold, value: threshold }] : []),
      { label: t.since, value: formatTime(message.startedAt, language) },
      ...(message.resolvedAt ? [{ label: t.until, value: formatTime(message.resolvedAt, language) }] : []),
    ],
  };
}
