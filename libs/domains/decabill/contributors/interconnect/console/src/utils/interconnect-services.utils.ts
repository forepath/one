import type { InterconnectJoinableService } from '../types/interconnect.types';

export function joinableLabel(service: Omit<InterconnectJoinableService, 'label'>): string {
  const name = service.name?.trim() || service.hostname?.trim() || service.planName || '';
  const host = service.hostname?.trim();
  const display = host && name && host !== name ? `${name}, ${host}` : name;
  const number = service.subscriptionNumber ?? '';

  return number && display ? `${display} (${number})` : display || number;
}
