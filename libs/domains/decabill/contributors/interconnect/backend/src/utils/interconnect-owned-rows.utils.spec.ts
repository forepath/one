import { LINK_ID } from '../testing/interconnect-reconcile.testing';
import { ITEM_ID, network, member, ITEM_2, KEY_B, link } from '../testing/interconnect-rows.testing';

import { planOwnedRows, hostBundleHash } from './interconnect-owned-rows.utils';
import { computeHostDesiredState } from './state/interconnect-desired-state.utils';
describe('interconnect-owned-rows.utils', () => {
  const state = computeHostDesiredState({
    itemId: ITEM_ID,
    networks: [network({ ipv6Cidr: null })],
    members: [member('m1'), member('m2', { itemId: ITEM_2, ipv4Address: '10.200.0.2', publicKey: KEY_B, role: 'hub' })],
    links: [link(LINK_ID, 'm1', 'm2')],
    subnets: [],
    policyRules: [],
  });

  it('adds every opening when nothing is owned yet and keeps unchanged references', () => {
    const plan = planOwnedRows(state, { rules: [], entries: [] });

    expect(plan.empty).toBe(false);
    expect(plan.removeRuleRefs).toEqual([]);
    expect(plan.addRules.length).toBe(state.openings.length);

    const changed = planOwnedRows(state, {
      rules: [
        {
          ref: 'stale-link',
          spec: { action: 'allow', protocol: 'udp', portFrom: 1, portTo: 1, source: null, family: 'both', comment: '' },
        },
      ],
      entries: [{ ref: 'host', kind: 'forwarding', spec: { family: 'ipv4' } }],
    });

    expect(changed.removeRuleRefs).toEqual(['stale-link']);
    expect(changed.removeEntryRefs).toEqual(['host']);
  });

  it('hashes without secrets: same desired state, same hash', () => {
    const keys = planOwnedRows(state, { rules: [], entries: [] }).desiredKeys;

    expect(hostBundleHash(state, keys)).toBe(hostBundleHash(state, [...keys]));
    expect(hostBundleHash(state, keys)).not.toBe(hostBundleHash({ ...state, links: [] }, keys));
  });
});
