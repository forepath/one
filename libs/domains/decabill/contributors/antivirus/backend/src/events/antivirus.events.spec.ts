import { checkEventData, emailTextPrefix } from '@forepath/shared/backend/util-contributors';

import { ANTIVIRUS_EVENTS, antivirusThreatKey } from './antivirus.events';

const ids = {
  subscriptionId: '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a01',
  itemId: '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a02',
  scanId: '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a03',
};
const threat = ANTIVIRUS_EVENTS.find(({ type }) => type === 'antivirus_threat.detected');

describe('events of the antivirus', () => {
  it('keep the names that webhooks are subscribed to', () => {
    expect(ANTIVIRUS_EVENTS.filter(({ webhook }) => webhook).map(({ type }) => type)).toEqual([
      'antivirus_scan.completed',
      'antivirus_scan.failed',
      'antivirus_threat.detected',
    ]);
  });

  it('never send paths of files', () => {
    const data = { ...ids, addonKey: 'antivirus', moduleKey: 'antivirus', kind: 'manual', infectedFiles: 2 };

    expect(threat && checkEventData(threat, { ...data, findings: [{ path: '/home/a' }] })).toEqual({
      data,
      problems: [],
    });
  });

  it('report threats as one open problem per service', () => {
    expect(threat?.notice?.resolveKey).toBe(antivirusThreatKey);
    expect(antivirusThreatKey({ itemId: 'i1' })).toBe('antivirus_threat:i1');
  });

  it('have all texts of the email in both languages', () => {
    const { template, html, text } = threat?.email ?? { template: '', html: '', text: '' };
    const messages: Record<string, Record<string, string>> = { ...threat?.email?.messages };
    const prefix = emailTextPrefix(template);
    const used = [...`${html}${text}`.matchAll(/t "(email\.antivirus[\w.]+)"/g)].map(([, key]) => key);

    expect(new Set(used)).toEqual(new Set(['title', 'body', 'action'].map((key) => `${prefix}.${key}`)));

    for (const language of ['en', 'de']) {
      expect(Object.keys(messages[language]).sort()).toEqual([...new Set([...used, `${prefix}.subject`])].sort());
    }
  });
});
