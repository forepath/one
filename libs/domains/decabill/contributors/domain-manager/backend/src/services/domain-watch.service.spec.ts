import { RegistrarError, type RegistrarDomain } from '@forepath/decabill/backend/util-contributor-host';

import { createActiveDomainProcess, NOW } from '../testing/domain-process.testing';

describe('DomainWatchService', () => {
  beforeEach(() => jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] }));
  afterEach(() => jest.useRealTimers());

  it('gives a missing domain up only after hours', async () => {
    const t = createActiveDomainProcess(100);

    t.registrar.remote = null;
    await t.service.runDue();
    expect(t.domain.status).toBe('active');

    await t.after(7 * 60 * 60_000);
    expect(t.domain.status).toBe('ended');
    expect(t.reported()).toEqual(['ended_elsewhere']);
  });

  it('ends the contract at once when the registrar reports a transfer away', async () => {
    const t = createActiveDomainProcess(100);

    (t.registrar.remote as RegistrarDomain).status = 'transferred_away';
    await t.service.runDue();

    expect(t.domain.status).toBe('ended');
    expect(t.published()).toEqual(['domain.ended']);
  });

  it('shows a rejected access as long as it lasts', async () => {
    const t = createActiveDomainProcess(100);

    t.api.getDomain.mockRejectedValueOnce(new RegistrarError('no', 'refused', 'credentials_rejected'));
    await t.service.runDue();
    expect(t.domain.errorCode).toBe('credentials_rejected');

    await t.after(16 * 60_000);
    expect(t.domain.errorCode).toBeNull();
  });
});
