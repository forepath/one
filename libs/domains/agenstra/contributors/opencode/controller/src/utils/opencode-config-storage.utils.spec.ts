import type { StoredOpencodeLayer } from '../types/opencode-config.types';

import {
  applyConfigUpsert,
  composeStoredLayer,
  parseStoredSecrets,
  patchStoredSecrets,
  toConfigResponse,
  toHeredityParent,
} from './opencode-config-storage.utils';

describe('stored configuration', () => {
  it.each([null, undefined, '', 'not json', '[]', '"text"'])('reads no secrets from %p', (raw) => {
    expect(parseStoredSecrets(raw)).toEqual({});
  });

  it('keeps texts only', () => {
    expect(parseStoredSecrets('{"A":"1","B":2}')).toEqual({ A: '1' });
  });

  it('tells apart nothing sent and nothing left', () => {
    expect(patchStoredSecrets('{"A":"1"}', undefined)).toBeUndefined();
    expect(JSON.parse(patchStoredSecrets('{"A":"1"}', { B: '2' }) ?? '')).toEqual({ A: '1', B: '2' });
    expect(patchStoredSecrets(null, {})).toBeNull();
  });

  it('puts the overrides over the configuration', () => {
    expect(composeStoredLayer({ model: 'a/b', username: 'x' }, { model: 'c/d' })).toEqual({
      model: 'c/d',
      username: 'x',
    });
    expect(composeStoredLayer(null, undefined)).toEqual({});
  });

  it('shows the names of the secrets, never their values', () => {
    const row = { config: { model: 'a/b' }, locks: ['model'], secrets: '{"OPENAI":"sk-1"}' };
    const response = toConfigResponse(row);

    expect(response).toMatchObject({ config: { model: 'a/b' }, overrides: {}, locks: ['/model'] });
    expect(response.secretKeys).toEqual(['OPENAI']);
    expect(JSON.stringify(response)).not.toContain('sk-1');
    expect(toHeredityParent(row)).toEqual({ overlay: { model: 'a/b' }, locks: ['/model'] });
  });

  it('changes only the parts that were sent', () => {
    const row: StoredOpencodeLayer = { config: { model: 'a/b' }, overrides: { username: 'x' }, secrets: '{"A":"1"}' };

    applyConfigUpsert(row, { overrides: null, locks: ['skills'] });

    expect(row).toEqual({ config: { model: 'a/b' }, overrides: {}, locks: ['/skills'], secrets: '{"A":"1"}' });
  });
});
