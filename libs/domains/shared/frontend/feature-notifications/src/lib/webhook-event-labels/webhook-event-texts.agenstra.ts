import type { WebhookEventText } from './webhook-event-text.types';

/** Agenstra webhook event texts. Built lazily by the caller so `$localize` runs after translations load. */
export function agenstraWebhookEventTexts(): Record<string, WebhookEventText> {
  return {
    'client.created': {
      label: $localize`:@@webhookEvent-client-created-label:Workspace created`,
      description: $localize`:@@webhookEvent-client-created-description:A workspace was registered.`,
    },
    'client.updated': {
      label: $localize`:@@webhookEvent-client-updated-label:Workspace updated`,
      description: $localize`:@@webhookEvent-client-updated-description:The name, description or connection settings of a workspace were changed.`,
    },
    'client.deleted': {
      label: $localize`:@@webhookEvent-client-deleted-label:Workspace deleted`,
      description: $localize`:@@webhookEvent-client-deleted-description:A workspace was removed.`,
    },
    'client.deprovision_failed': {
      label: $localize`:@@webhookEvent-client-deprovision_failed-label:Workspace deprovisioning failed`,
      description: $localize`:@@webhookEvent-client-deprovision_failed-description:The provisioned server of a deleted workspace could not be removed at its provider.`,
    },
    'ticket.created': {
      label: $localize`:@@webhookEvent-ticket-created-label:Ticket created`,
      description: $localize`:@@webhookEvent-ticket-created-description:A ticket was created in a workspace.`,
    },
    'ticket.updated': {
      label: $localize`:@@webhookEvent-ticket-updated-label:Ticket updated`,
      description: $localize`:@@webhookEvent-ticket-updated-description:A ticket was changed, for example its status, priority or content, or it moved to another workspace.`,
    },
    'ticket.deleted': {
      label: $localize`:@@webhookEvent-ticket-deleted-label:Ticket deleted`,
      description: $localize`:@@webhookEvent-ticket-deleted-description:A ticket was deleted from a workspace.`,
    },
    'ticket.comment.created': {
      label: $localize`:@@webhookEvent-ticket-comment-created-label:Ticket comment created`,
      description: $localize`:@@webhookEvent-ticket-comment-created-description:A comment was added to a ticket.`,
    },
    'deployment_workflow.created': {
      label: $localize`:@@webhookEvent-deployment_workflow-created-label:Deployment workflow created`,
      description: $localize`:@@webhookEvent-deployment_workflow-created-description:A deployment workflow was added to a workspace.`,
    },
    'deployment_workflow.updated': {
      label: $localize`:@@webhookEvent-deployment_workflow-updated-label:Deployment workflow updated`,
      description: $localize`:@@webhookEvent-deployment_workflow-updated-description:A deployment workflow was changed, for example proposed by an agent or approved.`,
    },
    'deployment_workflow.deleted': {
      label: $localize`:@@webhookEvent-deployment_workflow-deleted-label:Deployment workflow deleted`,
      description: $localize`:@@webhookEvent-deployment_workflow-deleted-description:A deployment workflow was removed from a workspace.`,
    },
    'deployment_run.created': {
      label: $localize`:@@webhookEvent-deployment_run-created-label:Deployment run started`,
      description: $localize`:@@webhookEvent-deployment_run-created-description:A deployment run was triggered from the console or by an agent.`,
    },
    'deployment_run.completed': {
      label: $localize`:@@webhookEvent-deployment_run-completed-label:Deployment run completed`,
      description: $localize`:@@webhookEvent-deployment_run-completed-description:A recorded deployment run finished; the outcome is in its status.`,
    },
    'agent_task.created': {
      label: $localize`:@@webhookEvent-agent_task-created-label:Agent task created`,
      description: $localize`:@@webhookEvent-agent_task-created-description:A scheduled agent task was created.`,
    },
    'agent_task.updated': {
      label: $localize`:@@webhookEvent-agent_task-updated-label:Agent task updated`,
      description: $localize`:@@webhookEvent-agent_task-updated-description:A scheduled agent task was changed or approved.`,
    },
    'agent_task.deleted': {
      label: $localize`:@@webhookEvent-agent_task-deleted-label:Agent task deleted`,
      description: $localize`:@@webhookEvent-agent_task-deleted-description:A scheduled agent task was deleted.`,
    },
    'agent_task_run.created': {
      label: $localize`:@@webhookEvent-agent_task_run-created-label:Agent task run started`,
      description: $localize`:@@webhookEvent-agent_task_run-created-description:A run of a scheduled agent task started.`,
    },
    'agent_task_run.completed': {
      label: $localize`:@@webhookEvent-agent_task_run-completed-label:Agent task run completed`,
      description: $localize`:@@webhookEvent-agent_task_run-completed-description:A run of a scheduled agent task ended; the outcome is in its status.`,
    },
    'agent_handoff.created': {
      label: $localize`:@@webhookEvent-agent_handoff-created-label:Agent handoff created`,
      description: $localize`:@@webhookEvent-agent_handoff-created-description:An agent handed work over to another agent.`,
    },
    'agent_handoff.completed': {
      label: $localize`:@@webhookEvent-agent_handoff-completed-label:Agent handoff completed`,
      description: $localize`:@@webhookEvent-agent_handoff-completed-description:The target agent of a handoff answered or the handoff failed; the outcome is in its status.`,
    },
    'agent_handoff.delivery_failed': {
      label: $localize`:@@webhookEvent-agent_handoff-delivery_failed-label:Agent handoff delivery failed`,
      description: $localize`:@@webhookEvent-agent_handoff-delivery_failed-description:The response of a handoff could not be delivered back to the requesting agent.`,
    },
    'ticket_automation_run.created': {
      label: $localize`:@@webhookEvent-ticket_automation_run-created-label:Ticket automation run started`,
      description: $localize`:@@webhookEvent-ticket_automation_run-created-description:An autonomous agent run on a ticket started.`,
    },
    'ticket_automation_run.completed': {
      label: $localize`:@@webhookEvent-ticket_automation_run-completed-label:Ticket automation run completed`,
      description: $localize`:@@webhookEvent-ticket_automation_run-completed-description:An autonomous agent run on a ticket ended; the outcome is in its status.`,
    },
    'attachment.created': {
      label: $localize`:@@webhookEvent-attachment-created-label:Attachment added`,
      description: $localize`:@@webhookEvent-attachment-created-description:A file was attached to a ticket or chat.`,
    },
    'attachment.deleted': {
      label: $localize`:@@webhookEvent-attachment-deleted-label:Attachment removed`,
      description: $localize`:@@webhookEvent-attachment-deleted-description:An attachment was removed from a ticket or chat.`,
    },
    'knowledge_node.created': {
      label: $localize`:@@webhookEvent-knowledge_node-created-label:Knowledge page created`,
      description: $localize`:@@webhookEvent-knowledge_node-created-description:A knowledge page or folder was created in a workspace.`,
    },
    'knowledge_node.updated': {
      label: $localize`:@@webhookEvent-knowledge_node-updated-label:Knowledge page updated`,
      description: $localize`:@@webhookEvent-knowledge_node-updated-description:A knowledge page or folder was changed or moved.`,
    },
    'knowledge_node.deleted': {
      label: $localize`:@@webhookEvent-knowledge_node-deleted-label:Knowledge page deleted`,
      description: $localize`:@@webhookEvent-knowledge_node-deleted-description:A knowledge page or folder was deleted.`,
    },
    'knowledge_relation.created': {
      label: $localize`:@@webhookEvent-knowledge_relation-created-label:Knowledge relation created`,
      description: $localize`:@@webhookEvent-knowledge_relation-created-description:A knowledge page or ticket was linked to a page, folder or ticket.`,
    },
    'knowledge_relation.deleted': {
      label: $localize`:@@webhookEvent-knowledge_relation-deleted-label:Knowledge relation deleted`,
      description: $localize`:@@webhookEvent-knowledge_relation-deleted-description:A link between a knowledge page or ticket and a page, folder or ticket was removed.`,
    },
    'chat_message.created': {
      label: $localize`:@@webhookEvent-chat_message-created-label:Chat message sent`,
      description: $localize`:@@webhookEvent-chat_message-created-description:A message was sent to an agent or an agent replied in a chat.`,
    },
    'agent.created': {
      label: $localize`:@@webhookEvent-agent-created-label:Agent created`,
      description: $localize`:@@webhookEvent-agent-created-description:An agent was created in a workspace.`,
    },
    'agent.updated': {
      label: $localize`:@@webhookEvent-agent-updated-label:Agent updated`,
      description: $localize`:@@webhookEvent-agent-updated-description:The settings of an agent were changed.`,
    },
    'agent.deleted': {
      label: $localize`:@@webhookEvent-agent-deleted-label:Agent deleted`,
      description: $localize`:@@webhookEvent-agent-deleted-description:An agent was deleted from a workspace.`,
    },
    'agent.started': {
      label: $localize`:@@webhookEvent-agent-started-label:Agent started`,
      description: $localize`:@@webhookEvent-agent-started-description:The environment of an agent was started.`,
    },
    'agent.stopped': {
      label: $localize`:@@webhookEvent-agent-stopped-label:Agent stopped`,
      description: $localize`:@@webhookEvent-agent-stopped-description:The environment of an agent was stopped.`,
    },
    'agent.restarted': {
      label: $localize`:@@webhookEvent-agent-restarted-label:Agent restarted`,
      description: $localize`:@@webhookEvent-agent-restarted-description:The environment of an agent was restarted.`,
    },
    'agent.autonomy_updated': {
      label: $localize`:@@webhookEvent-agent-autonomy_updated-label:Agent autonomy updated`,
      description: $localize`:@@webhookEvent-agent-autonomy_updated-description:The autonomy settings of an agent were changed.`,
    },
    'agent.session_failed': {
      label: $localize`:@@webhookEvent-agent-session_failed-label:Agent session failed`,
      description: $localize`:@@webhookEvent-agent-session_failed-description:An agent session could not be started or broke off with an error.`,
    },
    'agent.permission_denied': {
      label: $localize`:@@webhookEvent-agent-permission_denied-label:Agent permission denied`,
      description: $localize`:@@webhookEvent-agent-permission_denied-description:An agent was denied an action it tried to perform.`,
    },
    'agent.chat_failed': {
      label: $localize`:@@webhookEvent-agent-chat_failed-label:Agent chat failed`,
      description: $localize`:@@webhookEvent-agent-chat_failed-description:An agent could not process a chat message because of an error.`,
    },
    'message_filter.triggered': {
      label: $localize`:@@webhookEvent-message_filter-triggered-label:Message filter triggered`,
      description: $localize`:@@webhookEvent-message_filter-triggered-description:A message filter rule flagged or blocked a message to or from an agent.`,
    },
    'agent_config.updated': {
      label: $localize`:@@webhookEvent-agent_config-updated-label:Agent configuration updated`,
      description: $localize`:@@webhookEvent-agent_config-updated-description:A layer of the agent configuration was saved, globally or for a workspace.`,
    },
    'agent_config.sync_failed': {
      label: $localize`:@@webhookEvent-agent_config-sync_failed-label:Agent configuration sync failed`,
      description: $localize`:@@webhookEvent-agent_config-sync_failed-description:The agent configuration could not be applied to an agent.`,
    },
    'egress.blocked': {
      label: $localize`:@@webhookEvent-egress-blocked-label:Egress request blocked`,
      description: $localize`:@@webhookEvent-egress-blocked-description:The egress policy blocked an outbound request of an agent.`,
    },
    'egress.observed': {
      label: $localize`:@@webhookEvent-egress-observed-label:Egress request observed`,
      description: $localize`:@@webhookEvent-egress-observed-description:An observe-only egress policy let an outbound request pass that enforcement would block.`,
    },
    'egress.guard_failed': {
      label: $localize`:@@webhookEvent-egress-guard_failed-label:Egress guard failed`,
      description: $localize`:@@webhookEvent-egress-guard_failed-description:The egress guard of an agent reported an error.`,
    },
    'egress.policy_applied': {
      label: $localize`:@@webhookEvent-egress-policy_applied-label:Egress policy applied`,
      description: $localize`:@@webhookEvent-egress-policy_applied-description:An egress policy was applied to an agent.`,
    },
    'egress.policy_failed': {
      label: $localize`:@@webhookEvent-egress-policy_failed-label:Egress policy failed`,
      description: $localize`:@@webhookEvent-egress-policy_failed-description:An egress policy could not be applied to an agent.`,
    },
    'isolation.sandbox_available': {
      label: $localize`:@@webhookEvent-isolation-sandbox_available-label:Sandbox isolation available`,
      description: $localize`:@@webhookEvent-isolation-sandbox_available-description:The workspace host can now run agents in a gVisor sandbox.`,
    },
    'isolation.sandbox_unavailable': {
      label: $localize`:@@webhookEvent-isolation-sandbox_unavailable-label:Sandbox isolation unavailable`,
      description: $localize`:@@webhookEvent-isolation-sandbox_unavailable-description:The workspace host can no longer run agents in a gVisor sandbox.`,
    },
    'isolation.sandbox_kvm_available': {
      label: $localize`:@@webhookEvent-isolation-sandbox_kvm_available-label:KVM sandbox isolation available`,
      description: $localize`:@@webhookEvent-isolation-sandbox_kvm_available-description:The workspace host can now run agents in a gVisor sandbox on KVM.`,
    },
    'isolation.sandbox_kvm_unavailable': {
      label: $localize`:@@webhookEvent-isolation-sandbox_kvm_unavailable-label:KVM sandbox isolation unavailable`,
      description: $localize`:@@webhookEvent-isolation-sandbox_kvm_unavailable-description:The workspace host can no longer run agents in a gVisor sandbox on KVM.`,
    },
    'isolation.microvm_available': {
      label: $localize`:@@webhookEvent-isolation-microvm_available-label:MicroVM isolation available`,
      description: $localize`:@@webhookEvent-isolation-microvm_available-description:The workspace host can now run agents in a MicroVM.`,
    },
    'isolation.microvm_unavailable': {
      label: $localize`:@@webhookEvent-isolation-microvm_unavailable-label:MicroVM isolation unavailable`,
      description: $localize`:@@webhookEvent-isolation-microvm_unavailable-description:The workspace host can no longer run agents in a MicroVM.`,
    },
    'isolation.baseline_failed': {
      label: $localize`:@@webhookEvent-isolation-baseline_failed-label:Standard isolation unavailable`,
      description: $localize`:@@webhookEvent-isolation-baseline_failed-description:The workspace host is no longer ready to run agents with standard Docker isolation.`,
    },
    'agent.isolation_overridden': {
      label: $localize`:@@webhookEvent-agent-isolation_overridden-label:Agent isolation overridden`,
      description: $localize`:@@webhookEvent-agent-isolation_overridden-description:An agent was set to an isolation level other than the automatically selected one.`,
    },
    'agent.sandbox_creation_failed': {
      label: $localize`:@@webhookEvent-agent-sandbox_creation_failed-label:Agent sandbox creation failed`,
      description: $localize`:@@webhookEvent-agent-sandbox_creation_failed-description:The sandbox or MicroVM environment of an agent could not be created.`,
    },
    'environment_variable.created': {
      label: $localize`:@@webhookEvent-environment_variable-created-label:Environment variable created`,
      description: $localize`:@@webhookEvent-environment_variable-created-description:An environment variable was added to an agent.`,
    },
    'environment_variable.updated': {
      label: $localize`:@@webhookEvent-environment_variable-updated-label:Environment variable updated`,
      description: $localize`:@@webhookEvent-environment_variable-updated-description:An environment variable of an agent was changed.`,
    },
    'environment_variable.deleted': {
      label: $localize`:@@webhookEvent-environment_variable-deleted-label:Environment variable deleted`,
      description: $localize`:@@webhookEvent-environment_variable-deleted-description:An environment variable was removed from an agent.`,
    },
    'chat_session.created': {
      label: $localize`:@@webhookEvent-chat_session-created-label:Chat created`,
      description: $localize`:@@webhookEvent-chat_session-created-description:A new chat with an agent was started.`,
    },
    'chat_session.updated': {
      label: $localize`:@@webhookEvent-chat_session-updated-label:Chat updated`,
      description: $localize`:@@webhookEvent-chat_session-updated-description:A chat with an agent was changed, for example renamed.`,
    },
    'chat_session.deleted': {
      label: $localize`:@@webhookEvent-chat_session-deleted-label:Chat deleted`,
      description: $localize`:@@webhookEvent-chat_session-deleted-description:A chat with an agent was deleted.`,
    },
    'client_user.created': {
      label: $localize`:@@webhookEvent-client_user-created-label:Workspace member added`,
      description: $localize`:@@webhookEvent-client_user-created-description:A user was added as a member of a workspace.`,
    },
    'client_user.deleted': {
      label: $localize`:@@webhookEvent-client_user-deleted-label:Workspace member removed`,
      description: $localize`:@@webhookEvent-client_user-deleted-description:A user was removed from the members of a workspace.`,
    },
    'connection.created': {
      label: $localize`:@@webhookEvent-connection-created-label:Connection created`,
      description: $localize`:@@webhookEvent-connection-created-description:An Atlassian site connection was added for all workspaces.`,
    },
    'connection.updated': {
      label: $localize`:@@webhookEvent-connection-updated-label:Connection updated`,
      description: $localize`:@@webhookEvent-connection-updated-description:An Atlassian site connection was changed.`,
    },
    'connection.deleted': {
      label: $localize`:@@webhookEvent-connection-deleted-label:Connection deleted`,
      description: $localize`:@@webhookEvent-connection-deleted-description:An Atlassian site connection was deleted.`,
    },
    'connection.test_failed': {
      label: $localize`:@@webhookEvent-connection-test_failed-label:Connection test failed`,
      description: $localize`:@@webhookEvent-connection-test_failed-description:Testing an Atlassian site connection failed.`,
    },
    'import_config.created': {
      label: $localize`:@@webhookEvent-import_config-created-label:Import configuration created`,
      description: $localize`:@@webhookEvent-import_config-created-description:An Atlassian import configuration was added to a workspace.`,
    },
    'import_config.updated': {
      label: $localize`:@@webhookEvent-import_config-updated-label:Import configuration updated`,
      description: $localize`:@@webhookEvent-import_config-updated-description:An Atlassian import configuration was changed.`,
    },
    'import_config.deleted': {
      label: $localize`:@@webhookEvent-import_config-deleted-label:Import configuration deleted`,
      description: $localize`:@@webhookEvent-import_config-deleted-description:An Atlassian import configuration was deleted.`,
    },
    'import_config.run_completed': {
      label: $localize`:@@webhookEvent-import_config-run_completed-label:Import run completed`,
      description: $localize`:@@webhookEvent-import_config-run_completed-description:An import run of an Atlassian import configuration finished successfully.`,
    },
    'import_config.run_failed': {
      label: $localize`:@@webhookEvent-import_config-run_failed-label:Import run failed`,
      description: $localize`:@@webhookEvent-import_config-run_failed-description:An import run of an Atlassian import configuration failed.`,
    },
    'chat_plan.created': {
      label: $localize`:@@webhookEvent-chat_plan-created-label:Chat plan created`,
      description: $localize`:@@webhookEvent-chat_plan-created-description:A plan was created in a chat with an agent.`,
    },
    'chat_plan.updated': {
      label: $localize`:@@webhookEvent-chat_plan-updated-label:Chat plan updated`,
      description: $localize`:@@webhookEvent-chat_plan-updated-description:A plan in a chat was changed, for example refined or its phase advanced.`,
    },
    'chat_plan.executed': {
      label: $localize`:@@webhookEvent-chat_plan-executed-label:Chat plan executed`,
      description: $localize`:@@webhookEvent-chat_plan-executed-description:An agent finished executing a plan from a chat.`,
    },
    'chat_plan.failed': {
      label: $localize`:@@webhookEvent-chat_plan-failed-label:Chat plan failed`,
      description: $localize`:@@webhookEvent-chat_plan-failed-description:Creating or executing a plan in a chat failed.`,
    },
    'chat_plan.canceled': {
      label: $localize`:@@webhookEvent-chat_plan-canceled-label:Chat plan canceled`,
      description: $localize`:@@webhookEvent-chat_plan-canceled-description:A plan in a chat was stopped before it finished.`,
    },
    'graph.build_failed': {
      label: $localize`:@@webhookEvent-graph-build_failed-label:Workspace graph build failed`,
      description: $localize`:@@webhookEvent-graph-build_failed-description:The graph of a workspace could not be built; the previous graph stays available.`,
    },
    'setting.updated': {
      label: $localize`:@@webhookEvent-setting-updated-label:Setting updated`,
      description: $localize`:@@webhookEvent-setting-updated-description:An instance setting or a workspace override of a setting was saved.`,
    },
    'setting.deleted': {
      label: $localize`:@@webhookEvent-setting-deleted-label:Setting reset`,
      description: $localize`:@@webhookEvent-setting-deleted-description:An instance setting or a workspace override of a setting was reset to its default.`,
    },
    'provider.notice': {
      label: $localize`:@@webhookEvent-provider-notice-label:Provider notice`,
      description: $localize`:@@webhookEvent-provider-notice-description:A provisioning or import provider reported a notice, for example a quota that is running low.`,
    },
    'provider.notice_resolved': {
      label: $localize`:@@webhookEvent-provider-notice_resolved-label:Provider notice resolved`,
      description: $localize`:@@webhookEvent-provider-notice_resolved-description:A provisioning or import provider reported that the cause of an earlier warning or error notice cleared.`,
    },
  };
}
