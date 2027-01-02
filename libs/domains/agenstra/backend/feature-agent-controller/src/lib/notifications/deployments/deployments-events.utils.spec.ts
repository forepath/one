import { toDeploymentRunEvent, toDeploymentWorkflowEvent } from './deployments-events.utils';

describe('events of deployments', () => {
  it('describe a workflow without its default inputs', () => {
    const event = toDeploymentWorkflowEvent({
      id: 'workflow-1',
      clientId: 'client-1',
      name: 'Deploy',
      defaultInputs: { token: 'never' },
    } as never);

    expect(event).toMatchObject({ clientId: 'client-1', data: { id: 'workflow-1', name: 'Deploy' } });
    expect(JSON.stringify(event)).not.toContain('never');
  });

  it('describe a run without its inputs', () => {
    const event = toDeploymentRunEvent({
      id: 'run-1',
      clientId: 'client-1',
      conclusion: 'success',
      inputs: { token: 'never' },
    } as never);

    expect(event).toMatchObject({ clientId: 'client-1', data: { id: 'run-1', conclusion: 'success' } });
    expect(JSON.stringify(event)).not.toContain('never');
  });
});
