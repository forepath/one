import type { FpcBadgeTone } from '@forepath/shared/frontend/ui-components';

/** Readable dunning / collection values (status, outcome, modes, interest rules, case events). */
export function getDunningStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case 'active':
      return $localize`:@@featureDunning-statusActive:In dunning`;
    case 'paused':
      return $localize`:@@featureDunning-statusPaused:Paused`;
    case 'in_collection':
      return $localize`:@@featureDunning-statusInCollection:In collection`;
    case 'closed':
      return $localize`:@@featureDunning-statusClosed:Closed`;
    default:
      return status ?? '';
  }
}

export function getDunningStatusTone(status: string | null | undefined): FpcBadgeTone {
  switch (status) {
    case 'active':
      return 'warning';
    case 'paused':
      return 'info';
    case 'in_collection':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function dunningLevelLabel(level: number | null | undefined): string {
  return $localize`:@@featureDunning-levelLabel:Level ${level ?? 0}:level:`;
}

/** One badge of an invoice's dunning state (level and status are separate badges). */
export interface DunningBadge {
  label: string;
  tone: FpcBadgeTone;
  icon: string;
}

const DUNNING_STATUS_ICONS: Record<string, string> = {
  active: 'envelope-exclamation',
  paused: 'pause-circle',
  in_collection: 'briefcase',
  closed: 'check2-circle',
};

/** Icon of a dunning status (badges and the State column). */
export function getDunningStatusIcon(status: string | null | undefined): string {
  return DUNNING_STATUS_ICONS[status ?? ''] ?? 'envelope';
}

/**
 * Badges of an invoice's dunning: the highest notice level ("Level 2") and the case status ("In dunning", "Paused",
 * "In collection", "Closed"), side by side. Empty when the invoice has no dunning.
 */
export function dunningBadges(level: number | null | undefined, status: string | null | undefined): DunningBadge[] {
  if (!status) return [];

  const badges: DunningBadge[] = [];

  if ((level ?? 0) > 0) badges.push({ label: dunningLevelLabel(level), tone: 'neutral', icon: 'layers' });

  badges.push({
    label: getDunningStatusLabel(status),
    tone: getDunningStatusTone(status),
    icon: getDunningStatusIcon(status),
  });

  return badges;
}

export function getCollectionStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case 'pending':
      return $localize`:@@featureDunning-collectionPending:Pending`;
    case 'submitted':
      return $localize`:@@featureDunning-collectionSubmitted:Submitted`;
    case 'failed':
      return $localize`:@@featureDunning-collectionFailed:Failed`;
    case 'closed':
      return $localize`:@@featureDunning-collectionClosed:Closed`;
    default:
      return status ?? '';
  }
}

export function getCollectionStatusTone(status: string | null | undefined): FpcBadgeTone {
  switch (status) {
    case 'pending':
      return 'info';
    case 'submitted':
      return 'warning';
    case 'failed':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function getCollectionOutcomeLabel(outcome: string | null | undefined): string {
  switch (outcome) {
    case 'recovered':
      return $localize`:@@featureDunning-outcomeRecovered:Recovered`;
    case 'partially_recovered':
      return $localize`:@@featureDunning-outcomePartiallyRecovered:Partially recovered`;
    case 'uncollectible':
      return $localize`:@@featureDunning-outcomeUncollectible:Uncollectible`;
    case 'withdrawn':
      return $localize`:@@featureDunning-outcomeWithdrawn:Withdrawn`;
    default:
      return outcome ?? '';
  }
}

export function getCollectionEventLabel(type: string | null | undefined): string {
  switch (type) {
    case 'handover':
      return $localize`:@@featureDunning-eventHandover:Handed over`;
    case 'submitted':
      return $localize`:@@featureDunning-eventSubmitted:Submitted to the provider`;
    case 'submission_failed':
      return $localize`:@@featureDunning-eventSubmissionFailed:Submission failed`;
    case 'case_file_sent':
      return $localize`:@@featureDunning-eventCaseFileSent:Case file sent`;
    case 'payout':
      return $localize`:@@featureDunning-eventPayout:Payout`;
    case 'status':
      return $localize`:@@featureDunning-eventStatus:Status update`;
    case 'note':
      return $localize`:@@featureDunning-eventNote:Note`;
    case 'direct_payment':
      return $localize`:@@featureDunning-eventDirectPayment:Paid directly`;
    case 'closed':
      return $localize`:@@featureDunning-eventClosed:Closed`;
    default:
      return type ?? '';
  }
}

export function getDunningInterestRuleLabel(rule: string | null | undefined): string {
  switch (rule) {
    case 'off':
      return $localize`:@@featureDunning-interestOff:No default interest`;
    case 'de_bgb_288':
      return $localize`:@@featureDunning-interestBgb:Statutory (§ 288 BGB)`;
    case 'eu_late_payment':
      return $localize`:@@featureDunning-interestEu:EU Late Payment Directive (businesses)`;
    case 'fixed':
      return $localize`:@@featureDunning-interestFixed:Agreed fixed rate`;
    default:
      return rule ?? '';
  }
}
