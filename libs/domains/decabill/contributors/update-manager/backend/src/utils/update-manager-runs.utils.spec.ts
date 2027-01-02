import { makeRun } from '../testing/update-manager-services.testing';

import {
  auditActionOf,
  firstLine,
  isProtected,
  resourceTypeOf,
  setupPurpose,
  tailBytes,
  toRunDto,
} from './update-manager-runs.utils';

describe('update-manager-runs.utils', () => {
  it('names who has started a task', () => {
    expect(toRunDto(makeRun({ asAdmin: true })).initiator).toBe('admin');
    expect(toRunDto(makeRun({ actorUserId: null })).initiator).toBe('system');
  });

  it('protects packages by prefix as well', () => {
    expect(isProtected('linux-image-6.8', { names: [], prefixes: ['linux-image-'] })).toBe(true);
  });

  it('names the actions of the audit log', () => {
    expect([resourceTypeOf('install-tooling'), auditActionOf('install-tooling')]).toEqual(['tooling', 'install']);
    expect([resourceTypeOf('automatic-updates'), auditActionOf('automatic-updates')]).toEqual([
      'automatic_updates',
      'set',
    ]);
    expect([resourceTypeOf('upgrade'), auditActionOf('upgrade')]).toEqual(['packages', 'upgrade']);
  });

  it('runs the setup under a purpose of its own', () => {
    expect(setupPurpose('install-tooling')).toBe('update-manager-setup');
    expect(setupPurpose('upgrade')).toBe('update-manager');
  });

  it('shortens output', () => {
    expect(firstLine('boom\nmore')).toBe('boom');
    expect(tailBytes('abcdef', 3)).toBe('def');
  });
});
