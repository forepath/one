import { message } from './errors.utils';

describe('errors.utils', () => {
  it('reads the text of whatever was thrown', () => {
    expect([message(new Error('no space')), message('broken'), message(7)]).toEqual(['no space', 'broken', '7']);
  });
});
