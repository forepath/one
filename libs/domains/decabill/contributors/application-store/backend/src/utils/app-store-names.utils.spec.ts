import { freeName } from './app-store-names.utils';

const candidates = jest.fn();

jest.mock('@forepath/shared/backend/util-hostnames', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-hostnames'),
  generateNameCandidate: () => candidates(),
}));

describe('freeName', () => {
  it('skips names that are taken or reserved', () => {
    candidates.mockReturnValueOnce('ingress').mockReturnValueOnce('calm-river').mockReturnValueOnce('wild-oak');

    expect(freeName([{ name: 'calm-river' }])).toBe('wild-oak');
  });

  it('counts up when every candidate is taken', () => {
    candidates.mockReturnValue('calm-river');

    expect(freeName([{ name: 'calm-river' }, { name: 'calm-river-2' }])).toBe('calm-river-3');
  });
});
