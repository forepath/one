import type { HttpErrorResponse } from '@angular/common/http';

/** Message of an API error in the console language where the code is known. */
export function networkErrorMessage(error: unknown): string {
  const body = (error as HttpErrorResponse)?.error as {
    code?: string;
    message?: string | string[];
    retryAfterSeconds?: number;
  } | null;

  switch (body?.code) {
    case 'NETWORK_IPS_NOT_ENABLED':
      return $localize`:@@network-manager-apiIpsNotEnabled:IDS / IPS is off on this server. Turn it on first.`;
    case 'NETWORK_IPS_BUSY':
      return $localize`:@@network-manager-apiIpsBusy:IDS / IPS is being set up or removed. Try again in a few minutes.`;
    case 'NETWORK_IPS_MANAGED_BY_PRESET':
      return $localize`:@@network-manager-apiIpsPreset:The mode and the protections come from the preset of this service.`;
    case 'NETWORK_IPS_PROTECTED_ADDRESS':
      return $localize`:@@network-manager-apiIpsProtected:This address cannot be blocked: it is on the allowlist or needed to reach the server.`;
    case 'NETWORK_CHANGE_RUNNING':
      return $localize`:@@network-manager-apiChangeRunning:Another change is still running on this server. Try again in a few minutes.`;
    case 'NETWORK_PRESET_IN_USE':
      return $localize`:@@network-manager-apiPresetInUse:Services use this preset. Remove it from them first.`;
    case 'NETWORK_PRESET_READ_ONLY':
      return $localize`:@@network-manager-apiPresetReadOnly:Provided presets cannot be changed.`;
    case 'NETWORK_PRESET_NAME_EXISTS':
      return $localize`:@@network-manager-apiPresetName:There is already a preset with this name.`;
    case 'NETWORK_PRESET_ASSIGNED':
      return $localize`:@@network-manager-apiPresetAssigned:The service already has this preset or another IDS / IPS preset.`;

    case 'NETWORK_PRESET_COOLDOWN': {
      const minutes = Math.max(1, Math.ceil((body.retryAfterSeconds ?? 0) / 60));

      return $localize`:@@network-manager-apiPresetCooldown:The rollout of this preset failed a short time ago. You can go on in ${minutes}:minutes: min.`;
    }
  }

  if (Array.isArray(body?.message)) return body.message.join('\n');

  return body?.message || $localize`:@@network-manager-genericError:The request failed. Please try again.`;
}
