import { checkEventData, emailTextPrefix } from '@forepath/shared/backend/util-contributors';

import { ALERT_EVENTS, alertOpenKey } from './alert-manager.events';

const [triggered, resolved, ...emails] = ALERT_EVENTS;
const data = {
  alertId: '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a01',
  ruleId: '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a02',
  ruleName: 'High CPU',
  ruleNameDe: null,
  severity: 'warning',
  subscriptionId: '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a03',
  itemId: '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a04',
  serviceName: 'Shop',
  value: 95.5,
  threshold: 90,
  unit: 'percent',
  startedAt: '2026-12-31T12:00:00.000Z',
  noticeCode: null,
};
const severityOf = (event: typeof triggered, changes: object): unknown => {
  const severity = event?.notice?.severity;

  return typeof severity === 'function' ? severity({ ...data, ...changes }) : severity;
};

describe('events of alerts', () => {
  it('keep the names that webhooks are subscribed to', () => {
    expect(ALERT_EVENTS.map(({ type, webhook }) => [type, webhook])).toEqual([
      ['alert.triggered', true],
      ['alert.resolved', true],
      ['alert.channel_message', false],
      ['alert.channel_code_requested', false],
    ]);
  });

  it('carry every field of an alert and nothing else', () => {
    const end = { ...data, reason: 'recovered', resolvedAt: data.startedAt };

    expect(triggered && checkEventData(triggered, { ...data, channel: 'a@b.c' })).toEqual({ data, problems: [] });
    expect(resolved && checkEventData(resolved, end)).toEqual({ data: end, problems: [] });
  });

  it('stay open in the consoles until the alert ends', () => {
    expect(triggered?.notice?.resolveKey).toBe(alertOpenKey);
    expect(resolved?.notice?.resolves).toBe(alertOpenKey);
    expect(alertOpenKey({ alertId: 'a1' })).toBe('alert:a1');
  });

  it('are quiet when a notice of an add-on already shows, and when nothing recovered', () => {
    expect(severityOf(triggered, {})).toBe('warning');
    expect(severityOf(triggered, { noticeCode: 'example.down' })).toBeNull();
    expect(severityOf(resolved, { reason: 'recovered' })).toBe('success');
    expect(severityOf(resolved, { reason: 'rule_disabled' })).toBeNull();
    expect(severityOf(resolved, { reason: 'recovered', noticeCode: 'example.down' })).toBeNull();
  });

  it('have all texts of the emails in both languages', () => {
    expect(emails).toHaveLength(2);

    for (const { email } of emails) {
      const prefix = emailTextPrefix(email?.template ?? '');
      const used = [...`${email?.html}${email?.text}`.matchAll(/t "(email\.\w+\.\w+)"/g)].map(([, key]) => key);

      expect(used.length).toBeGreaterThan(0);

      for (const language of ['en', 'de']) {
        expect(Object.keys(email?.messages[language] ?? {}).sort()).toEqual(
          [...new Set([...used, `${prefix}.subject`])].sort(),
        );
      }
    }
  });
});
