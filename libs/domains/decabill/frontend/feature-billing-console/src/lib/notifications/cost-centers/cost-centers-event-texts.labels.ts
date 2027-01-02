import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function costCentersEventTexts(): WebhookEventTexts {
  return {
    'cost_center.allocation.booked': {
      label: $localize`:@@webhookEvent-cost_center-allocation-booked-label:Cost allocation booked`,
      description: $localize`:@@webhookEvent-cost_center-allocation-booked-description:An allocation run distributed costs to cost centers using an allocation key.`,
    },
    'cost_center.allocation.reversed': {
      label: $localize`:@@webhookEvent-cost_center-allocation-reversed-label:Cost allocation reversed`,
      description: $localize`:@@webhookEvent-cost_center-allocation-reversed-description:A cost allocation run was reversed.`,
    },
    'cost_center.allocation_key.created': {
      label: $localize`:@@webhookEvent-cost_center-allocation_key-created-label:Allocation key created`,
      description: $localize`:@@webhookEvent-cost_center-allocation_key-created-description:An allocation key for distributing costs to cost centers was created.`,
    },
    'cost_center.allocation_key.deleted': {
      label: $localize`:@@webhookEvent-cost_center-allocation_key-deleted-label:Allocation key deleted`,
      description: $localize`:@@webhookEvent-cost_center-allocation_key-deleted-description:An allocation key for cost centers was deleted.`,
    },
    'cost_center.allocation_key.updated': {
      label: $localize`:@@webhookEvent-cost_center-allocation_key-updated-label:Allocation key updated`,
      description: $localize`:@@webhookEvent-cost_center-allocation_key-updated-description:An allocation key for cost centers was changed.`,
    },
    'cost_center.assignment.updated': {
      label: $localize`:@@webhookEvent-cost_center-assignment-updated-label:Cost center assignment updated`,
      description: $localize`:@@webhookEvent-cost_center-assignment-updated-description:The cost center assigned to a document or record was changed.`,
    },
    'cost_center.budget.deleted': {
      label: $localize`:@@webhookEvent-cost_center-budget-deleted-label:Cost center budget deleted`,
      description: $localize`:@@webhookEvent-cost_center-budget-deleted-description:A budget of a cost center was deleted.`,
    },
    'cost_center.budget.saved': {
      label: $localize`:@@webhookEvent-cost_center-budget-saved-label:Cost center budget saved`,
      description: $localize`:@@webhookEvent-cost_center-budget-saved-description:A budget of a cost center was created or changed.`,
    },
    'cost_center.created': {
      label: $localize`:@@webhookEvent-cost_center-created-label:Cost center created`,
      description: $localize`:@@webhookEvent-cost_center-created-description:A cost center was created.`,
    },
    'cost_center.deleted': {
      label: $localize`:@@webhookEvent-cost_center-deleted-label:Cost center deleted`,
      description: $localize`:@@webhookEvent-cost_center-deleted-description:A cost center was deleted.`,
    },
    'cost_center.reallocation.booked': {
      label: $localize`:@@webhookEvent-cost_center-reallocation-booked-label:Cost center reallocation booked`,
      description: $localize`:@@webhookEvent-cost_center-reallocation-booked-description:A manual reallocation moved an amount from one cost center to another.`,
    },
    'cost_center.reallocation.reversed': {
      label: $localize`:@@webhookEvent-cost_center-reallocation-reversed-label:Cost center reallocation reversed`,
      description: $localize`:@@webhookEvent-cost_center-reallocation-reversed-description:A manual cost center reallocation was reversed.`,
    },
    'cost_center.updated': {
      label: $localize`:@@webhookEvent-cost_center-updated-label:Cost center updated`,
      description: $localize`:@@webhookEvent-cost_center-updated-description:A cost center was changed.`,
    },
  };
}
