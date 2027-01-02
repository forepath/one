import type { AlertMessage } from '../types/alert-message.types';

import { alertMessageText, formatAlertValue } from './alert-message.utils';

const NOW = new Date('2026-12-31T12:00:00Z');

describe('messages', () => {
  const message: AlertMessage = {
    kind: 'triggered',
    incidentId: 'incident',
    ruleName: 'High CPU',
    ruleNameDe: 'Hohe CPU',
    severity: 'danger',
    serviceName: '<!channel> @everyone *web*',
    subscriptionId: 'sub',
    itemId: 'item',
    value: 95.25,
    threshold: 90,
    unit: 'percent',
    startedAt: NOW,
    resolvedAt: null,
  };

  it('formats values with their unit', () => {
    expect(formatAlertValue(95.25, 'percent', 'de')).toBe('95,3 %');
    expect(formatAlertValue(1.5 * 1024 ** 2, 'bytes_per_second', 'en')).toBe('1.5 MB/s');
    expect(formatAlertValue(3, 'GB', 'en')).toBe('3 GB');
    expect(formatAlertValue(0.25, 'load', 'en')).toBe('0.25');
    expect(formatAlertValue(null, 'percent', 'en')).toBeNull();
  });

  it('uses the language of the customer', () => {
    expect(alertMessageText(message, 'de').title).toContain('Alarm: Hohe CPU');
    expect(alertMessageText(message, 'en').title).toContain('Alert: High CPU');
    expect(alertMessageText({ ...message, kind: 'resolved', resolvedAt: NOW }, 'en').facts.at(-1)?.label).toBe('Until');
  });

  it('says what the add-on says about its notice', () => {
    const reason = (text: AlertMessage['message'], language: 'en' | 'de') =>
      alertMessageText({ ...message, message: text }, language).facts.find(({ label }) =>
        ['Reason', 'Grund'].includes(label),
      );

    expect(reason({ en: 'No manager answers.', de: 'Kein Manager antwortet.' }, 'de')).toEqual({
      label: 'Grund',
      value: 'Kein Manager antwortet.',
    });
    expect(reason({ en: 'No manager answers.' }, 'de')?.value).toBe('No manager answers.');
    expect(reason(undefined, 'en')).toBeUndefined();
  });
});
