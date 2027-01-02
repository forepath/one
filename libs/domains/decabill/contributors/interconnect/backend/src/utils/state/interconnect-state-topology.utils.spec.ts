import { NET, members } from '../../testing/interconnect-desired-state.testing';

import { transitMemberIds } from './interconnect-state-topology.utils';
describe('interconnect-state-topology.utils', () => {
  it('uses hubs, else gateways, as transit', () => {
    expect([...transitMemberIds(NET, members)]).toEqual(['h']);
    expect([
      ...transitMemberIds(
        NET,
        members.map((m) => (m.id === 'h' ? { ...m, role: 'member' as const } : m)),
      ),
    ]).toEqual(['g']);
  });
});
