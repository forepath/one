import { UserRole, USERS_ROLES_KEY } from '@forepath/shared/backend/util-access';

import { requestOf, routesOf, serviceMock } from '../testing/interconnect-controllers.testing';

import { AdminInterconnectMembersController } from './admin-interconnect-members.controller';

const REQUEST = requestOf('admin-1', UserRole.ADMIN);
const ACTOR = { asAdmin: true, actorUserId: 'admin-1' };

describe('AdminInterconnectMembersController', () => {
  const serverMembers = serviceMock(['addServerMember']);
  const externalMembers = serviceMock(['addExternalMember', 'getExternalConfig']);
  const members = serviceMock(['updateMember', 'removeMember']);
  const subnets = serviceMock(['listSubnetCandidates', 'listSubnets', 'createSubnet', 'updateSubnet', 'deleteSubnet']);
  const controller = new AdminInterconnectMembersController(
    serverMembers as never,
    externalMembers as never,
    members as never,
    subnets as never,
  );

  it('has these routes', () => {
    expect(routesOf(AdminInterconnectMembersController).map(({ route }) => route)).toEqual([
      'POST networks/:networkId/members/servers',
      'POST networks/:networkId/members/external',
      'PATCH networks/:networkId/members/:memberId',
      'DELETE networks/:networkId/members/:memberId',
      'GET networks/:networkId/members/:memberId/subnet-candidates',
      'GET networks/:networkId/external-members/:memberId/config',
      'GET networks/:networkId/subnets',
      'POST networks/:networkId/subnets',
      'PATCH networks/:networkId/subnets/:subnetId',
      'DELETE networks/:networkId/subnets/:subnetId',
    ]);
  });

  it('is for administrators and managers, with the permission for administrators', () => {
    expect(Reflect.getMetadata(USERS_ROLES_KEY, AdminInterconnectMembersController)).toEqual([
      UserRole.ADMIN,
      UserRole.MANAGER,
    ]);

    for (const route of routesOf(AdminInterconnectMembersController))
      expect(route.scopes).toEqual(['interconnect:admin']);
  });

  it('addServerMember asks the service on behalf of the administrator', async () => {
    await controller.addServerMember('network-1', {} as never, REQUEST);

    expect(serverMembers.addServerMember).toHaveBeenCalledWith('network-1', {}, ACTOR);
  });

  it('addExternalMember asks the service on behalf of the administrator', async () => {
    await controller.addExternalMember('network-1', {} as never, REQUEST);

    expect(externalMembers.addExternalMember).toHaveBeenCalledWith('network-1', {}, ACTOR);
  });

  it('updateMember asks the service on behalf of the administrator', async () => {
    await controller.updateMember('network-1', 'member-1', {} as never, REQUEST);

    expect(members.updateMember).toHaveBeenCalledWith('network-1', 'member-1', {}, ACTOR);
  });

  it('removeMember asks the service on behalf of the administrator', async () => {
    await controller.removeMember('network-1', 'member-1', REQUEST);

    expect(members.removeMember).toHaveBeenCalledWith('network-1', 'member-1', ACTOR);
  });

  it('listSubnetCandidates asks the service on behalf of the administrator', async () => {
    await controller.listSubnetCandidates('network-1', 'member-1', REQUEST);

    expect(subnets.listSubnetCandidates).toHaveBeenCalledWith('network-1', 'member-1', ACTOR);
  });

  it('getExternalConfig asks the service on behalf of the administrator', async () => {
    await controller.getExternalConfig('network-1', 'member-1', REQUEST);

    expect(externalMembers.getExternalConfig).toHaveBeenCalledWith('network-1', 'member-1', ACTOR);
  });

  it('listSubnets asks the service on behalf of the administrator', async () => {
    await controller.listSubnets('network-1', REQUEST);

    expect(subnets.listSubnets).toHaveBeenCalledWith('network-1', ACTOR);
  });

  it('createSubnet asks the service on behalf of the administrator', async () => {
    await controller.createSubnet('network-1', {} as never, REQUEST);

    expect(subnets.createSubnet).toHaveBeenCalledWith('network-1', {}, ACTOR);
  });

  it('updateSubnet asks the service on behalf of the administrator', async () => {
    await controller.updateSubnet('network-1', 'subnet-1', {} as never, REQUEST);

    expect(subnets.updateSubnet).toHaveBeenCalledWith('network-1', 'subnet-1', {}, ACTOR);
  });

  it('deleteSubnet asks the service on behalf of the administrator', async () => {
    await controller.deleteSubnet('network-1', 'subnet-1', REQUEST);

    expect(subnets.deleteSubnet).toHaveBeenCalledWith('network-1', 'subnet-1', ACTOR);
  });
});
