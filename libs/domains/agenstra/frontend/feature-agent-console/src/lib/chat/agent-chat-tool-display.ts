import { normalizeToolName, type ToolCallDisplay } from '@forepath/agenstra/frontend/util-contributor-host';

import { getToolCallUis } from '../contributors/tool-calls.registry';

/**
 * Name and icon of a tool (or of the kind of its view) in the chat: those of the installed assistants and those of the
 * platform.
 */
export function resolveAgentChatToolDisplay(toolNameOrKind: string | undefined): ToolCallDisplay {
  const name = normalizeToolName(toolNameOrKind ?? '');

  for (const { displays } of getToolCallUis()) {
    const byName = displays();

    if (Object.hasOwn(byName, name)) return byName[name];
  }

  switch (name) {
    case 'enrichment':
      return {
        label: $localize`:@@featureChat-toolDisplayEnrichment:Enrichment`,
        icon: 'database-add',
      };
    // Platform context MCP server (`agenstra_context_*`): ticket / knowledge context read on demand.
    case 'agenstra_context_list':
    case 'context_list':
      return {
        label: $localize`:@@featureChat-toolDisplayContextList:Context overview`,
        icon: 'collection',
      };
    case 'agenstra_context_search':
    case 'context_search':
      return {
        label: $localize`:@@featureChat-toolDisplayContextSearch:Search context`,
        icon: 'search',
      };
    case 'agenstra_context_get':
    case 'context_get':
      return {
        label: $localize`:@@featureChat-toolDisplayContextGet:Read context`,
        icon: 'journal-text',
      };
    case 'agenstra_context_request_access':
    case 'context_request_access':
      return {
        label: $localize`:@@featureChat-toolDisplayContextRequestAccess:Request context access`,
        icon: 'key',
      };
    case 'agenstra_context_mounts':
    case 'context_mounts':
      return {
        label: $localize`:@@featureChat-toolDisplayContextMounts:Workspace mounts`,
        icon: 'hdd-stack',
      };
    // Platform content tools (`agenstra_content_*`): ticket / knowledge changes approved per change or run.
    case 'agenstra_content_ticket_create':
    case 'content_ticket_create':
      return {
        label: $localize`:@@featureChat-toolDisplayContentTicketCreate:Create ticket`,
        icon: 'plus-square',
      };
    case 'agenstra_content_ticket_update':
    case 'content_ticket_update':
      return {
        label: $localize`:@@featureChat-toolDisplayContentTicketUpdate:Update ticket`,
        icon: 'pencil-square',
      };
    case 'agenstra_content_ticket_comment':
    case 'content_ticket_comment':
      return {
        label: $localize`:@@featureChat-toolDisplayContentTicketComment:Comment on ticket`,
        icon: 'chat-left-text',
      };
    case 'agenstra_content_ticket_delete':
    case 'content_ticket_delete':
      return {
        label: $localize`:@@featureChat-toolDisplayContentTicketDelete:Delete ticket`,
        icon: 'trash',
      };
    case 'agenstra_content_page_create':
    case 'content_page_create':
      return {
        label: $localize`:@@featureChat-toolDisplayContentPageCreate:Create knowledge page`,
        icon: 'file-earmark-plus',
      };
    case 'agenstra_content_page_update':
    case 'content_page_update':
      return {
        label: $localize`:@@featureChat-toolDisplayContentPageUpdate:Update knowledge page`,
        icon: 'file-earmark-text',
      };
    case 'agenstra_content_page_delete':
    case 'content_page_delete':
      return {
        label: $localize`:@@featureChat-toolDisplayContentPageDelete:Delete knowledge page`,
        icon: 'file-earmark-x',
      };
    case 'agenstra_content_plan_update':
    case 'content_plan_update':
      return {
        label: $localize`:@@featureChat-toolDisplayContentPlanUpdate:Update plan`,
        icon: 'list-check',
      };
    case 'agenstra_content_change_status':
    case 'content_change_status':
      return {
        label: $localize`:@@featureChat-toolDisplayContentChangeStatus:Content change status`,
        icon: 'hourglass-split',
      };
    // Platform task tools (`agenstra_tasks_*`): the agent manages its own recurring tasks.
    case 'agenstra_tasks_list':
    case 'tasks_list':
      return {
        label: $localize`:@@featureChat-toolDisplayTasksList:List tasks`,
        icon: 'list-task',
      };
    case 'agenstra_tasks_get':
    case 'tasks_get':
      return {
        label: $localize`:@@featureChat-toolDisplayTasksGet:Read task`,
        icon: 'alarm',
      };
    case 'agenstra_tasks_create':
    case 'tasks_create':
      return {
        label: $localize`:@@featureChat-toolDisplayTasksCreate:Create task`,
        icon: 'calendar-plus',
      };
    case 'agenstra_tasks_update':
    case 'tasks_update':
      return {
        label: $localize`:@@featureChat-toolDisplayTasksUpdate:Update task`,
        icon: 'calendar-check',
      };
    case 'agenstra_tasks_delete':
    case 'tasks_delete':
      return {
        label: $localize`:@@featureChat-toolDisplayTasksDelete:Delete task`,
        icon: 'calendar-x',
      };
    case 'agenstra_tasks_run':
    case 'tasks_run':
      return {
        label: $localize`:@@featureChat-toolDisplayTasksRun:Run task now`,
        icon: 'play-circle',
      };
    // Platform deployment tools (`agenstra_deployments_*`): workflows available to the environment.
    case 'agenstra_deployments_list_workflows':
    case 'deployments_list_workflows':
      return {
        label: $localize`:@@featureChat-toolDisplayDeploymentsListWorkflows:List pipelines`,
        icon: 'rocket',
      };
    case 'agenstra_deployments_get_workflow':
    case 'deployments_get_workflow':
      return {
        label: $localize`:@@featureChat-toolDisplayDeploymentsGetWorkflow:Read pipeline`,
        icon: 'diagram-3',
      };
    case 'agenstra_deployments_sync':
    case 'deployments_sync':
      return {
        label: $localize`:@@featureChat-toolDisplayDeploymentsSync:Sync pipeline history`,
        icon: 'arrow-repeat',
      };
    case 'agenstra_deployments_list_runs':
    case 'deployments_list_runs':
      return {
        label: $localize`:@@featureChat-toolDisplayDeploymentsListRuns:List pipeline runs`,
        icon: 'list-ul',
      };
    case 'agenstra_deployments_get_run':
    case 'deployments_get_run':
      return {
        label: $localize`:@@featureChat-toolDisplayDeploymentsGetRun:Read pipeline run`,
        icon: 'rocket-takeoff',
      };
    case 'agenstra_deployments_get_run_logs':
    case 'deployments_get_run_logs':
      return {
        label: $localize`:@@featureChat-toolDisplayDeploymentsGetRunLogs:Read pipeline logs`,
        icon: 'terminal',
      };
    case 'agenstra_deployments_trigger':
    case 'deployments_trigger':
      return {
        label: $localize`:@@featureChat-toolDisplayDeploymentsTrigger:Trigger pipeline run`,
        icon: 'play-circle',
      };
    case 'agenstra_deployments_cancel_run':
    case 'deployments_cancel_run':
      return {
        label: $localize`:@@featureChat-toolDisplayDeploymentsCancelRun:Cancel pipeline run`,
        icon: 'stop-circle',
      };
    case 'agenstra_deployments_action_status':
    case 'deployments_action_status':
      return {
        label: $localize`:@@featureChat-toolDisplayDeploymentsActionStatus:CI action status`,
        icon: 'hourglass-split',
      };
    // The environment manages workflows for itself (pending until a workspace admin approves them).
    case 'agenstra_deployments_list_connections':
    case 'deployments_list_connections':
      return {
        label: $localize`:@@featureChat-toolDisplayDeploymentsListConnections:List CI/CD connections`,
        icon: 'plug',
      };
    case 'agenstra_deployments_create_workflow':
    case 'deployments_create_workflow':
      return {
        label: $localize`:@@featureChat-toolDisplayDeploymentsCreateWorkflow:Propose pipeline`,
        icon: 'plus-circle',
      };
    case 'agenstra_deployments_update_workflow':
    case 'deployments_update_workflow':
      return {
        label: $localize`:@@featureChat-toolDisplayDeploymentsUpdateWorkflow:Update pipeline`,
        icon: 'pencil-square',
      };
    case 'agenstra_deployments_delete_workflow':
    case 'deployments_delete_workflow':
      return {
        label: $localize`:@@featureChat-toolDisplayDeploymentsDeleteWorkflow:Delete pipeline`,
        icon: 'trash',
      };
    // Platform handoff tools (`agenstra_handoff_*`): tasks handed over between agents of the workspace.
    // `handoff` / `handoffresponse` are the embed kinds of create / respond.
    case 'agenstra_handoff_agents':
    case 'handoff_agents':
      return {
        label: $localize`:@@featureChat-toolDisplayHandoffAgents:List environments`,
        icon: 'people',
      };
    case 'agenstra_handoff_create':
    case 'handoff_create':
    case 'handoff':
      return {
        label: $localize`:@@featureChat-toolDisplayHandoffCreate:Hand off task`,
        icon: 'arrow-left-right',
      };
    case 'agenstra_handoff_profile_get':
    case 'handoff_profile_get':
      return {
        label: $localize`:@@featureChat-toolDisplayHandoffProfileGet:Read environment profile`,
        icon: 'person-vcard',
      };
    case 'agenstra_handoff_profile_update':
    case 'handoff_profile_update':
      return {
        label: $localize`:@@featureChat-toolDisplayHandoffProfileUpdate:Update own profile`,
        icon: 'person-gear',
      };
    case 'agenstra_handoff_get':
    case 'handoff_get':
      return {
        label: $localize`:@@featureChat-toolDisplayHandoffGet:Read handoff`,
        icon: 'arrow-repeat',
      };
    case 'agenstra_handoff_respond':
    case 'handoff_respond':
    case 'handoffresponse':
      return {
        label: $localize`:@@featureChat-toolDisplayHandoffRespond:Answer handoff`,
        icon: 'reply',
      };
    // Platform graph tools (`agenstra_graph_*`): structure, paths and prompt references of environments.
    case 'agenstra_graph_environments':
    case 'graph_environments':
      return {
        label: $localize`:@@featureChat-toolDisplayGraphEnvironments:List environment graphs`,
        icon: 'diagram-3',
      };
    case 'agenstra_graph_overview':
    case 'graph_overview':
      return {
        label: $localize`:@@featureChat-toolDisplayGraphOverview:Read graph overview`,
        icon: 'diagram-3',
      };
    case 'agenstra_graph_search':
    case 'graph_search':
      return {
        label: $localize`:@@featureChat-toolDisplayGraphSearch:Search graph`,
        icon: 'search',
      };
    case 'agenstra_graph_node':
    case 'graph_node':
      return {
        label: $localize`:@@featureChat-toolDisplayGraphNode:Read graph node`,
        icon: 'bullseye',
      };
    case 'agenstra_graph_neighbors':
    case 'graph_neighbors':
      return {
        label: $localize`:@@featureChat-toolDisplayGraphNeighbors:Read graph neighbors`,
        icon: 'share',
      };
    case 'agenstra_graph_path':
    case 'graph_path':
      return {
        label: $localize`:@@featureChat-toolDisplayGraphPath:Find graph connection`,
        icon: 'signpost-split',
      };
    case 'agenstra_graph_file':
    case 'graph_file':
      return {
        label: $localize`:@@featureChat-toolDisplayGraphFile:Read file in graph`,
        icon: 'file-earmark-code',
      };
    case 'agenstra_graph_references':
    case 'graph_references':
      return {
        label: $localize`:@@featureChat-toolDisplayGraphReferences:Read prompt references`,
        icon: 'chat-left-quote',
      };
    case 'agenstra_graph_refresh':
    case 'graph_refresh':
      return {
        label: $localize`:@@featureChat-toolDisplayGraphRefresh:Rebuild graph`,
        icon: 'arrow-repeat',
      };
    default:
      if (!name) {
        return {
          label: $localize`:@@featureChat-toolDisplayTool:Tool`,
          icon: 'wrench',
        };
      }

      return {
        label: toolNameOrKind?.trim() || name,
        icon: 'wrench',
      };
  }
}
