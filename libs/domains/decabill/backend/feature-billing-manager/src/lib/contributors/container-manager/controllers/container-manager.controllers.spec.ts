import { REQUIRE_SCOPES_KEY, USERS_ROLES_KEY, UserRole } from '@forepath/identity/backend';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { validateContributorNestModule } from '../../../utils/contributor-nest.types';
import { ContainerManagerContributorModule } from '../container-manager.contributor.module';
import { SwarmVolumeDecisionDto, SwarmVolumeMoveDto } from '../dto/container-swarm-volume.dto';
import { ComposeLimitsUpdateDto, SwarmCreateDto, SwarmStackSaveDto } from '../dto/container-swarm.dto';

import { AdminContainerManagerController } from './admin-container-manager.controller';
import { AdminContainerSwarmsController } from './admin-container-swarms.controller';
import { ContainerManagerController } from './container-manager.controller';
import { ContainerSwarmsController } from './container-swarms.controller';

type Controller = { prototype: object; name: string };

function routes(controller: Controller) {
  const prototype = controller.prototype as Record<string, object>;

  return Object.getOwnPropertyNames(prototype)
    .filter((name) => name !== 'constructor' && Reflect.hasMetadata(PATH_METADATA, prototype[name]))
    .map((name) => ({
      route: `${RequestMethod[Reflect.getMetadata(METHOD_METADATA, prototype[name]) as RequestMethod]} ${Reflect.getMetadata(PATH_METADATA, prototype[name]) as string}`,
      scopes: (Reflect.getMetadata(REQUIRE_SCOPES_KEY, prototype[name]) as string[] | undefined) ?? [],
      throttled: Reflect.getMetadataKeys(prototype[name]).some((key) => String(key).includes('THROTTLER')),
    }));
}

/** Compose files and logs may contain secrets: reading them needs the write scope, as for single hosts. */
const SENSITIVE_READS = ['GET swarms/:swarmId/stacks/:stackId'];

describe('Containers controllers', () => {
  it('passes the contributor path allowlist and the PAT scope catalog', () => {
    expect(() =>
      validateContributorNestModule({
        source: 'addon',
        sourceKey: 'container-manager',
        nestModule: ContainerManagerContributorModule,
      }),
    ).not.toThrow();
  });

  it('customers: subscriptions:read on reads, subscriptions:write and throttling on writes', () => {
    for (const { route, scopes, throttled } of routes(ContainerSwarmsController)) {
      const read = route.startsWith('GET ') && !SENSITIVE_READS.includes(route);

      expect([route, scopes]).toEqual([route, [read ? 'subscriptions:read' : 'subscriptions:write']]);

      if (!route.startsWith('GET ')) expect([route, throttled]).toEqual([route, true]);
    }
  });

  it('admins and managers only on the admin controllers, which offer the same operations', () => {
    for (const controller of [AdminContainerSwarmsController, AdminContainerManagerController]) {
      expect(Reflect.getMetadata(USERS_ROLES_KEY, controller)).toEqual([UserRole.ADMIN, UserRole.MANAGER]);

      for (const { route, scopes } of routes(controller)) expect([route, scopes.length]).toEqual([route, 1]);
    }

    for (const { route, throttled } of routes(AdminContainerSwarmsController)) {
      // Asks all servers of the swarm at once, so it is limited although it only reads.
      const asksServers = route === 'GET swarms/:swarmId/recovery';

      expect([route, throttled]).toEqual([route, asksServers || !route.startsWith('GET ')]);
    }

    const names = (controller: Controller) =>
      routes(controller)
        .map(({ route }) => route)
        .sort();

    expect(names(AdminContainerSwarmsController)).toEqual(names(ContainerSwarmsController));
    expect(names(AdminContainerManagerController)).toEqual(names(ContainerManagerController));
  });

  it('validates swarms and limits', () => {
    const errors = (type: new () => object, body: object) =>
      validateSync(plainToInstance(type, body)).map((error) => error.property);
    const node = {
      subscriptionId: '7c1e7c52-6f0a-4b52-9a51-0f8a3c1f8a02',
      itemId: '7c1e7c52-6f0a-4b52-9a51-0f8a3c1f8a01',
      role: 'manager',
    };

    expect(errors(SwarmCreateDto, { name: 'prod', networkId: node.itemId, nodes: [node] })).toEqual([]);
    expect(errors(SwarmCreateDto, { name: 'prod', networkId: 'x', nodes: [{ ...node, role: 'boss' }] })).toEqual([
      'networkId',
      'nodes',
    ]);
    expect(errors(ComposeLimitsUpdateDto, { services: 'all' })).toEqual(['services']);

    const stack = (volume: object) => errors(SwarmStackSaveDto, { composeYaml: 'services: {}', volumes: [volume] });

    expect(stack({ key: 'db', itemId: node.itemId, startEmpty: true, perServer: false })).toEqual([]);
    expect(stack({ key: 'x'.repeat(301) })).toEqual(['volumes']);
    expect(stack({ key: 'db', itemId: 'x' })).toEqual(['volumes']);
    const question = { state: 'missing', reason: 'folder_empty', itemIds: [node.itemId] };

    expect(errors(SwarmVolumeDecisionDto, { action: 'delete', question })).toEqual(['action']);
    // Without what was shown an answer could hit something else.
    expect(errors(SwarmVolumeDecisionDto, { action: 'start_empty' })).toEqual(['question']);
    expect(
      errors(SwarmVolumeDecisionDto, { action: 'start_empty', question: { ...question, itemIds: ['x'] } }),
    ).toEqual(['question']);
    expect(errors(SwarmVolumeDecisionDto, { action: 'start_empty', question })).toEqual([]);
    expect(errors(SwarmVolumeMoveDto, { itemId: node.itemId, data: 'restored', serverOff: 'yes' })).toEqual([
      'serverOff',
    ]);
  });
});
