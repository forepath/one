import type { HttpErrorResponse } from '@angular/common/http';
import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import type { NetworkRuleAction, NetworkRuleProtocol } from './network-manager.types';
import type {
  NetworkIpsBuiltinReason,
  NetworkIpsMode,
  NetworkIpsStatus,
  NetworkPresetIssueCode,
  NetworkPresetRule,
  NetworkPresetState,
} from './network-presets.types';

export function ipsModeLabels(): Record<NetworkIpsMode, string> {
  return {
    detect: $localize`:@@featureNetworkManager-ipsModeDetect:Detect only`,
    block: $localize`:@@featureNetworkManager-ipsModeBlock:Detect and block`,
  };
}

export function ipsStatusStates(): Record<NetworkIpsStatus, FpcTableState> {
  return {
    off: { label: $localize`:@@featureNetworkManager-ipsOff:Off`, tone: 'neutral', icon: 'shield-slash' },
    installing: {
      label: $localize`:@@featureNetworkManager-ipsInstalling:Being set up`,
      tone: 'info',
      icon: 'hourglass-split',
    },
    active: { label: $localize`:@@featureNetworkManager-active:Active`, tone: 'success', icon: 'shield-check' },
    removing: {
      label: $localize`:@@featureNetworkManager-ipsRemoving:Being removed`,
      tone: 'info',
      icon: 'hourglass-split',
    },
    failed: {
      label: $localize`:@@featureNetworkManager-statusFailed:Failed`,
      tone: 'danger',
      icon: 'exclamation-octagon',
    },
  };
}

/** Name of a protection (or of the addresses blocked by hand); unknown keys are shown as they are. */
export function ipsProtectionLabel(key: string): string {
  switch (key) {
    case 'sshd':
      return $localize`:@@featureNetworkManager-ipsSshd:SSH logins`;
    case 'recidive':
      return $localize`:@@featureNetworkManager-ipsRecidive:Repeat offenders`;
    case 'postfix':
      return $localize`:@@featureNetworkManager-ipsMailSending:Mail sending (${'Postfix'}:server:)`;
    case 'exim':
      return $localize`:@@featureNetworkManager-ipsMailSending:Mail sending (${'Exim'}:server:)`;
    case 'dovecot':
      return $localize`:@@featureNetworkManager-ipsMailbox:Mailbox logins (${'Dovecot'}:server:)`;
    case 'nginx-auth':
      return $localize`:@@featureNetworkManager-ipsWebLogins:Web logins (${'nginx'}:server:)`;
    case 'apache-auth':
      return $localize`:@@featureNetworkManager-ipsWebLogins:Web logins (${'Apache'}:server:)`;
    case 'nginx-scan':
      return $localize`:@@featureNetworkManager-ipsWebScans:Web scanners (${'nginx'}:server:)`;
    case 'apache-scan':
      return $localize`:@@featureNetworkManager-ipsWebScans:Web scanners (${'Apache'}:server:)`;
    case 'vsftpd':
      return $localize`:@@featureNetworkManager-ipsFtp:FTP logins (${'vsftpd'}:server:)`;
    case 'proftpd':
      return $localize`:@@featureNetworkManager-ipsFtp:FTP logins (${'ProFTPD'}:server:)`;
    case 'pure-ftpd':
      return $localize`:@@featureNetworkManager-ipsFtp:FTP logins (${'Pure-FTPd'}:server:)`;
    case 'manual':
      return $localize`:@@featureNetworkManager-ipsManual:Blocked by hand`;
    default:
      return key;
  }
}

export function ipsBuiltinReasonLabels(): Record<NetworkIpsBuiltinReason, string> {
  return {
    local: $localize`:@@featureNetworkManager-ipsReasonLocal:The server itself`,
    decabill: $localize`:@@featureNetworkManager-ipsReasonDecabill:Management connection`,
    server: $localize`:@@featureNetworkManager-ipsReasonServer:Address of the server`,
    gateway: $localize`:@@featureNetworkManager-colGateway:Gateway`,
    interconnect: 'Interconnect',
    containers: $localize`:@@featureNetworkManager-ipsReasonContainers:Containers`,
    private: $localize`:@@featureNetworkManager-ipsReasonPrivate:Private network of the server`,
  };
}

