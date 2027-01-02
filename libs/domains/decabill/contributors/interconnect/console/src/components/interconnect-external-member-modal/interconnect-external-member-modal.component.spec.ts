import { TestBed } from '@angular/core/testing';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { WIREGUARD_PRIVATE_KEY_PLACEHOLDER } from '../../constants/wireguard.constants';
import { InterconnectFacade } from '../../state/interconnect/interconnect.facade';
import {
  createInterconnectFacade,
  createNotify,
  type InterconnectFacadeFake,
} from '../../testing/interconnect-facade.testing';
import { EXTERNAL_CONFIG, LAPTOP, NETWORK_ID, PUBLIC_KEY_LAPTOP } from '../../testing/interconnect.testing';
import { downloadWireguardConfig } from '../../utils/wireguard-config.utils';
import { WireguardKeysUnsupportedError } from '../../utils/wireguard-keys-unsupported-error.utils';
import * as keys from '../../utils/wireguard-keys.utils';

import { InterconnectExternalMemberModalComponent } from './interconnect-external-member-modal.component';

const PRIVATE_KEY = 'cGF/7yMU0zy+uEJ8lfFwnN1msNyBJ2DfKCWTgv8xS0w=';
const PSK = 'T6Vv8Zr0QgIA4hO1A7h+VJ1j0wqvC0rXq8zD8wSRSrE=';

jest.mock('../../utils/wireguard-keys.utils', () => ({
  ...jest.requireActual('../../utils/wireguard-keys.utils'),
  isX25519Supported: jest.fn(() => Promise.resolve(true)),
  generateKeyPair: jest.fn(),
  generatePresharedKey: jest.fn(() => 'T6Vv8Zr0QgIA4hO1A7h+VJ1j0wqvC0rXq8zD8wSRSrE='),
}));
jest.mock('../../utils/wireguard-config.utils', () => ({
  ...jest.requireActual('../../utils/wireguard-config.utils'),
  wireguardConfigQr: jest.fn(() => Promise.resolve('data:image/png;base64,AAAA')),
  downloadWireguardConfig: jest.fn(),
}));

describe('InterconnectExternalMemberModalComponent', () => {
  let facade: InterconnectFacadeFake;
  const notify = createNotify();

  beforeEach(() => {
    jest.clearAllMocks();
    facade = createInterconnectFacade();
    (keys.generateKeyPair as jest.Mock).mockResolvedValue({ privateKey: PRIVATE_KEY, publicKey: PUBLIC_KEY_LAPTOP });
    TestBed.configureTestingModule({
      imports: [InterconnectExternalMemberModalComponent],
      providers: [
        { provide: InterconnectFacade, useValue: facade },
        { provide: NOTIFY, useValue: notify },
      ],
    });
  });

  async function render() {
    const fixture = TestBed.createComponent(InterconnectExternalMemberModalComponent);

    fixture.componentRef.setInput('networkId', NETWORK_ID);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    await fixture.whenStable();

    return fixture;
  }

  it('sends only the public key (and the PSK once), then shows the full configuration once', async () => {
    const fixture = await render();
    const modal = fixture.componentInstance;

    modal.name = 'laptop';
    modal.usePsk = true;
    await modal.submit();

    expect(facade.mutate).toHaveBeenCalledWith({
      type: 'addExternalMember',
      networkId: NETWORK_ID,
      input: { name: 'laptop', publicKey: PUBLIC_KEY_LAPTOP, role: 'member', pskEnabled: true, presharedKey: PSK },
    });
    expect(JSON.stringify(facade.mutate.mock.calls)).not.toContain(PRIVATE_KEY);

    facade.lastResult$.next({
      mutation: facade.mutate.mock.calls[0][0],
      result: { member: LAPTOP, config: EXTERNAL_CONFIG },
    });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(modal.step()).toBe('result');
    expect(modal.withPrivateKey()).toBe(true);
    expect(modal.configText()).toContain(`PrivateKey = ${PRIVATE_KEY}`);
    expect(modal.configText()).toContain(`PresharedKey = ${PSK}`);
    expect(modal.qrDataUrl()).toBe('data:image/png;base64,AAAA');

    modal.download();

    expect(downloadWireguardConfig).toHaveBeenCalledWith(modal.configText(), 'laptop.conf');

    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();

    expect(modal.configText()).toBe('');
    expect(modal.qrDataUrl()).toBeNull();
  });

  it('falls back to pasting a public key when the browser lacks X25519', async () => {
    (keys.generateKeyPair as jest.Mock).mockRejectedValue(new WireguardKeysUnsupportedError());

    const fixture = await render();
    const modal = fixture.componentInstance;

    modal.name = 'phone';
    await modal.submit();

    expect(facade.mutate).not.toHaveBeenCalled();
    expect(modal.keyMode).toBe('paste');
    expect(modal.supported()).toBe(false);
    expect(modal.formError()).toContain('cannot generate WireGuard keys');

    modal.pastedKey = 'invalid';

    expect(modal.valid()).toBe(false);

    modal.pastedKey = PUBLIC_KEY_LAPTOP;
    await modal.submit();

    expect(facade.mutate).toHaveBeenCalledWith({
      type: 'addExternalMember',
      networkId: NETWORK_ID,
      input: { name: 'phone', publicKey: PUBLIC_KEY_LAPTOP, role: 'member', pskEnabled: false },
    });

    facade.lastResult$.next({
      mutation: facade.mutate.mock.calls[0][0],
      result: {
        member: LAPTOP,
        config: { ...EXTERNAL_CONFIG, peers: [{ ...EXTERNAL_CONFIG.peers[0], pskEnabled: false }] },
      },
    });
    await fixture.whenStable();

    expect(modal.withPrivateKey()).toBe(false);
    expect(modal.configText()).toContain(`PrivateKey = ${WIREGUARD_PRIVATE_KEY_PLACEHOLDER}`);
  });

  it('forgets the generated keys when the request fails', async () => {
    const fixture = await render();
    const modal = fixture.componentInstance;

    modal.name = 'laptop';
    await modal.submit();
    facade.actionError$.next('Refused');
    facade.lastResult$.next({
      mutation: facade.mutate.mock.calls[0][0],
      result: { member: LAPTOP, config: EXTERNAL_CONFIG },
    });

    // A late result of another request does not reveal the old key.
    expect(modal.step()).toBe('form');
    expect(modal.working()).toBe(false);
  });
});
