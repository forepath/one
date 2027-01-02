import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function workspacesEventTexts(): WebhookEventTexts {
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
  };
}
