import type { AlertMessage } from '../types/alert-message.types';

import { alertRequestBody } from './alert-request-body.utils';

const NOW = new Date('2026-12-31T12:00:00Z');

describe('request bodies of channels', () => {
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

  it('never lets a name mention people or format the message', () => {
    const slack = JSON.stringify(alertRequestBody('slack', message, 'en'));
    const discord = alertRequestBody('discord', message, 'en');

    expect(slack).not.toContain('<!channel>');
    expect(slack).toContain('&lt;!channel&gt;');
    expect(discord['allowed_mentions']).toEqual({ parse: [] });
    expect(JSON.stringify(discord)).toContain('\\\\*web\\\\*');
    expect(JSON.stringify(alertRequestBody('teams', message, 'en'))).toContain('\\\\*web\\\\*');
  });

  it('sends structured data to webhooks', () => {
    expect(alertRequestBody('webhook', message, 'de')).toMatchObject({
      type: 'alert.triggered',
      alert: { id: 'incident', name: 'High CPU', value: 95.25, threshold: 90 },
      service: { subscriptionId: 'sub', itemId: 'item' },
    });
    expect(alertRequestBody('webhook', { ...message, kind: 'test' }, 'de')).toMatchObject({
      type: 'alert.test',
      alert: null,
      service: null,
    });
  });
});
