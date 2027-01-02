import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { ComposeLimitsUpdateDto, SwarmCreateDto, SwarmStackSaveDto } from './container-swarm.dto';

describe('requests for swarms', () => {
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
  });
});
