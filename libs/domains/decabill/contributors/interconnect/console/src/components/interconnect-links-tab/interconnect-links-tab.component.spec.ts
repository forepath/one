import { byTestId, renderInterconnect } from '../../testing/interconnect-tabs.testing';
import { DETAIL, EXTERNAL_LINK_ID, NETWORK_ID } from '../../testing/interconnect.testing';
import { generatePresharedKey } from '../../utils/wireguard-keys.utils';

import { InterconnectLinksTabComponent } from './interconnect-links-tab.component';

jest.mock('../../utils/wireguard-keys.utils', () => ({
  ...jest.requireActual('../../utils/wireguard-keys.utils'),
  generatePresharedKey: jest.fn(() => 'T6Vv8Zr0QgIA4hO1A7h+VJ1j0wqvC0rXq8zD8wSRSrE='),
}));

describe('InterconnectLinksTabComponent', () => {
  const setup = (adminMode = false, detail = DETAIL) =>
    renderInterconnect(
      InterconnectLinksTabComponent,
      { detail, writable: true, adminMode },
      {
        endpoints: {
          a: [
            { address: '188.245.50.150', family: 'ipv4', kind: 'public', interface: null, cidr: null },
            { address: '10.0.0.2', family: 'ipv4', kind: 'private', interface: 'enp7s0', cidr: '10.0.0.0/16' },
          ],
          b: [{ address: '10.0.0.3', family: 'ipv4', kind: 'private', interface: 'enp7s0', cidr: '10.0.0.0/16' }],
        },
      },
    );

  it('rotating the key of a link to an external device generates it in the browser and shows it once', () => {
    const { component: links, facade, notify } = setup();
    const row = links.rows().find((candidate) => candidate.id === EXTERNAL_LINK_ID)!;

    links.onRowAction(row, 'rotate');
    links.confirmRotate();

    expect(generatePresharedKey).toHaveBeenCalled();
    expect(facade.mutate).toHaveBeenCalledWith({
      type: 'rotatePsk',
      networkId: NETWORK_ID,
      linkId: EXTERNAL_LINK_ID,
      presharedKey: 'T6Vv8Zr0QgIA4hO1A7h+VJ1j0wqvC0rXq8zD8wSRSrE=',
    });

    facade.lastResult$.next({
      mutation: { type: 'rotatePsk', networkId: NETWORK_ID, linkId: EXTERNAL_LINK_ID, presharedKey: 'x' },
      result: null,
    });

    expect(links.newPsk()).toBe('T6Vv8Zr0QgIA4hO1A7h+VJ1j0wqvC0rXq8zD8wSRSrE=');

    expect(notify.success).not.toHaveBeenCalled();

    links.closePsk();

    expect(links.newPsk()).toBeNull();
  });

  it('selects the underlay endpoint per server end (candidates loaded on open, none for devices)', () => {
    const {
      fixture,
      component: links,
      facade,
      lookups,
    } = setup(true, {
      ...DETAIL,
      links: [{ ...DETAIL.links[0], endpointPinB: '10.0.0.9' }, DETAIL.links[1]],
    });
    const [row, externalRow] = links.rows();

    expect(byTestId('interconnect-link-endpoint-pinned')).not.toBeNull();

    links.onRowAction(row, 'edit');
    fixture.detectChanges();

    expect(lookups.load).toHaveBeenCalledWith({
      kind: 'endpoints',
      networkId: NETWORK_ID,
      linkId: row.id,
      adminMode: true,
    });
    expect(byTestId('interconnect-link-endpoint-a')).not.toBeNull();
    expect(links.endpointOptions(row, 'a').map((option) => option.label)).toEqual([
      '188.245.50.150 (public)',
      '10.0.0.2 (enp7s0, private 10.0.0.0/16)',
    ]);
    // The pinned address of b is no longer detected: still listed, marked.
    expect(links.endpointOptions(row, 'b').map((option) => option.label)).toEqual([
      '10.0.0.3 (enp7s0, private 10.0.0.0/16)',
      '10.0.0.9 (no longer detected)',
    ]);

    links.editEndpointA = '10.0.0.2';
    links.editEndpointB = '';
    links.submitEdit();

    expect(facade.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'updateLink', linkId: row.id, endpointA: '10.0.0.2', endpointB: null }),
    );

    // Links to external devices: only the server end can be selected.
    links.onRowAction(externalRow, 'edit');
    fixture.detectChanges();

    expect(links.endPinnable(externalRow, 'a')).toBe(true);
    expect(links.endPinnable(externalRow, 'b')).toBe(false);
    expect(byTestId('interconnect-link-endpoint-b')).toBeNull();

    links.submitEdit();

    expect(facade.mutate).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ endpointA: expect.anything(), endpointB: expect.anything() }),
    );
  });

  it('peering links of the accepting side are read-only with a hidden other end', () => {
    const { component: links } = setup(false, {
      ...DETAIL,
      links: [
        ...DETAIL.links,
        {
          ...DETAIL.links[0],
          id: 'peering-link',
          peeringId: 'peering-1',
          memberAId: null,
          endpointA: null,
          portA: null,
          readOnly: true,
        },
      ],
    });
    const row = links.rows().find((candidate) => candidate.id === 'peering-link')!;

    expect(row.endA).toBe('Other network');
    expect(links.rowMenu(row)).toEqual([]);
    expect(links.rowMenu(links.rows()[0]).length).toBeGreaterThan(0);
    expect(byTestId('interconnect-link-read-only')).not.toBeNull();
  });

  it('offers the automatic endpoint only when the addresses cannot be read', () => {
    const { component, lookups } = setup();

    lookups.error.text = 'Not now';
    component.onRowAction(component.rows()[0], 'edit');

    expect(component.endpointCandidates()).toEqual({ a: [], b: [] });
  });

  it('lets the servers make the new key of a link between them', () => {
    const { component, facade, notify } = setup();
    const row = component.rows()[0];

    component.onRowAction(row, 'rotate');
    component.confirmRotate();

    expect(facade.mutate).toHaveBeenCalledWith({ type: 'rotatePsk', networkId: NETWORK_ID, linkId: row.id });

    facade.lastResult$.next({ mutation: { type: 'rotatePsk', networkId: NETWORK_ID, linkId: row.id }, result: null });

    expect(component.newPsk()).toBeNull();
    expect(notify.success).toHaveBeenCalledWith('The pre-shared key is rotated on both servers.');
  });
});
