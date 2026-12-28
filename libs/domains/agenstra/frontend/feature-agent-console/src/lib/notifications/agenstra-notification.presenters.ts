import type {
  NotificationLink,
  ServerNotificationEvent,
} from '@forepath/shared/frontend/data-access-notification-center';
import {
  notificationNumberParam,
  notificationParam,
  type NotificationPresenter,
  type NotificationPresenterSet,
} from '@forepath/shared/frontend/feature-notification-center';

type Event = ServerNotificationEvent;

const param = notificationParam;
const link = (commands: readonly unknown[], queryParams?: NotificationLink['queryParams']): NotificationLink => ({
  commands,
  queryParams,
});
/** A workspace page (`/<page>/<clientId>`), or the page itself without a workspace. */
const workspacePage = (page: string) => (event: Event) =>
  param(event, 'clientId') ? link([`/${page}`, param(event, 'clientId')]) : link([`/${page}`]);
/** The chat of an environment, the workspace without an environment id. */
const environmentLink =
  (agentKey = 'agentId') =>
  (event: Event): NotificationLink => {
    const clientId = param(event, 'clientId');
    const agentId = param(event, agentKey);

    if (clientId && agentId) {
      return link(['/clients', clientId, 'agents', agentId]);
    }

    return clientId ? link(['/clients', clientId]) : link(['/clients']);
  };

/** " in <workspace>" when the event names one. */
function inWorkspace(event: Event): string {
  const name = param(event, 'clientName');

  return name ? $localize`:@@agenstraNotifications-inWorkspace: in ${name}:workspace:` : '';
}

/** The workspace name or a neutral fallback. */
function workspaceName(event: Event): string {
  return param(event, 'clientName') || $localize`:@@agenstraNotifications-aWorkspace:a workspace`;
}

/** Message of the default text of a module notice in the console locale. */
function defaultMessage(event: Event, locale: string): string {
  const messages = event.defaultMessage;
  const preferred = locale.toLowerCase().startsWith('de') ? messages?.de : messages?.en;
  const text = (preferred || messages?.en || messages?.de || '').trim();

  return text || $localize`:@@agenstraNotifications-providerNoticeFallback:Notice ${param(event, 'code')}:code:`;
}

/** Display names of the built-in providers (`provider.notice` sources; external providers show their key). */
const PROVIDER_LABELS: Readonly<Record<string, string>> = {
  hetzner: 'Hetzner',
  digital_ocean: 'DigitalOcean',
  vultr: 'Vultr',
  linode: 'Akamai (Linode)',
  aws: 'AWS',
  azure: 'Azure',
  dataforest: 'dataforest',
  atlassian: 'Atlassian',
};
const isolationUnavailable: NotificationPresenter = {
  title: $localize`:@@agenstraNotifications-isolationUnavailableTitle:Isolation unavailable`,
  message: (event) =>
    $localize`:@@agenstraNotifications-isolationUnavailableMessage:The ${param(event, 'level')}:level: isolation is no longer available on the host of ${workspaceName(event)}:workspace:. New environments of that level cannot start.`,
  link: (event) => (param(event, 'clientId') ? link(['/clients', param(event, 'clientId')]) : link(['/clients'])),
};
/** Recovery of {@link isolationUnavailable} (only sent when an "unavailable" notification was open). */
const isolationAvailable: NotificationPresenter = {
  title: $localize`:@@agenstraNotifications-isolationAvailableTitle:Isolation available again`,
  message: (event) =>
    $localize`:@@agenstraNotifications-isolationAvailableMessage:The ${param(event, 'level')}:level: isolation is available again on the host of ${workspaceName(event)}:workspace:.`,
  link: (event) => (param(event, 'clientId') ? link(['/clients', param(event, 'clientId')]) : link(['/clients'])),
};

/**
 * Presenters of the Agenstra server events (see `AGENSTRA_IN_APP_NOTIFICATION_RULES` in the agent controller). All
 * texts are rendered as plain text; links are internal console routes.
 */
