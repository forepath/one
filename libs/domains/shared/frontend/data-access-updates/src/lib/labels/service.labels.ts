import type { ServiceState } from '../types/updates.types';

/** Name, colour and icon of a state, in the shape the tables and badges use. */
export interface ServiceStateLabel {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
  icon: string;
}

/** `agent_manager` becomes `Agent Manager`, for names that nobody has translated. */
export function humanizeIdentifier(value: string): string {
  const normalized = value.trim().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');

  return normalized ? normalized.replace(/\b\w/g, (char) => char.toUpperCase()) : value;
}

export function serviceNameLabel(serviceName: string): string {
  switch (serviceName.trim().toLowerCase()) {
    case 'billing-manager':
      return $localize`:@@featureUpdates-serviceBillingManager:Billing manager`;
    case 'agent-controller':
      return $localize`:@@featureUpdates-serviceAgentController:Agent controller`;
    case 'agent-manager':
      return $localize`:@@featureUpdates-serviceAgentManager:Agent manager`;
    case 'node-agents':
      return $localize`:@@featureUpdates-serviceNodeAgents:Node agents`;
    default:
      return humanizeIdentifier(serviceName);
  }
}

export function serviceRoleLabel(role: string): string {
  switch (role.trim().toLowerCase()) {
    case 'api':
      return $localize`:@@featureUpdates-roleApi:API`;
    case 'worker':
      return $localize`:@@featureUpdates-roleWorker:Worker`;
    case 'scheduler':
      return $localize`:@@featureUpdates-roleScheduler:Scheduler`;
    case 'all':
      return $localize`:@@featureUpdates-roleAll:All`;
    default:
      return humanizeIdentifier(role);
  }
}

export function serviceStateLabel(state: ServiceState | undefined): ServiceStateLabel {
  switch (state) {
    case 'online':
      return { label: $localize`:@@featureUpdates-stateOnline:Online`, tone: 'success', icon: 'check-circle' };
    case 'limited':
      return {
        label: $localize`:@@featureUpdates-stateLimited:Limited`,
        tone: 'warning',
        icon: 'exclamation-triangle',
      };
    case 'unreachable':
      return { label: $localize`:@@featureUpdates-stateUnreachable:Not reachable`, tone: 'danger', icon: 'x-circle' };
    default:
      return { label: $localize`:@@featureUpdates-statusUnknown:Unknown`, tone: 'neutral', icon: 'question-circle' };
  }
}
