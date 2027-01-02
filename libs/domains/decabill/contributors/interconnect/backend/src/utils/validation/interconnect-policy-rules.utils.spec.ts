import { value, MEMBER, context, SUBNET, fails } from '../../testing/interconnect-validation.testing';

import { normalizePolicyRule, normalizePolicyRules } from './interconnect-policy-rules.utils';
describe('interconnect-policy-rules.utils', () => {
  describe('policy rules', () => {
    it('normalizes rules with member, subnet and CIDR endpoints', () => {
      expect(
        value(
          normalizePolicyRule(
            {
              action: 'allow',
              protocol: 'tcp',
              port: '80-90',
              sourceKind: 'member',
              sourceRef: MEMBER,
              destinationKind: 'cidr',
              destinationRef: '10.30.0.0/24',
              comment: 'web',
            },
            context,
          ),
        ),
      ).toEqual({
        action: 'allow',
        protocol: 'tcp',
        portFrom: 80,
        portTo: 90,
        sourceKind: 'member',
        sourceRef: MEMBER,
        destinationKind: 'cidr',
        destinationRef: '10.30.0.0/24',
        comment: 'web',
      });
      expect(
        value(normalizePolicyRule({ action: 'deny', destinationKind: 'subnet', destinationRef: SUBNET }, context)),
      ).toMatchObject({ protocol: 'any', sourceKind: 'any', sourceRef: null, destinationRef: SUBNET });
      expect(
        value(normalizePolicyRule({ action: 'deny', sourceKind: 'cidr', sourceRef: '0.0.0.0/0' }, context)),
      ).toMatchObject({ sourceKind: 'any', sourceRef: null });
    });

    it('rejects foreign refs, bad actions and ports without tcp/udp', () => {
      expect(fails(normalizePolicyRule({ action: 'reject' }, context))).toBe(true);
      expect(fails(normalizePolicyRule({ action: 'allow', protocol: 'gre' }, context))).toBe(true);
      expect(fails(normalizePolicyRule({ action: 'allow', protocol: 'icmp', port: 80 }, context))).toBe(true);
      expect(
        fails(
          normalizePolicyRule(
            { action: 'allow', sourceKind: 'member', sourceRef: '33333333-3333-4333-8333-333333333333' },
            context,
          ),
        ),
      ).toBe(true);
      expect(fails(normalizePolicyRule({ action: 'allow', sourceKind: 'host', sourceRef: 'x' }, context))).toBe(true);
      expect(
        fails(normalizePolicyRule({ action: 'allow', destinationKind: 'cidr', destinationRef: 'nope' }, context)),
      ).toBe(true);
    });

    it('normalizes a whole ordered list', () => {
      expect(value(normalizePolicyRules([{ action: 'allow' }, { action: 'deny' }], context))).toHaveLength(2);
      expect(normalizePolicyRules([{ action: 'allow' }, { action: 'x' }], context)).toEqual({
        error: 'Rule 2: action must be one of allow, deny',
      });
      expect(fails(normalizePolicyRules('nope', context))).toBe(true);
      expect(fails(normalizePolicyRules([null], context))).toBe(true);
      expect(fails(normalizePolicyRules(new Array(201).fill({ action: 'allow' }), context))).toBe(true);
    });
  });
});
