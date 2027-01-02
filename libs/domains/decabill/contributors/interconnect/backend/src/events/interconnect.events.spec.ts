import { checkEventData } from '@forepath/shared/backend/util-contributors';

import { INTERCONNECT_EVENTS } from './interconnect.events';

const ID = '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a01';
const byType = new Map(INTERCONNECT_EVENTS.map((entry) => [entry.type as string, entry]));

describe('events of Interconnect', () => {
  it('keep the names that webhooks are subscribed to', () => {
    expect([...byType.keys()]).toEqual([
      'interconnect_network.created',
      'interconnect_network.updated',
      'interconnect_network.deleted',
      'interconnect_member.joined',
      'interconnect_member.left',
      'interconnect_member.failed',
      'interconnect_link.up',
      'interconnect_link.down',
      'interconnect_peering.requested',
      'interconnect_peering.accepted',
      'interconnect_peering.revoked',
    ]);
    expect(INTERCONNECT_EVENTS.every(({ webhook, scope }) => webhook === true && scope === 'interconnect:read')).toBe(
      true,
    );
  });

  it('never send keys or tokens', () => {
    const member = { networkId: ID, memberId: ID, kind: 'server' };
    const peering = { peeringId: ID, networkId: ID };

    expect(checkEventData(byType.get('interconnect_member.joined') as never, { ...member, publicKey: 'k' })).toEqual({
      data: member,
      problems: [],
    });
    expect(checkEventData(byType.get('interconnect_peering.requested') as never, { ...peering, token: 't' })).toEqual({
      data: peering,
      problems: [],
    });
  });

  it('only tell customers about peerings, and send emails when one is accepted or ends', () => {
    const notices = INTERCONNECT_EVENTS.filter(({ notice }) => notice).map(({ type }) => type);

    expect(notices).toEqual([
      'interconnect_peering.requested',
      'interconnect_peering.accepted',
      'interconnect_peering.revoked',
    ]);
    expect(
      INTERCONNECT_EVENTS.filter(({ email }) => email).map(({ type, email }) => [
        type,
        email?.template,
        email?.routing,
        Object.keys(email?.messages.en ?? {})
          .sort()
          .join() ===
          Object.keys(email?.messages.de ?? {})
            .sort()
            .join(),
      ]),
    ).toEqual([
      ['interconnect_peering.accepted', 'interconnect-peering-accepted', 'service', true],
      ['interconnect_peering.revoked', 'interconnect-peering-revoked', 'service', true],
    ]);
  });
});
