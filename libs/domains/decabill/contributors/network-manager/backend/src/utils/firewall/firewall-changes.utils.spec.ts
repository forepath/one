import type { NetworkManagerRuleEntity } from '../../entities/network-manager-rule.entity';

import { allowPortSpec, nftFile, ownedRuleCommands, ruleChange, stagedRuleChange } from './firewall-changes.utils';

const row = (id: string, port: number, isProtected = false): NetworkManagerRuleEntity =>
  ({ id, spec: allowPortSpec(port, 'tcp', ''), isProtected }) as NetworkManagerRuleEntity;
const https = row('0b6f6c3e-8f3e-4a52-9f3a-0d6c1b2a3c4d', 443);
const http = row('1c7a7d4f-9a4f-4b63-8a4b-1e7d2c3b4d5e', 80);

describe('changes of rules', () => {
  it('undo an added rule with its removal, and the other way round', () => {
    const added = ruleChange('ufw', https, [http], [22], 'add');
    const removed = ruleChange('ufw', https, [http], [22], 'remove');

    expect(added.apply).toContain('port 443');
    expect(added.rollback).toBe(removed.apply);
    expect(removed.rollback).toBe(added.apply);
  });

  it('leave a rule on the server while another row needs it', () => {
    expect(ruleChange('ufw', https, [{ ...https, id: 'other' } as never], [22], 'remove')).toEqual({
      files: [],
      apply: '',
      rollback: '',
    });
  });

  it('write all rules of the nftables table again, without the protected ones', () => {
    const [file] = ruleChange('nftables', https, [http], [22], 'add').files;

    expect(file.content).toBe(nftFile([http, https], [22]));
    expect(nftFile([row('2d8b8e5a-0b5a-4c74-9b5c-2f8e3d4c5e6f', 25, true)], [22])).toBe(nftFile([], [22]));
  });

  it('of a firewall that is off need no rollback', () => {
    expect(stagedRuleChange('nftables', https, [], [22], 'add')).toMatchObject({ apply: '', direct: true });
    expect(stagedRuleChange('firewalld', https, [], [22], 'add').apply).toContain('firewall-offline-cmd');
  });

  it('add a rule that two rows share once, and undo in the opposite order', () => {
    const twin = { ...https, id: 'twin' } as NetworkManagerRuleEntity;
    const { apply, rollback } = ownedRuleCommands({
      backend: 'ufw',
      inEffect: true,
      kept: [],
      added: [https, twin, http],
      removed: [],
      protectedList: [22],
    });

    expect(apply).toHaveLength(2);
    expect(rollback[0]).toContain('port 80');
  });
});
