import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import type {
  NetworkIpsBuiltinReason,
  NetworkIpsMode,
  NetworkIpsStatus,
  NetworkIpsProtectionState,
} from '../types/network-presets.types';

export function ipsModeLabels(): Record<NetworkIpsMode, string> {
  return {
    detect: $localize`:@@network-manager-ipsModeDetect:Detect only`,
    block: $localize`:@@network-manager-ipsModeBlock:Detect and block`,
  };
}

export function ipsStatusStates(): Record<NetworkIpsStatus, FpcTableState> {
  return {
    off: { label: $localize`:@@network-manager-ipsOff:Off`, tone: 'neutral', icon: 'shield-slash' },
    installing: {
      label: $localize`:@@network-manager-ipsInstalling:Being set up`,
      tone: 'info',
      icon: 'hourglass-split',
    },
    active: { label: $localize`:@@network-manager-active:Active`, tone: 'success', icon: 'shield-check' },
    removing: {
      label: $localize`:@@network-manager-ipsRemoving:Being removed`,
      tone: 'info',
      icon: 'hourglass-split',
    },
    failed: {
      label: $localize`:@@network-manager-statusFailed:Failed`,
      tone: 'danger',
      icon: 'exclamation-octagon',
    },
  };
}

/** Name of a protection (or of the addresses blocked by hand); unknown keys are shown as they are. */
export function ipsProtectionLabel(key: string): string {
  switch (key) {
    case 'sshd':
      return $localize`:@@network-manager-ipsSshd:SSH logins`;
    case 'recidive':
      return $localize`:@@network-manager-ipsRecidive:Repeat offenders`;
    case 'postfix':
      return $localize`:@@network-manager-ipsMailSending:Mail sending (${'Postfix'}:server:)`;
    case 'exim':
      return $localize`:@@network-manager-ipsMailSending:Mail sending (${'Exim'}:server:)`;
    case 'dovecot':
      return $localize`:@@network-manager-ipsMailbox:Mailbox logins (${'Dovecot'}:server:)`;
    case 'nginx-auth':
      return $localize`:@@network-manager-ipsWebLogins:Web logins (${'nginx'}:server:)`;
    case 'apache-auth':
      return $localize`:@@network-manager-ipsWebLogins:Web logins (${'Apache'}:server:)`;
    case 'nginx-scan':
      return $localize`:@@network-manager-ipsWebScans:Web scanners (${'nginx'}:server:)`;
    case 'apache-scan':
      return $localize`:@@network-manager-ipsWebScans:Web scanners (${'Apache'}:server:)`;
    case 'vsftpd':
      return $localize`:@@network-manager-ipsFtp:FTP logins (${'vsftpd'}:server:)`;
    case 'proftpd':
      return $localize`:@@network-manager-ipsFtp:FTP logins (${'ProFTPD'}:server:)`;
    case 'pure-ftpd':
      return $localize`:@@network-manager-ipsFtp:FTP logins (${'Pure-FTPd'}:server:)`;
    case 'manual':
      return $localize`:@@network-manager-ipsManual:Blocked by hand`;
    default:
      return key;
  }
}

export function ipsBuiltinReasonLabels(): Record<NetworkIpsBuiltinReason, string> {
  return {
    local: $localize`:@@network-manager-ipsReasonLocal:The server itself`,
    decabill: $localize`:@@network-manager-ipsReasonDecabill:Management connection`,
    server: $localize`:@@network-manager-ipsReasonServer:Address of the server`,
    gateway: $localize`:@@network-manager-colGateway:Gateway`,
    interconnect: 'Interconnect',
    containers: $localize`:@@network-manager-ipsReasonContainers:Containers`,
    private: $localize`:@@network-manager-ipsReasonPrivate:Private network of the server`,
  };
}

export function untilUnblockedLabel(): string {
  return $localize`:@@network-manager-ipsUntilUnblocked:Until unblocked`;
}

/** 600 → "10 minutes", 86400 → "1 day"; -1 → until unblocked. */
export function durationLabel(seconds: number, locale: string): string {
  if (seconds < 0) return untilUnblockedLabel();

  const units = [
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
    ['second', 1],
  ] as const;
  const [unit, size] = units.find(([, length]) => seconds >= length && seconds % length === 0) ?? units[3];

  return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(seconds / size);
}

