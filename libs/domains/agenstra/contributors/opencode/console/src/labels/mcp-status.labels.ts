import type { OpencodeMcpRuntimeStatus } from '../types/configuration.types';
import type { ConfigMapEntryBadge } from '../types/editor.types';

const COLORS: Record<OpencodeMcpRuntimeStatus, ConfigMapEntryBadge['color']> = {
  connected: 'success',
  disabled: 'warning',
  needs_auth: 'warning',
  needs_client_registration: 'warning',
  failed: 'danger',
};

export function mcpStatusLabel(status: OpencodeMcpRuntimeStatus | undefined): string {
  switch (status) {
    case 'connected':
      return $localize`:@@opencode-mcpStatusConnected:Connected`;
    case 'disabled':
      return $localize`:@@opencode-mcpStatusDisabled:Disabled`;
    case 'failed':
      return $localize`:@@opencode-mcpStatusFailed:Failed`;
    case 'needs_auth':
      return $localize`:@@opencode-mcpStatusNeedsAuth:Needs authentication`;
    case 'needs_client_registration':
      return $localize`:@@opencode-mcpStatusNeedsClientRegistration:Needs OAuth client registration`;
    default:
      return $localize`:@@opencode-mcpStatusUnknown:Unknown`;
  }
}

export function mcpStatusBadge(status: OpencodeMcpRuntimeStatus): ConfigMapEntryBadge {
  return { label: mcpStatusLabel(status), color: COLORS[status] ?? 'danger' };
}

export function mcpApplyingLabel(): string {
  return $localize`:@@opencode-mcpAuthApplying:Applying the configuration. Authentication is available once it is done.`;
}
