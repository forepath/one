import { JobActivity } from './job-activity.service';

describe('JobActivity', () => {
  it('names the queue that has changed, until the application stops', () => {
    const activity = new JobActivity();
    const seen: string[] = [];

    activity.changed$.subscribe((queue) => seen.push(queue));
    activity.changed('emails');
    activity.onModuleDestroy();
    activity.changed('billing');

    expect(seen).toEqual(['emails']);
  });
});