/** Words of the IDS / IPS views of a service. */
export const NETWORK_IPS_LABELS = {
  actions: $localize`:@@network-manager-actionsAria:Actions`,
  enable: $localize`:@@network-manager-ipsEnable:Turn on IDS / IPS`,
  enableHint: $localize`:@@network-manager-ipsEnableHint:Fail2Ban is installed on the server if it is missing. An existing Fail2Ban setup keeps its own rules. SSH logins and repeat offenders are watched first; more protections can be added afterwards.`,
  disable: $localize`:@@network-manager-ipsDisable:Turn off IDS / IPS`,
  disableText: $localize`:@@network-manager-ipsDisableText:Attacks are no longer detected, every blocked address can reach the server again, and an IDS / IPS preset is removed from the service.`,
  settings: $localize`:@@network-manager-ipsSettings:IDS / IPS settings`,
  mode: $localize`:@@network-manager-colMode:Mode`,
  detectHint: $localize`:@@network-manager-ipsDetectHint:Attacks are counted and shown, nothing is blocked automatically. Addresses you block yourself stay blocked.`,
  blockHint: $localize`:@@network-manager-ipsBlockHint:Addresses with too many failures cannot reach the server until their time is over.`,
  protections: $localize`:@@network-manager-ipsProtections:Protections`,
  blocked: $localize`:@@network-manager-ipsBlocked:Blocked addresses`,
  noBlocked: $localize`:@@network-manager-ipsNoBlocked:No address is blocked.`,
  noLive: $localize`:@@network-manager-ipsNoLive:The addresses cannot be read from the server right now.`,
  offText: $localize`:@@network-manager-ipsOffText:IDS / IPS is off. Nothing watches for attacks on this server.`,
  installingText: $localize`:@@network-manager-ipsInstallingText:IDS / IPS is being set up. This can take a few minutes; the view refreshes on its own.`,
  removingText: $localize`:@@network-manager-ipsRemovingText:IDS / IPS is being removed.`,
  stoppedText: $localize`:@@network-manager-ipsStoppedText:Fail2Ban is not running on the server. Decabill tries to start it again on its own.`,
  failedText: $localize`:@@network-manager-ipsFailedText:IDS / IPS could not be set up.`,
  allowlist: $localize`:@@network-manager-ipsAllowlist:Allowed addresses`,
  noAllowed: $localize`:@@network-manager-ipsNoAllowed:No own entries.`,
  block: $localize`:@@network-manager-ipsBlock:Block address`,
  unblock: $localize`:@@network-manager-ipsUnblock:Unblock`,
  allow: $localize`:@@network-manager-ipsAllow:Allow address`,
  address: $localize`:@@network-manager-colAddress:Address`,
  blockAddressHint: $localize`:@@network-manager-ipsBlockAddressHint:Blocked until you unblock it, also in the mode "Detect only".`,
  allowAddressHint: $localize`:@@network-manager-ipsAllowAddressHint:An address or a network that is never blocked.`,
  remove: $localize`:@@network-manager-remove:Remove`,
  state: $localize`:@@network-manager-colState:State`,
  protection: $localize`:@@network-manager-ipsProtection:Protection`,
  retries: $localize`:@@network-manager-ipsMaxRetries:Failures`,
  findTime: $localize`:@@network-manager-ipsFindTime:Within`,
  banTime: $localize`:@@network-manager-ipsBanTime:Blocked for`,
  since: $localize`:@@network-manager-ipsSince:Since`,
  until: $localize`:@@network-manager-ipsUntil:Until`,
  origin: $localize`:@@network-manager-colOrigin:Origin`,
  own: $localize`:@@network-manager-ipsOwnEntry:Own entry`,
  preset: $localize`:@@network-manager-preset:Preset`,
  version: $localize`:@@network-manager-ipsVersion:Fail2Ban version`,
  on: $localize`:@@network-manager-active:Active`,
  off: $localize`:@@network-manager-ipsOff:Off`,
  noSoftware: $localize`:@@network-manager-issueServiceMissing:The software is not installed on this server`,
  applied: $localize`:@@network-manager-changeApplied:The change was applied.`,
  notConfirmed: $localize`:@@network-manager-noticeRollbackPending:The change could not be confirmed: the server restores the previous state on its own within a few minutes.`,
  blockedOk: $localize`:@@network-manager-ipsBlockedOk:The address is blocked.`,
  unblockedOk: $localize`:@@network-manager-ipsUnblockedOk:The address is no longer blocked.`,
} as const;

/** Detection rules that the server had before Decabill. */
export function ipsForeignText(jails: readonly string[]): string {
  return $localize`:@@network-manager-ipsForeign:This server already had its own Fail2Ban rules. They are left as they are: ${jails.join(', ')}:jails:`;
}

/** The server lists only the first of many blocked addresses. */
export function ipsMoreBlockedText(shown: number, total: number): string {
  return $localize`:@@network-manager-ipsMoreBlocked:${shown}:shown: of ${total}:total: blocked addresses are listed.`;
}

export function ipsProtectionState(protection: NetworkIpsProtectionState): FpcTableState {
  if (!protection.enabled) return { label: NETWORK_IPS_LABELS.off, tone: 'neutral', icon: 'dash-circle' };

  return protection.available === false
    ? { label: NETWORK_IPS_LABELS.noSoftware, tone: 'warning', icon: 'exclamation-triangle' }
    : { label: NETWORK_IPS_LABELS.on, tone: 'success', icon: 'check2' };
}
