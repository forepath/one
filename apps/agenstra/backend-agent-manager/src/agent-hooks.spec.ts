import {
  AGENT_LIFECYCLE_HOOK_SOURCE,
  AGENT_LIFECYCLE_HOOKS,
  AGENT_LIFECYCLE_ORDER,
  type AgentLifecycleHook,
  type AgentLifecycleHookSource,
  type AgentLifecycleStep,
  DEFAULT_ASSISTANT_TYPE,
} from '@agenstra/agents-api';
import { ASSISTANTS, type AssistantsApi } from '@forepath/agenstra/backend/util-contributor-host';
import { Registrations } from '@forepath/shared/backend/util-contributors';
import { Logger } from '@nestjs/common';

import { RecordedApplication } from './testing/recorded-application.testing';

/** With the real lists of areas and hooks. Without one of the hooks an environment could run unprotected. */
describe('the hooks of the agent manager', () => {
  let application: RecordedApplication;
  let hooks: readonly AgentLifecycleHook[];

  beforeAll(async () => {
    for (const level of ['log', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined);
    }

    application = new RecordedApplication();
    await application.start();
    hooks = [
      ...application.find<AgentLifecycleHookSource>(AGENT_LIFECYCLE_HOOK_SOURCE).listHooks(),
      ...application
        .find<Registrations>(Registrations)
        .contributions(AGENT_LIFECYCLE_HOOKS)
        .map(({ value }) => value),
    ];
  });

  afterAll(async () => {
    await application.stop();
    jest.restoreAllMocks();
  });

  it('belong to these areas, each with one', () => {
    expect(hooks.map(({ key }) => key).sort()).toEqual([
      'chat',
      'egress',
      'files',
      'graphs',
      'version-control',
      'virtual-desktop',
    ]);
  });

  it.each(Object.entries(AGENT_LIFECYCLE_ORDER) as [AgentLifecycleStep, readonly string[]][])(
    'are complete in the step %s',
    (step, areas) => {
      const registered = hooks.filter((hook) => typeof hook[step] === 'function').map(({ key }) => key);

      expect(registered.sort()).toEqual([...areas].sort());
    },
  );

  it('are called in this order', () => {
    expect(AGENT_LIFECYCLE_ORDER).toEqual({
      planCreation: ['version-control', 'virtual-desktop'],
      prepareContainer: ['egress'],
      created: ['chat', 'files'],
      beforeStart: ['egress'],
      beforeRestart: ['egress'],
      afterStop: ['egress'],
      beforeRemove: ['files'],
      containerRemoved: ['egress'],
      listSidecars: ['egress'],
      describeAll: ['chat'],
      describe: ['chat', 'egress'],
      applyPolicy: ['chat', 'egress'],
      configurationApplied: ['chat', 'graphs'],
      restoreCredentials: ['version-control'],
      reattach: ['files'],
    });
  });

  it('work with the assistants of the contributors: unknown types of earlier releases get the default one', () => {
    const assistants = application.find<AssistantsApi>(ASSISTANTS);

    expect(assistants.getProvider('cursor').getType()).toBe(DEFAULT_ASSISTANT_TYPE);
  });
});
