import { emailTextPrefix, event, eventKey } from './contributor-event';

class ThreatPayload {}

describe('events of contributors', () => {
  it('have a name and everything that follows from them', () => {
    expect(
      event('antivirus_threat.detected', { payload: ThreatPayload, scope: 'antivirus:read', webhook: true }),
    ).toEqual({ type: 'antivirus_threat.detected', payload: ThreatPayload, scope: 'antivirus:read', webhook: true });
  });

  it('name their problem with the fields of the event', () => {
    const keyOf = eventKey('update.failed', 'itemId', 'action');

    expect(keyOf({ itemId: ' i1 ', action: 'upgrade' })).toBe('update.failed:i1:upgrade');
    expect(keyOf({ itemId: 'i1' })).toBeNull();
    expect(keyOf({ itemId: 'i1', action: 5 })).toBeNull();
  });

  it('find the texts of their email by the template', () => {
    expect(emailTextPrefix('antivirus-threat-detected')).toBe('email.antivirusThreatDetected');
  });
});