export function agenstraNotificationPresenters(): NotificationPresenterSet {
  return {
    sources: PROVIDER_LABELS,
    types: {
      'chat_plan.executed': {
        title: $localize`:@@agenstraNotifications-planExecutedTitle:Plan executed`,
        message: (event) =>
          $localize`:@@agenstraNotifications-planExecutedMessage:Your plan was executed${inWorkspace(event)}:workspace:.`,
        link: environmentLink(),
      },
      'chat_plan.failed': {
        title: $localize`:@@agenstraNotifications-planFailedTitle:Plan failed`,
        message: (event) =>
          $localize`:@@agenstraNotifications-planFailedMessage:Your plan could not be completed${inWorkspace(event)}:workspace:.`,
        link: environmentLink(),
      },
      'deployment_run.completed': {
        title: (event) => {
          switch (param(event, 'conclusion')) {
            case 'success':
              return $localize`:@@agenstraNotifications-deploymentSucceededTitle:Pipeline run succeeded`;
            case 'failure':
            case 'timed_out':
              return $localize`:@@agenstraNotifications-deploymentFailedTitle:Pipeline run failed`;
            case 'cancelled':
              return $localize`:@@agenstraNotifications-deploymentCancelledTitle:Pipeline run cancelled`;
            default:
              return $localize`:@@agenstraNotifications-deploymentCompletedTitle:Pipeline run finished`;
          }
        },
        message: (event) =>
          $localize`:@@agenstraNotifications-deploymentCompletedMessage:${param(event, 'workflowName') || param(event, 'workflowId')}:workflow:${inWorkspace(event)}:workspace: finished (${param(event, 'conclusion') || param(event, 'status')}:conclusion:).`,
        link: workspacePage('pipelines'),
      },
      'agent_task_run.completed': {
        title: (event) =>
          param(event, 'status') === 'failed'
            ? $localize`:@@agenstraNotifications-taskRunFailedTitle:Scheduled task failed`
            : $localize`:@@agenstraNotifications-taskRunSucceededTitle:Task run finished`,
        message: (event) =>
          param(event, 'status') === 'failed'
            ? $localize`:@@agenstraNotifications-taskRunFailedMessage:A task run failed${inWorkspace(event)}:workspace:.`
            : $localize`:@@agenstraNotifications-taskRunSucceededMessage:A task run finished successfully${inWorkspace(event)}:workspace:.`,
        link: workspacePage('tasks'),
      },
      'ticket_automation_run.completed': {
        title: (event) => {
          switch (param(event, 'status')) {
            case 'succeeded':
              return $localize`:@@agenstraNotifications-automationSucceededTitle:Ticket automation succeeded`;
            case 'failed':
            case 'timed_out':
              return $localize`:@@agenstraNotifications-automationFailedTitle:Ticket automation failed`;
            case 'escalated':
              return $localize`:@@agenstraNotifications-automationEscalatedTitle:Ticket automation needs attention`;
            default:
              return $localize`:@@agenstraNotifications-automationEndedTitle:Ticket automation ended`;
          }
        },
        message: (event) =>
          $localize`:@@agenstraNotifications-automationMessage:An automation run on a ticket ended${inWorkspace(event)}:workspace: (${param(event, 'status')}:status:).`,
        link: (event) =>
          param(event, 'clientId')
            ? link(
                ['/tickets', param(event, 'clientId')],
                param(event, 'ticketId') ? { openTicketId: param(event, 'ticketId') } : undefined,
              )
            : link(['/tickets']),
      },
      'agent_handoff.delivery_failed': {
        title: $localize`:@@agenstraNotifications-handoffDeliveryFailedTitle:Handoff answer not delivered`,
        message: (event) =>
          $localize`:@@agenstraNotifications-handoffDeliveryFailedMessage:The answer of a handed-off task could not be delivered to the requesting environment${inWorkspace(event)}:workspace:.`,
        link: environmentLink('sourceAgentId'),
      },
      'egress.blocked': {
        title: $localize`:@@agenstraNotifications-egressBlockedTitle:Outbound request blocked`,
        message: (event) =>
          param(event, 'host')
            ? $localize`:@@agenstraNotifications-egressBlockedHostMessage:An environment tried to reach ${param(event, 'host')}:host:${inWorkspace(event)}:workspace:; the egress policy blocked it (${notificationNumberParam(event, 'count')}:count:x).`
            : $localize`:@@agenstraNotifications-egressBlockedMessage:The egress policy blocked outbound requests of an environment${inWorkspace(event)}:workspace:.`,
        link: environmentLink(),
      },
      'egress.guard_failed': {
        title: $localize`:@@agenstraNotifications-egressGuardFailedTitle:Egress guard failed`,
        message: (event) =>
          $localize`:@@agenstraNotifications-egressGuardFailedMessage:The egress guard of an environment${inWorkspace(event)}:workspace: failed; outbound traffic may not be controlled.`,
        link: environmentLink(),
      },
      'egress.policy_failed': {
        title: $localize`:@@agenstraNotifications-egressPolicyFailedTitle:Egress policy not applied`,
        message: (event) =>
          $localize`:@@agenstraNotifications-egressPolicyFailedMessage:The egress policy could not be applied to an environment${inWorkspace(event)}:workspace:.`,
        link: environmentLink(),
      },
      'egress.policy_applied': {
        title: $localize`:@@agenstraNotifications-egressPolicyAppliedTitle:Egress policy applied again`,
        message: (event) =>
          $localize`:@@agenstraNotifications-egressPolicyAppliedMessage:The egress policy was applied to the environment${inWorkspace(event)}:workspace: again.`,
        link: environmentLink(),
      },
      'isolation.sandbox_unavailable': isolationUnavailable,
      'isolation.sandbox_kvm_unavailable': isolationUnavailable,
      'isolation.microvm_unavailable': isolationUnavailable,
      'isolation.sandbox_available': isolationAvailable,
      'isolation.sandbox_kvm_available': isolationAvailable,
      'isolation.microvm_available': isolationAvailable,
      'isolation.baseline_failed': {
        title: $localize`:@@agenstraNotifications-isolationBaselineFailedTitle:Workspace isolation failed`,
        message: (event) =>
          $localize`:@@agenstraNotifications-isolationBaselineFailedMessage:The standard container isolation is not ready on the host of ${workspaceName(event)}:workspace:; new environments cannot start safely.`,
        link: (event) => (param(event, 'clientId') ? link(['/clients', param(event, 'clientId')]) : link(['/clients'])),
      },
      'agent.sandbox_creation_failed': {
        title: $localize`:@@agenstraNotifications-sandboxCreationFailedTitle:Environment not created`,
        message: (event) =>
          $localize`:@@agenstraNotifications-sandboxCreationFailedMessage:The isolated environment ${param(event, 'agentName')}:name: could not be created${inWorkspace(event)}:workspace:.`,
        link: (event) => (param(event, 'clientId') ? link(['/clients', param(event, 'clientId')]) : link(['/clients'])),
      },
      'agent.session_failed': {
        title: $localize`:@@agenstraNotifications-sessionFailedTitle:Agent session failed`,
        message: (event) =>
          $localize`:@@agenstraNotifications-sessionFailedMessage:The agent session of an environment failed${inWorkspace(event)}:workspace:.`,
        link: environmentLink(),
      },
      'agent_config.sync_failed': {
        title: $localize`:@@agenstraNotifications-configSyncFailedTitle:Configuration not applied`,
        message: (event) =>
          $localize`:@@agenstraNotifications-configSyncFailedMessage:The agent configuration could not be applied to an environment${inWorkspace(event)}:workspace:.`,
        link: environmentLink(),
      },
      'client.deprovision_failed': {
        title: $localize`:@@agenstraNotifications-deprovisionFailedTitle:Server not deleted`,
        message: (event) =>
          $localize`:@@agenstraNotifications-deprovisionFailedMessage:The server ${param(event, 'serverId')}:server: of a deleted workspace could not be deleted at ${param(event, 'providerType')}:provider:. Remove it there to stop costs.`,
        link: () => link(['/clients']),
      },
      'graph.build_failed': {
        title: $localize`:@@agenstraNotifications-graphBuildFailedTitle:Graph not updated`,
        message: (event) =>
          $localize`:@@agenstraNotifications-graphBuildFailedMessage:The graph of ${workspaceName(event)}:workspace: could not be built; the previous graph stays available.`,
        link: workspacePage('graphs'),
      },
      'import_config.run_failed': {
        title: $localize`:@@agenstraNotifications-importFailedTitle:Import failed`,
        message: (event) =>
          $localize`:@@agenstraNotifications-importFailedMessage:An import from ${param(event, 'provider')}:provider:${inWorkspace(event)}:workspace: failed.`,
        link: () => link(['/connections', 'atlassian']),
      },
      'import_config.run_completed': {
        title: $localize`:@@agenstraNotifications-importRecoveredTitle:Import working again`,
        message: (event) =>
          $localize`:@@agenstraNotifications-importRecoveredMessage:The import from ${param(event, 'provider')}:provider:${inWorkspace(event)}:workspace: completed again.`,
        link: () => link(['/connections', 'atlassian']),
      },
      'connection.test_failed': {
        title: $localize`:@@agenstraNotifications-connectionTestFailedTitle:Connection test failed`,
        message: (event) =>
          $localize`:@@agenstraNotifications-connectionTestFailedMessage:The connection to ${param(event, 'provider')}:provider: could not be verified.`,
        link: (event) =>
          param(event, 'kind') === 'atlassian'
            ? link(['/connections', 'atlassian'])
            : link(['/connections', 'deployments']),
      },
      'provider.notice': {
        title: (event) => {
          const key = param(event, 'providerKey') || event.source;

          return PROVIDER_LABELS[key] ?? key;
        },
        message: (event, format) => defaultMessage(event, format.locale),
        link: (event) => (param(event, 'clientId') ? link(['/clients', param(event, 'clientId')]) : null),
      },
    },
  };
}
