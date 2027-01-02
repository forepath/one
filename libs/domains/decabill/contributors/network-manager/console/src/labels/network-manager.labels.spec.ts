import {
  changeStatusTone,
  interfaceKindLabel,
  linkOriginState,
  ownedTitle,
  presetTitle,
} from './network-manager.labels';

describe('network labels', () => {
  it('name owners, presets and kinds', () => {
    expect(ownedTitle({ module: 'interconnect', label: 'Interconnect' })).toBe('Managed by Interconnect');
    expect(presetTitle('Web')).toBe('From the preset Web');
    expect([interfaceKindLabel('bond'), interfaceKindLabel('new'), interfaceKindLabel(null)]).toEqual([
      'Bond',
      'new',
      '-',
    ]);
    expect(linkOriginState('system').label).toBe('System');
    expect(linkOriginState('decabill').tone).toBe('success');
  });

  it('colour the outcome of changes', () => {
    expect(changeStatusTone('applied')).toBe('success');
    expect(changeStatusTone('pending')).toBe('warning');
    expect(changeStatusTone('rollback_pending')).toBe('warning');
    expect(changeStatusTone('rolled_back')).toBe('danger');
  });
});
