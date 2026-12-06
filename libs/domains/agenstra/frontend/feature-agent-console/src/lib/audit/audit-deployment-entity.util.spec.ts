import {
  deploymentAuditEntityContext,
  deploymentAuditEntityRoute,
  isDeploymentAuditEntityType,
} from './audit-deployment-entity.util';

describe('audit deployment entity helpers', () => {
  it('recognizes deployment entity types', () => {
    expect(isDeploymentAuditEntityType('deployment_workflow')).toBe(true);
    expect(isDeploymentAuditEntityType('deployment_run')).toBe(true);
    expect(isDeploymentAuditEntityType('agent')).toBe(false);
  });

  it('links workflows and runs into the workspace deployments page', () => {
    expect(
      deploymentAuditEntityRoute({
        entityType: 'deployment_workflow',
        eventType: 'updated',
        originalEntityId: 'w1',
        clientId: 'c1',
      }),
    ).toBe('/pipelines/c1?workflowId=w1');
    expect(
      deploymentAuditEntityRoute({
        entityType: 'deployment_run',
        eventType: 'created',
        originalEntityId: 'r1',
        clientId: 'c1',
      }),
    ).toBe('/pipelines/c1?runId=r1');
  });

  it('does not link deleted workflows or rows without a workspace', () => {
    expect(
      deploymentAuditEntityRoute({
        entityType: 'deployment_workflow',
        eventType: 'deleted',
        originalEntityId: 'w1',
        clientId: 'c1',
      }),
    ).toBeNull();
    expect(deploymentAuditEntityRoute({ entityType: 'deployment_run', originalEntityId: 'r1' })).toBeNull();
    expect(deploymentAuditEntityRoute({ entityType: 'client', originalEntityId: 'c1', clientId: 'c1' })).toBeNull();
  });

  it('describes the workspace / environment context', () => {
    expect(deploymentAuditEntityContext({ clientName: 'Shop', agentName: 'Prod' })).toEqual({
      source: 'Shop',
      target: 'Prod',
    });
    expect(deploymentAuditEntityContext({ clientName: 'Shop' })).toEqual({ target: 'Shop' });
    expect(deploymentAuditEntityContext({})).toBeNull();
  });

  it('keeps names as plain text parts instead of HTML', () => {
    const parts = deploymentAuditEntityContext({ clientName: '<img src=x onerror=alert(1)>', agentName: 'Prod' });

    expect(parts).toEqual({ source: '<img src=x onerror=alert(1)>', target: 'Prod' });
  });
});
