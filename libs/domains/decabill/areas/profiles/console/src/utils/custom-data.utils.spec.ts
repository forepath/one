import { of } from 'rxjs';

import { customDataOf, saveCustomDataChange, withAllKeys } from './custom-data.utils';

const row = (key: string, value: string) => ({ key, value, existingKey: false });

describe('customDataOf', () => {
  it('leaves out rows without a key', () => {
    expect(customDataOf([row(' crm ', '1'), row(' ', 'x')])).toEqual({ crm: '1' });
  });

  it('refuses a key that is there twice', () => {
    expect(customDataOf([row('crm', '1'), row('crm ', '2')])).toBeNull();
  });
});

describe('withAllKeys', () => {
  it('names a missing entry', () => {
    expect(withAllKeys({ crm: '1' }, ['crm', 'erp'])).toEqual({ crm: '1', erp: null });
  });
});

describe('saveCustomDataChange', () => {
  const answers = ['v2', 'v3', 'v4'];
  const answer = () => of({ customData: {}, customDataVersion: answers.shift() ?? '' });
  const api = {
    getById: jest.fn(answer),
    addCustomData: jest.fn(answer),
    updateCustomData: jest.fn(answer),
    deleteCustomData: jest.fn(answer),
  };
  const stored = { customData: { crm: '1', erp: '2', old: '3' }, customDataVersion: 'v1' };

  it('saves only differences and continues with the version of the last answer', () => {
    const results: unknown[] = [];

    saveCustomDataChange(api, 'p1', { stored, next: { crm: '1', erp: '20', hr: '4' } }).subscribe((detail) =>
      results.push(detail),
    );

    expect(api.updateCustomData.mock.calls).toEqual([['p1', 'erp', { value: '20' }, 'v1']]);
    expect(api.addCustomData.mock.calls).toEqual([['p1', { key: 'hr', value: '4' }, 'v2']]);
    expect(api.deleteCustomData.mock.calls).toEqual([['p1', 'old', 'v3']]);
    expect(results).toEqual([{ customData: {}, customDataVersion: 'v4' }]);
  });

  it('only loads without a difference', () => {
    saveCustomDataChange(api, 'p1', { stored, next: stored.customData }).subscribe();
    expect(api.getById).toHaveBeenCalledWith('p1');
  });
});
