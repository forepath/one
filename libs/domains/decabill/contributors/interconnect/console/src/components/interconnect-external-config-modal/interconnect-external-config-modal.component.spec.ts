import { byTestId, renderInterconnect } from '../../testing/interconnect-tabs.testing';
import { EXTERNAL_CONFIG, LAPTOP, NETWORK_ID } from '../../testing/interconnect.testing';
import { downloadWireguardConfig } from '../../utils/wireguard-config.utils';

import { InterconnectExternalConfigModalComponent } from './interconnect-external-config-modal.component';

jest.mock('../../utils/wireguard-config.utils', () => ({
  ...jest.requireActual('../../utils/wireguard-config.utils'),
  wireguardConfigQr: jest.fn(() => Promise.resolve('data:image/png;base64,AAAA')),
  downloadWireguardConfig: jest.fn(),
}));

const PRIVATE_KEY = 'cGF/7yMU0zy+uEJ8lfFwnN1msNyBJ2DfKCWTgv8xS0w=';

describe('InterconnectExternalConfigModalComponent', () => {
  const setup = () =>
    renderInterconnect(
      InterconnectExternalConfigModalComponent,
      { open: true, member: LAPTOP, adminMode: true },
      { deviceConfig: EXTERNAL_CONFIG },
    );

  it('asks for the configuration and completes it in the browser', async () => {
    const { fixture, component, lookups } = setup();

    expect(lookups.load).toHaveBeenCalledWith({
      kind: 'deviceConfig',
      networkId: NETWORK_ID,
      memberId: LAPTOP.id,
      adminMode: true,
    });
    expect(component.needsPsk()).toBe(true);

    component.privateKey.set('garbage');
    expect(component.privateKeyInvalid()).toBe(true);

    component.privateKey.set(PRIVATE_KEY);
    expect(component.text()).toContain(`PrivateKey = ${PRIVATE_KEY}`);
    expect(JSON.stringify(lookups.load.mock.calls)).not.toContain(PRIVATE_KEY);

    await component.showQr();
    component.download();
    fixture.detectChanges();

    expect(component.qrDataUrl()).toContain('data:image/png');
    expect(downloadWireguardConfig).toHaveBeenCalledWith(component.text(), 'laptop.conf');

    component.onKeyChange();
    expect(component.qrDataUrl()).toBeNull();
  });

  it('forgets the keys and the configuration when it closes', () => {
    const { fixture, component, lookups } = setup();

    component.privateKey.set(PRIVATE_KEY);
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();

    expect(component.privateKey()).toBe('');
    expect(component.config()).toBeNull();
    expect(lookups.clear).toHaveBeenLastCalledWith('deviceConfig');
  });

  it('shows why there is no configuration', () => {
    const { fixture, lookups } = setup();

    lookups.deviceConfig$.next({ data: null, loading: false, error: 'Not now' });
    fixture.detectChanges();

    expect(byTestId('interconnect-config-error')?.textContent).toContain('Not now');
  });
});
