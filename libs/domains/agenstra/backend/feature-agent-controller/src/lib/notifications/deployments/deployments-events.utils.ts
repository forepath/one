import type { AgenstraEvent } from '@agenstra/notifications-api';
import type { DeploymentRunSummary, DeploymentWorkflowSummary } from '@forepath/agenstra/shared/util-opencode-config';

/** Without the default inputs, they can contain parameters of the deployment. */
export const toDeploymentWorkflowEvent = (workflow: DeploymentWorkflowSummary): AgenstraEvent => ({
  clientId: workflow.clientId,
  data: {
    id: workflow.id,
    clientId: workflow.clientId,
    connectionId: workflow.connectionId,
    provider: workflow.provider,
    name: workflow.name,
    repository: workflow.repository,
    workflow: workflow.workflow,
    defaultRef: workflow.defaultRef,
    scope: workflow.scope,
    agentIds: workflow.agentIds,
    agentTriggerEnabled: workflow.agentTriggerEnabled,
    enabled: workflow.enabled,
    approvalStatus: workflow.approvalStatus,
    approvedAt: workflow.approvedAt,
    createdBy: workflow.createdBy,
    updatedBy: workflow.updatedBy,
    createdByAgentId: workflow.createdByAgentId,
    createdAt: workflow.createdAt,
    updatedAt: workflow.updatedAt,
  },
});

/** `created` is only sent for runs that were started here, `completed` for every recorded run. */
export const toDeploymentRunEvent = (run: DeploymentRunSummary): AgenstraEvent => ({
  clientId: run.clientId,
  data: {
    id: run.id,
    clientId: run.clientId,
    workflowId: run.workflowId,
    workflowName: run.workflowName,
    agentId: run.agentId,
    providerRunId: run.providerRunId,
    status: run.status,
    conclusion: run.conclusion,
    ref: run.ref,
    sha: run.sha,
    url: run.url,
    triggeredBy: run.triggeredBy,
    triggeredByUserId: run.triggeredByUserId,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    createdAt: run.createdAt,
  },
});
