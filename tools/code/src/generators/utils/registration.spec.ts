import { addToRegistration } from './registration';

const START = `import { defineDecabillArea } from '@forepath/host';

export default defineDecabillArea({
  key: 'offers',
});
`;
const entry = { property: 'providers', name: 'BService', from: './services/b.service' };

describe('addToRegistration', () => {
  it('creates the list and keeps the imports in order', () => {
    const first = addToRegistration(START, entry) ?? '';
    const second = addToRegistration(first, { ...entry, name: 'AService', from: './services/a.service' }) ?? '';
    const third = addToRegistration(second, { ...entry, name: 'CService', from: './services/c.service' }) ?? '';

    expect(third).toBe(`import { defineDecabillArea } from '@forepath/host';

import { AService } from './services/a.service';
import { BService } from './services/b.service';
import { CService } from './services/c.service';

export default defineDecabillArea({
  key: 'offers',
  providers: [BService, AService, CService],
});
`);
  });

  it('does not enter a class twice', () => {
    const once = addToRegistration(START, entry) ?? '';

    expect(addToRegistration(once, entry)).toBe(once);
  });

  it('enters a single value and fills an empty list', () => {
    expect(addToRegistration(START, { ...entry, property: 'events', single: true })).toContain('events: BService');
    expect(addToRegistration(START.replace("'offers',", "'offers',\n  providers: [],"), entry)).toContain(
      'providers: [BService]',
    );
  });

  it('leaves lists in other files and existing values to the person', () => {
    const withConstant = START.replace("'offers',", "'offers',\n  providers: OFFER_PROVIDERS,");

    expect(addToRegistration(withConstant, entry)).toBeUndefined();
    expect(addToRegistration(withConstant, { ...entry, single: true })).toBeUndefined();
    expect(addToRegistration('export const a = 1;', entry)).toBeUndefined();
  });
});
