import type { Registration } from '@forepath/shared/backend/util-contributors';

import { contextImport, deploymentPipeline } from './provider.contributions';

const registration = { key: 'acme' } as Registration;

describe('deploymentPipeline', () => {
  const problemOf = (pipeline: object) => deploymentPipeline.validate?.(pipeline as never, registration);

  it('needs the key of its contributor, a name and a way to sign in', () => {
    expect(problemOf({ provider: 'other' })).toBe('its provider "other" is not "acme"');
    expect(problemOf({ provider: 'acme' })).toBe('the pipeline has no name');
    expect(problemOf({ provider: 'acme', displayName: 'Acme', authTypes: [] })).toBe('it names no way to sign in');
    expect(problemOf({ provider: 'acme', displayName: 'Acme', authTypes: ['token'] })).toBeNull();
  });
});

describe('contextImport', () => {
  const problemOf = (provider: object) => contextImport.validate?.(provider as never, registration);

  it('needs the key of its contributor and an import', () => {
    expect(problemOf({})).toBe('its type "undefined" is not "acme"');
    expect(problemOf({ getType: () => 'acme' })).toBe('it cannot run an import');
    expect(problemOf({ getType: () => 'acme', runImport: () => undefined })).toBeNull();
  });
});
