import type { InterconnectBadge } from '../types/interconnect-views.types';
import type {
  InterconnectChangeStatus,
  InterconnectLinkStatus,
  InterconnectMemberStatus,
  InterconnectPeeringStatus,
  InterconnectReadiness,
  InterconnectSyncStatus,
} from '../types/interconnect.types';

export function memberStatusBadge(status: InterconnectMemberStatus): InterconnectBadge {
  switch (status) {
    case 'waiting':
      return {
        label: $localize`:@@interconnect-memberWaiting:Waiting for the Network add-on`,
        tone: 'neutral',
        icon: 'hourglass-split',
      };
    case 'joining':
      return { label: $localize`:@@interconnect-memberJoining:Joining`, tone: 'info', icon: 'arrow-repeat' };
    case 'active':
      return { label: $localize`:@@interconnect-memberActive:Active`, tone: 'success', icon: 'check2' };
    case 'failed':
      return { label: $localize`:@@interconnect-memberFailed:Failed`, tone: 'danger', icon: 'x-octagon' };
    case 'leaving':
      return {
        label: $localize`:@@interconnect-memberLeaving:Leaving`,
        tone: 'neutral',
        icon: 'box-arrow-right',
      };
    case 'unreachable':
      return {
        label: $localize`:@@interconnect-memberUnreachable:Unreachable (service suspended or offline)`,
        tone: 'warning',
        icon: 'pause-circle',
      };
  }
}

export function syncStatusBadge(status: InterconnectSyncStatus): InterconnectBadge {
  switch (status) {
    case 'in_sync':
      return { label: $localize`:@@interconnect-syncInSync:In sync`, tone: 'success', icon: 'check2' };
    case 'pending':
      return { label: $localize`:@@interconnect-syncPending:Applying`, tone: 'info', icon: 'arrow-repeat' };
    case 'failed':
      return {
        label: $localize`:@@interconnect-syncFailed:Not applied`,
        tone: 'danger',
        icon: 'exclamation-triangle',
      };
  }
}

export function linkStatusBadge(status: InterconnectLinkStatus): InterconnectBadge {
  switch (status) {
    case 'up':
      return { label: $localize`:@@interconnect-linkUp:Up`, tone: 'success', icon: 'check2' };
    case 'down':
      return { label: $localize`:@@interconnect-linkDown:Down`, tone: 'danger', icon: 'x-octagon' };
    case 'pending':
      return {
        label: $localize`:@@interconnect-linkPending:Being set up`,
        tone: 'info',
        icon: 'hourglass-split',
      };
    case 'unknown':
      return { label: $localize`:@@interconnect-linkUnknown:Unknown`, tone: 'neutral', icon: 'question-circle' };
  }
}

export function peeringStatusBadge(status: InterconnectPeeringStatus): InterconnectBadge {
  switch (status) {
    case 'pending':
      return {
        label: $localize`:@@interconnect-peeringPending:Waiting for acceptance`,
        tone: 'info',
        icon: 'hourglass-split',
      };
    case 'active':
      return { label: $localize`:@@interconnect-peeringActive:Active`, tone: 'success', icon: 'check2' };
    case 'revoked':
      return { label: $localize`:@@interconnect-peeringRevoked:Revoked`, tone: 'neutral', icon: 'slash-circle' };
    case 'expired':
      return { label: $localize`:@@interconnect-peeringExpired:Expired`, tone: 'neutral', icon: 'clock' };
  }
}

export function changeStatusBadge(status: InterconnectChangeStatus): InterconnectBadge {
  switch (status) {
    case 'pending':
      return { label: $localize`:@@interconnect-changePending:Applying`, tone: 'info', icon: 'arrow-repeat' };
    case 'applied':
      return { label: $localize`:@@interconnect-changeApplied:Applied`, tone: 'success', icon: 'check2' };
    case 'failed':
      return { label: $localize`:@@interconnect-changeFailed:Failed`, tone: 'danger', icon: 'x-octagon' };
    case 'rolled_back':
      return {
        label: $localize`:@@interconnect-changeRolledBack:Rolled back`,
        tone: 'warning',
        icon: 'arrow-counterclockwise',
      };
  }
}

export function readinessBadge(readiness: InterconnectReadiness): InterconnectBadge {
  switch (readiness) {
    case 'ready':
      return { label: $localize`:@@interconnect-readinessReady:Ready`, tone: 'success', icon: 'check2' };
    case 'pending':
      return {
        label: $localize`:@@interconnect-readinessPending:Installing`,
        tone: 'info',
        icon: 'hourglass-split',
      };
    case 'failed':
      return {
        label: $localize`:@@interconnect-readinessFailed:Installation failed`,
        tone: 'danger',
        icon: 'x-octagon',
      };
  }
}

/** Unencrypted transport chip (GRE, gretap, VXLAN). */
export function unencryptedBadge(): InterconnectBadge {
  return {
    label: $localize`:@@interconnect-unencrypted:Unencrypted`,
    tone: 'warning',
    icon: 'unlock',
  };
}
