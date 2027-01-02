import { createTestJobDetails } from '../testing/queues.testing';

import { toJobFacts } from './job-facts.utils';

describe('toJobFacts', () => {
  const valueOf = (job: Parameters<typeof toJobFacts>[0], key: string) =>
    toJobFacts(job, 'en').find((fact) => fact.key === key)?.value;

  it('shows the visible fields next to state, attempts and duration', () => {
    const job = createTestJobDetails();

    expect(valueOf(job, 'state')).toBe('Failed');
    expect(valueOf(job, 'attempts')).toBe('3 / 3');
    expect(valueOf(job, 'duration')).toBe('2 sec');
    expect(valueOf(job, 'field:invoiceId')).toBe('invoice-7');
  });

  it('only names a due time for a delayed job', () => {
    expect(valueOf(createTestJobDetails(), 'due')).toBeUndefined();
    expect(valueOf(createTestJobDetails({ dueAt: '2027-01-01T12:00:00.000Z' }), 'due')).toBeTruthy();
    expect(toJobFacts(null, 'en')).toEqual([]);
  });
});
