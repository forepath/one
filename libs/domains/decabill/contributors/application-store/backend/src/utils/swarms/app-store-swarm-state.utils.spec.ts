import { WAITING_MESSAGES } from '../../constants/app-store-swarm-operations.constants';

import {
  blockedBy,
  isCollected,
  isOutOfReach,
  lateSentence,
  rollbackFailed,
  sentence,
  stateOf,
} from './app-store-swarm-state.utils';

const installation = (more: object = {}) =>
  ({ id: 'app', project: 'app-shop', bindings: { http: {} }, webError: null, ...more }) as never;
const service = (more: object = {}) => ({
  service: 'web',
  completed: null,
  running: 1,
  wanted: 1,
  updating: false,
  tasks: ['t1'],
  failures: [],
  error: null,
  ...more,
});
const facts = (services: object[], more: object = {}) =>
  ({ runtime: new Map([['app-shop', services]]), stacks: new Map(), entry: null, ...more }) as never;

describe('state of an application in a swarm', () => {
  it('is read from its services', () => {
    expect(stateOf(installation(), facts([service()])).status.status).toBe('running');
    expect(stateOf(installation(), facts([service({ running: 0 })])).status.statusCode).toBe('services_down');
    // It starts over and over, unless a change has waited for it already.
    expect(stateOf(installation(), facts([service({ unsteady: true })])).status.status).toBe('stopped');
    expect(stateOf(installation(), facts([service({ unsteady: true })]), { settled: true }).status.status).toBe(
      'running',
    );
  });

  it('has a problem without a server for its web address', () => {
    const web = installation({ bindings: { http: { web: { enabled: true } } } });

    expect(stateOf(web, facts([service()])).status.status).toBe('degraded');
    expect(
      stateOf(web, facts([service()], { entry: { state: 'problem', problem: 'unreachable', servers: [{}] } })).status
        .statusMessage,
    ).toContain('The server that receives them cannot be reached.');
  });

  it('keeps the reason why a change did not get through', () => {
    expect(stateOf(installation(), facts([service()]), { failure: 'Too late.' }).status).toEqual({
      status: 'degraded',
      statusCode: 'services_missing',
      statusMessage: 'Too late.',
    });
    expect(stateOf(installation(), facts([service({ running: 0 })]), { failure: 'Too late.' }).status).toMatchObject({
      statusCode: 'services_down',
      statusMessage: 'Too late.',
    });
  });

  it('is collected only for what was deployed and may run', () => {
    const row = { status: 'running', statusCode: null, lastDeployedAt: new Date() } as const;

    expect(isCollected(row)).toBe(true);
    expect(isCollected({ ...row, lastDeployedAt: null })).toBe(false);
    expect(isCollected({ ...row, status: 'updating' })).toBe(false);
    expect(isCollected({ ...row, statusCode: 'data_not_deleted' })).toBe(false);
  });

  it('cannot be asked without a manager', () => {
    expect(isOutOfReach({ state: 'unreachable' })).toBe(true);
    expect(isOutOfReach({ state: 'recovering' })).toBe(true);
    expect(isOutOfReach({ state: 'active' })).toBe(false);
  });
});

describe('sentences about applications in a swarm', () => {
  it('end with a full stop', () => {
    expect(sentence(' no space left ')).toBe('no space left.');
    expect(sentence('Really?')).toBe('Really?');
    expect(rollbackFailed('1.0.0', 'Too late.', 'refused')).toBe(
      'The update failed, and version 1.0.0 could not be restored. Reason of the failure: Too late. Reason now: refused.',
    );
    expect(lateSentence({ missing: [] } as never)).toBe('The containers of the application start over and over again.');
  });

  it('tell what a stack waits for', () => {
    expect(blockedBy({ openVolumes: 1, uncheckedServers: [] } as never).code).toBe('waiting_volumes');
    expect(blockedBy({ openVolumes: 0, error: 'no server' } as never)).toEqual({
      code: 'waiting_server',
      message: 'no server.',
    });
    expect(WAITING_MESSAGES).toHaveProperty('waiting_server');
  });
});
