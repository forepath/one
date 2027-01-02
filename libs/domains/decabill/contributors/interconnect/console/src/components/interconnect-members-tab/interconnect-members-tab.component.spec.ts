import { byTestId, renderInterconnect } from '../../testing/interconnect-tabs.testing';
import { DETAIL, EXTERNAL_CONFIG, HUB_ID, LAPTOP, NETWORK_ID } from '../../testing/interconnect.testing';
import type { InterconnectJoinableService } from '../../types/interconnect.types';

import { InterconnectMembersTabComponent } from './interconnect-members-tab.component';

describe('InterconnectMembersTabComponent', () => {
  const joinable = (itemId: string, label: string, extra: Partial<InterconnectJoinableService> = {}) => ({
    subscriptionId: itemId.replace('item', 'sub'),
    itemId,
    subscriptionNumber: 'SUB-9',
    hostname: null,
    name: label,
    planName: null,
    suspended: false,
    memberships: [],
    label,
    ...extra,
  });
  const setup = (adminMode = false) =>
    renderInterconnect(
      InterconnectMembersTabComponent,
      { detail: DETAIL, writable: true, adminMode },
      {
        services: [
          joinable('item-1', 'already in'),
          joinable('item-7', 'member elsewhere listed here', { memberships: [NETWORK_ID] }),
          joinable('item-8', 'suspended', { suspended: true }),
          joinable('item-9', 'web-9 (SUB-9)'),
        ],
        deviceConfig: EXTERNAL_CONFIG,
      },
    );

  it('adds own services that are not members yet', () => {
    const { component: members, facade, lookups } = setup();

    members.openAddServer();

    expect(lookups.load).toHaveBeenCalledWith({ kind: 'services', adminMode: false });
    // Members of this network and suspended services (customers) are left out.
    expect(members.services().map((service) => service.itemId)).toEqual(['item-9']);

    members.serverRole = 'hub';
    members.submitServer();

    expect(facade.mutate).toHaveBeenCalledWith({
      type: 'addServerMember',
      networkId: NETWORK_ID,
      subscriptionId: 'sub-9',
      itemId: 'item-9',
      role: 'hub',
    });
  });

  it('admins add services of the network owner (suspended too), external config opens the template', () => {
    const { fixture, component: members, lookups } = setup(true);

    expect(byTestId('interconnect-add-server')).not.toBeNull();
    expect(byTestId('interconnect-add-external')).not.toBeNull();

    members.openAddServer();

    expect(lookups.load).toHaveBeenCalledWith({ kind: 'services', adminMode: true, userId: DETAIL.userId });
    expect(members.services().map((service) => service.itemId)).toEqual(['item-8', 'item-9']);

    members.onRowAction(LAPTOP, 'config');
    fixture.detectChanges();

    expect(lookups.load).toHaveBeenCalledWith({
      kind: 'deviceConfig',
      networkId: NETWORK_ID,
      memberId: LAPTOP.id,
      adminMode: true,
    });
  });

  it('closes the dialog and says why when the services cannot be read', () => {
    const { component, lookups, notify } = setup();

    lookups.error.text = 'Not now';
    component.openAddServer();

    expect(component.serverOpen()).toBe(false);
    expect(notify.error).toHaveBeenCalledWith('Not now');
  });

  it('sends only what was changed, and removes a member after a question', () => {
    const { component, facade } = setup();
    const member = DETAIL.members[0];

    component.onRowAction(member, 'edit');
    component.editRole = 'hub';
    component.submitEdit();
    component.onRowAction(member, 'remove');
    component.confirmRemove();

    expect(facade.mutate.mock.calls).toEqual([
      [{ type: 'updateMember', networkId: NETWORK_ID, memberId: HUB_ID, role: 'hub' }],
      [{ type: 'removeMember', networkId: NETWORK_ID, memberId: HUB_ID }],
    ]);
  });
});
