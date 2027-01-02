import { ConflictException } from '@nestjs/common';

import { CHANGE_ID, detectOutput } from '../testing/network-detect.testing';
import { createServicesTest, customer } from '../testing/network-services-test.testing';
import { parseNetworkHostState } from '../utils/detect/host-state.utils';

describe('NetworkManagerChangesService', () => {
  const { changesRepository, firewall, host, rulesRepository, reset } = createServicesTest();

  beforeEach(reset);

  it('does not persist a rule whose change was not confirmed', async () => {
    host.applyWithConfirmation.mockResolvedValue({ outcome: 'rollback_pending', error: 'not confirmed' });

    await expect(
      firewall.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, customer),
    ).resolves.toEqual({
      changeId: CHANGE_ID,
      status: 'rollback_pending',
    });
    expect(rulesRepository.saveMany).not.toHaveBeenCalled();
    expect(changesRepository.transitionStatus).toHaveBeenCalledWith(CHANGE_ID, ['pending'], 'rollback_pending', {
      error: 'not confirmed',
    });
  });

  it('answers a failed change with a conflict', async () => {
    host.applyWithConfirmation.mockResolvedValue({
      outcome: 'failed',
      error: 'The change could not be applied on the server',
    });

    await expect(
      firewall.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, customer),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(rulesRepository.saveMany).not.toHaveBeenCalled();
    expect(host.endChange).toHaveBeenCalled();
  });

  it('needs the tooling and an installed firewall', async () => {
    host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ tooling: 'missing' })));
    await expect(
      firewall.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, customer),
    ).rejects.toBeInstanceOf(ConflictException);

    host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ os: 'debian 13', fw: '', ufwn: '', ufw: '' })));
    await expect(
      firewall.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, customer),
    ).rejects.toThrow('No firewall is installed on the server');
  });

  it('allows one change per service at a time', async () => {
    host.tryBeginChange.mockReturnValue(false);

    await expect(firewall.disableFirewall('sub-1', 'item-1', customer)).rejects.toThrow(
      'Another network change is in progress',
    );
    expect(host.endChange).not.toHaveBeenCalled();
  });

  it('answers a change refused by the host lock (another replica) with a conflict', async () => {
    host.applyWithConfirmation.mockResolvedValue({
      outcome: 'busy',
      error: 'Another network change is in progress for this service',
    });

    await expect(firewall.disableFirewall('sub-1', 'item-1', customer)).rejects.toThrow(
      'Another network change is in progress',
    );
    expect(changesRepository.transitionStatus).toHaveBeenCalledWith(CHANGE_ID, ['pending'], 'failed', {
      error: 'Another network change is in progress for this service',
    });
  });
});
