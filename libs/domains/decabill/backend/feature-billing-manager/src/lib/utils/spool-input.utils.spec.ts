import { IsIn } from 'class-validator';

import { readSpoolInput } from './spool-input.utils';

describe('readSpoolInput', () => {
  class Input {
    @IsIn(['a'])
    kind!: string;
  }

  it('gives back what the request has accepted', async () => {
    await expect(readSpoolInput(Input, { kind: 'a' })).resolves.toBeInstanceOf(Input);
  });

  it('ends the job when the input is wrong, missing or has more in it', async () => {
    await expect(readSpoolInput(Input, { kind: 'b' })).rejects.toMatchObject({
      name: 'SpoolPermanentError',
      message: 'Invalid printout job input',
    });
    await expect(readSpoolInput(Input, undefined, 'No')).rejects.toThrow('No');
    await expect(readSpoolInput(Input, { kind: 'a', more: 1 })).rejects.toThrow('Invalid printout job input');
  });
});
