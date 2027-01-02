import { CONTROLLER_JOBS } from '@forepath/agenstra/backend/feature-agent-controller';

import { createRegistrations } from './registrations';

describe('createRegistrations', () => {
  it('keeps the jobs of the delivery and uses no name twice', () => {
    const names = [...CONTROLLER_JOBS, ...createRegistrations().queueJobs].map(({ name }) => name);

    expect(names).toEqual(expect.arrayContaining(['email-deliver', 'webhook-deliver', 'webhook-delivery-retention']));
    expect(new Set(names).size).toBe(names.length);
  });
});
