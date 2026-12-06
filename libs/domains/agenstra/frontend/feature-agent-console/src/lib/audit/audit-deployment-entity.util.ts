/**
 * Audit entity events of workspace deployments (`deployment_workflow`, `deployment_run`). The rows carry the original
 * entity id and the workspace (statistics shadow); a run row does not name its workflow, so its link opens the run and
 * the deployments page resolves the workflow from it.
 */

export const DEPLOYMENT_AUDIT_ENTITY_TYPES = ['deployment_workflow', 'deployment_run'] as const;

export function isDeploymentAuditEntityType(entityType: string): boolean {
  return (DEPLOYMENT_AUDIT_ENTITY_TYPES as readonly string[]).includes(entityType);
}

/** `/pipelines/:clientId?workflowId=…` / `?runId=…`; deleted workflows (and rows without a workspace) get no link. */
export function deploymentAuditEntityRoute(row: {
  entityType: string;
  eventType?: string;
  originalEntityId: string;
  clientId?: string;
}): string | null {
  if (!row.clientId || !row.originalEntityId) {
    return null;
  }

  const base = `/pipelines/${encodeURIComponent(row.clientId)}`;

  if (row.entityType === 'deployment_workflow') {
    return row.eventType === 'deleted' ? null : `${base}?workflowId=${encodeURIComponent(row.originalEntityId)}`;
  }

  if (row.entityType === 'deployment_run') {
    return `${base}?runId=${encodeURIComponent(row.originalEntityId)}`;
  }

  return null;
}

/**
 * Text parts of an audit cell: `source`, an arrow icon and `target` (or `target` alone), optionally followed by a
 * `kind` badge. The template renders every part as text; names are never interpolated into HTML.
 */
export interface AuditDisplayParts {
  source?: string;
  target: string;
  kind?: string;
}

/** Workspace (→ environment for runs of an environment) the deployment entity belongs to; null when unknown. */
export function deploymentAuditEntityContext(row: {
  clientName?: string;
  agentName?: string;
}): AuditDisplayParts | null {
  if (row.clientName && row.agentName) {
    return { source: row.clientName, target: row.agentName };
  }

  const name = row.clientName ?? row.agentName;

  return name ? { target: name } : null;
}
