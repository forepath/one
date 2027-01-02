import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function interconnectEventTexts(): WebhookEventTexts {
  return {
    'interconnect_network.created': {
      label: $localize`:@@webhookEvent-interconnect_network-created-label:Interconnect network created`,
      description: $localize`:@@webhookEvent-interconnect_network-created-description:Sent when a customer creates a private Interconnect network.`,
    },
    'interconnect_network.updated': {
      label: $localize`:@@webhookEvent-interconnect_network-updated-label:Interconnect network updated`,
      description: $localize`:@@webhookEvent-interconnect_network-updated-description:Sent when the name, defaults or routing of an Interconnect network are changed.`,
    },
    'interconnect_network.deleted': {
      label: $localize`:@@webhookEvent-interconnect_network-deleted-label:Interconnect network deleted`,
      description: $localize`:@@webhookEvent-interconnect_network-deleted-description:Sent when an Interconnect network is deleted together with its members and links.`,
    },
    'interconnect_member.joined': {
      label: $localize`:@@webhookEvent-interconnect_member-joined-label:Interconnect member joined`,
      description: $localize`:@@webhookEvent-interconnect_member-joined-description:Sent when a server finished joining an Interconnect network or an external device was added.`,
    },
    'interconnect_member.left': {
      label: $localize`:@@webhookEvent-interconnect_member-left-label:Interconnect member left`,
      description: $localize`:@@webhookEvent-interconnect_member-left-description:Sent when a server or external device left an Interconnect network.`,
    },
    'interconnect_member.failed': {
      label: $localize`:@@webhookEvent-interconnect_member-failed-label:Interconnect member failed`,
      description: $localize`:@@webhookEvent-interconnect_member-failed-description:Sent when a server could not join its Interconnect network.`,
    },
    'interconnect_link.up': {
      label: $localize`:@@webhookEvent-interconnect_link-up-label:Interconnect link up`,
      description: $localize`:@@webhookEvent-interconnect_link-up-description:Sent when a link between two members of an Interconnect network comes up.`,
    },
    'interconnect_link.down': {
      label: $localize`:@@webhookEvent-interconnect_link-down-label:Interconnect link down`,
      description: $localize`:@@webhookEvent-interconnect_link-down-description:Sent when a link between two members of an Interconnect network goes down.`,
    },
    'interconnect_peering.requested': {
      label: $localize`:@@webhookEvent-interconnect_peering-requested-label:Interconnect peering requested`,
      description: $localize`:@@webhookEvent-interconnect_peering-requested-description:Sent when a peering invitation is created for an Interconnect network.`,
    },
    'interconnect_peering.accepted': {
      label: $localize`:@@webhookEvent-interconnect_peering-accepted-label:Interconnect peering accepted`,
      description: $localize`:@@webhookEvent-interconnect_peering-accepted-description:Sent to both network owners when a peering invitation is accepted.`,
    },
    'interconnect_peering.revoked': {
      label: $localize`:@@webhookEvent-interconnect_peering-revoked-label:Interconnect peering revoked`,
      description: $localize`:@@webhookEvent-interconnect_peering-revoked-description:Sent to both network owners when a peering is revoked.`,
    },
  };
}
