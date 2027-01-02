import { type TopologyMember } from '../types/interconnect-topology.types';

import {
  computeDesiredLinks,
  externalMembersWithoutTransit,
  diffLinks,
  linkPairKey,
} from './interconnect-topology.utils';
const server = (id: string, role: TopologyMember['role'] = 'member'): TopologyMember => ({ id, kind: 'server', role });
const external = (id: string): TopologyMember => ({ id, kind: 'external', role: 'member' });
const keys = (members: TopologyMember[]) =>
  computeDesiredLinks(members).map((link) => `${link.memberAId}-${link.memberBId}`);

describe('interconnect-topology.utils', () => {
  describe('computeDesiredLinks', () => {
    it('builds a full mesh without hubs', () => {
      expect(keys([server('c'), server('a'), server('b', 'gateway')])).toEqual(['a-b', 'a-c', 'b-c']);
      expect(keys([server('a')])).toEqual([]);
    });

    it('builds hub and spoke when there is a hub', () => {
      expect(
        keys([server('h1', 'hub'), server('h2', 'hub'), server('g', 'gateway'), server('s1'), server('s2')]),
      ).toEqual(['g-h1', 'g-h2', 'h1-h2', 'h1-s1', 'h1-s2', 'h2-s1', 'h2-s2']);
    });

    it('links external members to hubs and gateways only and skips leaving members', () => {
      expect(keys([server('a'), server('g', 'gateway'), external('x')])).toEqual(['a-g', 'g-x']);
      expect(keys([server('a'), server('b'), external('x')])).toEqual(['a-b']);
      expect(keys([server('a'), { ...server('b'), status: 'leaving' }, server('c')])).toEqual(['a-c']);
      expect(externalMembersWithoutTransit([server('a'), external('x')])).toBe(true);
      expect(externalMembersWithoutTransit([server('a', 'hub'), external('x')])).toBe(false);
      expect(externalMembersWithoutTransit([server('a')])).toBe(false);
    });

    it('diffs existing links against the desired ones', () => {
      const existing = [
        { id: 'l1', memberAId: 'a', memberBId: 'b' },
        { id: 'l2', memberAId: 'a', memberBId: 'c' },
      ];
      const diff = diffLinks(existing, [
        { memberAId: 'a', memberBId: 'b' },
        { memberAId: 'b', memberBId: 'c' },
      ]);

      expect(diff.create).toEqual([{ memberAId: 'b', memberBId: 'c' }]);
      expect(diff.remove.map((link) => link.id)).toEqual(['l2']);
      expect(diff.keep.map((link) => link.id)).toEqual(['l1']);
      expect(linkPairKey('b', 'a')).toBe('a:b');
    });
  });
});
