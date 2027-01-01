import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { ListQueueJobsDto } from './list-queue-jobs.dto';

describe('ListQueueJobsDto', () => {
  const read = (query: object) => plainToInstance(ListQueueJobsDto, query);

  it('reads numbers from the address and has a page size', () => {
    expect(read({})).toMatchObject({ limit: 50, offset: 0 });
    expect(read({ limit: '10', offset: '20', state: 'failed' })).toMatchObject({ limit: 10, offset: 20 });
    expect(validateSync(read({ limit: '10', state: 'failed' }))).toEqual([]);
  });

  it('refuses unknown states and too large pages', () => {
    expect(
      validateSync(read({ state: 'paused', limit: '1000', offset: '-1' })).map(({ property }) => property),
    ).toEqual(['state', 'limit', 'offset']);
  });
});
