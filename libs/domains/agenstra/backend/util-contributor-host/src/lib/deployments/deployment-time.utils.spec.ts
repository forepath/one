import { parseDeploymentDate, sleepDeployment } from './deployment-time.utils';

describe('deployment-time.utils', () => {
  it('reads dates and milliseconds, and nothing else', () => {
    expect(parseDeploymentDate('2026-01-01T00:00:00Z')).toEqual(new Date('2026-01-01T00:00:00Z'));
    expect(parseDeploymentDate(1_000)).toEqual(new Date(1_000));

    for (const value of [null, undefined, '', 'soon']) expect(parseDeploymentDate(value)).toBeNull();
  });

  it('waits', async () => {
    await expect(sleepDeployment(1)).resolves.toBeUndefined();
  });
});
