import { job } from './contributor-job';
import { defineContributor } from './contributor-application';
import { isRegistration } from './registration.types';

class Handler {
  run = async (): Promise<void> => undefined;
}

describe('job', () => {
  it('reads the time between two runs each time', () => {
    let interval = 1000;
    const collect = job('collect', { every: () => interval, run: Handler });

    interval = 2000;
    expect(collect.intervalMs?.()).toBe(2000);
    expect(job('fixed', { every: 5000, run: Handler }).intervalMs?.()).toBe(5000);
  });

  it('takes a cron expression instead', () => {
    expect(job('nightly', { cron: '0 3 * * *', run: Handler })).toMatchObject({ key: 'nightly', cron: '0 3 * * *' });
  });

  it('refuses names that could not be stored', () => {
    expect(() => job('Collect Status', { every: 1, run: Handler })).toThrow('not a valid key');
  });
});

describe('isRegistration', () => {
  it('knows root files of packages with their own copy of the library', () => {
    const registration = defineContributor({ key: 'acme', displayName: 'Acme', apiVersion: 1 });

    expect(isRegistration(registration)).toBe(true);
    expect(isRegistration({ ...registration })).toBe(true);
    expect([null, {}, { key: 'acme' }, { ...registration, registration: 2 }].some(isRegistration)).toBe(false);
  });
});