export function untilUnblockedLabel(): string {
  return $localize`:@@featureNetworkManager-ipsUntilUnblocked:Until unblocked`;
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

export function presetStateStates(): Record<NetworkPresetState, FpcTableState> {
  return {
    sync: {
      label: $localize`:@@featureNetworkManager-presetSync:In sync`,
      tone: 'success',
      icon: 'check2',
    },
    pending: {
      label: $localize`:@@featureNetworkManager-presetPending:Waiting to be applied`,
      tone: 'info',
      icon: 'hourglass-split',
    },
    update_available: {
      label: $localize`:@@featureNetworkManager-presetUpdateAvailable:Update available`,
      tone: 'warning',
      icon: 'arrow-up-circle',
    },
    failed: {
      label: $localize`:@@featureNetworkManager-statusFailed:Failed`,
      tone: 'danger',
      icon: 'exclamation-octagon',
    },
  };
}

export function presetIssueLabel(code: NetworkPresetIssueCode): string {
  switch (code) {
    case 'duplicate':
      return $localize`:@@featureNetworkManager-issueDuplicate:The same rule exists on this server already`;
    case 'unsupported':
      return $localize`:@@featureNetworkManager-issueUnsupported:Not supported by the firewall of this server`;
    case 'protected_port':
      return $localize`:@@featureNetworkManager-issueProtectedPort:Would block SSH or the node agent`;
    case 'interface_missing':
      return $localize`:@@featureNetworkManager-issueInterfaceMissing:The interface does not exist on this server`;
    case 'service_missing':
      return $localize`:@@featureNetworkManager-issueServiceMissing:The software is not installed on this server`;
    case 'limit':
      return $localize`:@@featureNetworkManager-issueLimit:The server has the highest possible number of rules`;
    default:
      return code;
  }
}

export function ruleActionLabels(): Record<NetworkRuleAction, string> {
  return {
    allow: $localize`:@@featureNetworkManager-actionAllow:Allow`,
    deny: $localize`:@@featureNetworkManager-actionDeny:Deny`,
    reject: $localize`:@@featureNetworkManager-actionReject:Reject`,
  };
}

export function ruleProtocolLabels(): Record<NetworkRuleProtocol, string> {
  return {
    tcp: 'TCP',
    udp: 'UDP',
    icmp: 'ICMP',
    gre: 'GRE',
    esp: 'ESP (IPsec)',
    any: $localize`:@@featureNetworkManager-protocolAny:Any protocol`,
  };
}

/** One line for a preset rule: "Allow 443/tcp, 203.0.113.0/24 (Office)". */
export function presetRuleLabel(rule: Omit<NetworkPresetRule, 'id' | 'enabled'>): string {
  const service = rule.port ? `${rule.port}/${rule.protocol}` : ruleProtocolLabels()[rule.protocol];
  const details = [service, rule.source, rule.destination ? `→ ${rule.destination}` : null, rule.inInterface].filter(
    Boolean,
  );

  return `${ruleActionLabels()[rule.action]} ${details.join(', ')}${rule.comment ? ` (${rule.comment})` : ''}`;
}

/** Message of an API error in the console language where the code is known. */
export function networkErrorMessage(error: unknown): string {
  const body = (error as HttpErrorResponse)?.error as {
    code?: string;
    message?: string | string[];
    retryAfterSeconds?: number;
  } | null;

  switch (body?.code) {
    case 'NETWORK_IPS_NOT_ENABLED':
      return $localize`:@@featureNetworkManager-apiIpsNotEnabled:IDS / IPS is off on this server. Turn it on first.`;
    case 'NETWORK_IPS_BUSY':
      return $localize`:@@featureNetworkManager-apiIpsBusy:IDS / IPS is being set up or removed. Try again in a few minutes.`;
    case 'NETWORK_IPS_MANAGED_BY_PRESET':
      return $localize`:@@featureNetworkManager-apiIpsPreset:The mode and the protections come from the preset of this service.`;
    case 'NETWORK_IPS_PROTECTED_ADDRESS':
      return $localize`:@@featureNetworkManager-apiIpsProtected:This address cannot be blocked: it is on the allowlist or needed to reach the server.`;
    case 'NETWORK_CHANGE_RUNNING':
      return $localize`:@@featureNetworkManager-apiChangeRunning:Another change is still running on this server. Try again in a few minutes.`;
    case 'NETWORK_PRESET_IN_USE':
      return $localize`:@@featureNetworkManager-apiPresetInUse:Services use this preset. Remove it from them first.`;
    case 'NETWORK_PRESET_READ_ONLY':
      return $localize`:@@featureNetworkManager-apiPresetReadOnly:Provided presets cannot be changed.`;
    case 'NETWORK_PRESET_NAME_EXISTS':
      return $localize`:@@featureNetworkManager-apiPresetName:There is already a preset with this name.`;
    case 'NETWORK_PRESET_ASSIGNED':
      return $localize`:@@featureNetworkManager-apiPresetAssigned:The service already has this preset or another IDS / IPS preset.`;

    case 'NETWORK_PRESET_COOLDOWN': {
      const minutes = Math.max(1, Math.ceil((body.retryAfterSeconds ?? 0) / 60));

      return $localize`:@@featureNetworkManager-apiPresetCooldown:The rollout of this preset failed a short time ago. You can go on in ${minutes}:minutes: min.`;
    }
  }

  if (Array.isArray(body?.message)) return body.message.join('\n');

  return body?.message || $localize`:@@featureNetworkManager-genericError:The request failed. Please try again.`;
}
