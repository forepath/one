import { DETAIL, HUB_ID, SUBNET_ID } from '../testing/interconnect.testing';

import {
  newPolicyRow,
  policyEndpointLabel,
  policyRowValid,
  toPolicyInput,
  toPolicyRows,
} from './interconnect-policy.utils';

describe('policy rows', () => {
  const context = { memberIds: new Set([HUB_ID]), subnetIds: new Set([SUBNET_ID]) };

  it('round-trips rules and drops refs / ports that do not apply', () => {
    const rows = toPolicyRows({
      defaultPolicy: 'deny',
      rules: [
        {
          action: 'allow',
          protocol: 'tcp',
          port: '443',
          sourceKind: 'member',
          sourceRef: HUB_ID,
          destinationKind: 'cidr',
          destinationRef: '10.0.0.0/16',
          comment: 'web',
        },
      ],
    });

    expect(toPolicyInput(rows)).toEqual([
      {
        action: 'allow',
        protocol: 'tcp',
        port: '443',
        sourceKind: 'member',
        sourceRef: HUB_ID,
        destinationKind: 'cidr',
        destinationRef: '10.0.0.0/16',
        comment: 'web',
      },
    ]);
    expect(
      toPolicyInput([{ ...newPolicyRow(), protocol: 'icmp', port: '22', sourceRef: 'stale', comment: ' ' }]),
    ).toEqual([{ action: 'allow', protocol: 'icmp', sourceKind: 'any', destinationKind: 'any' }]);
    expect(toPolicyRows(null)).toEqual([]);
  });

  it('validates rows against the network', () => {
    expect(policyRowValid(newPolicyRow(), context)).toBe(true);
    expect(policyRowValid({ ...newPolicyRow(), port: '22' }, context)).toBe(false);
    expect(policyRowValid({ ...newPolicyRow(), protocol: 'tcp', port: '22' }, context)).toBe(true);
    expect(policyRowValid({ ...newPolicyRow(), sourceKind: 'member', sourceRef: 'other' }, context)).toBe(false);
    expect(policyRowValid({ ...newPolicyRow(), destinationKind: 'subnet', destinationRef: SUBNET_ID }, context)).toBe(
      true,
    );
    expect(policyRowValid({ ...newPolicyRow(), sourceKind: 'cidr', sourceRef: 'nope' }, context)).toBe(false);
    expect(policyRowValid({ ...newPolicyRow(), comment: 'x'.repeat(65) }, context)).toBe(false);
  });

  it('labels rule sides', () => {
    expect(policyEndpointLabel('any', null, DETAIL.members, DETAIL.subnets, 'Any')).toBe('Any');
    expect(policyEndpointLabel('member', HUB_ID, DETAIL.members, DETAIL.subnets, 'Any')).toBe('gateway-1');
    expect(policyEndpointLabel('subnet', SUBNET_ID, DETAIL.members, DETAIL.subnets, 'Any')).toBe('10.0.0.0/16');
    expect(policyEndpointLabel('cidr', '10.9.0.0/16', DETAIL.members, DETAIL.subnets, 'Any')).toBe('10.9.0.0/16');
  });
});
