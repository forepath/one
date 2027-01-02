import { channelName } from '../labels/alert-manager.labels';
import type { AlertChannelForm } from '../types/alert-channel-form.types';
import type { AlertChannel, AlertChannelInput } from '../types/alert-manager.types';

export function channelForm(channel: AlertChannel | null): AlertChannelForm {
  return {
    userId: channel?.userId ?? '',
    kind: channel?.kind ?? 'email',
    name: channel ? channelName(channel) : '',
    email: channel?.kind === 'email' ? (channel.address ?? '') : '',
    // Stored addresses are never sent to the console: empty keeps the stored one.
    url: '',
    enabled: channel?.enabled ?? true,
    sendResolved: channel?.sendResolved ?? true,
  };
}

/** Only what the kind has; for existing channels only a new address. */
export function channelInput(form: AlertChannelForm, channel: AlertChannel | null, admin: boolean): AlertChannelInput {
  const address =
    form.kind === 'email' ? { email: form.email.trim() } : form.url.trim() ? { url: form.url.trim() } : {};

  if (!channel) {
    return {
      kind: form.kind,
      name: form.name.trim(),
      ...address,
      sendResolved: form.sendResolved,
      ...(admin ? { userId: form.userId } : {}),
    };
  }

  const switches = { enabled: form.enabled, sendResolved: form.sendResolved };

  if (channel.kind === 'login_email') return switches;

  return {
    name: form.name.trim(),
    ...('email' in address && address.email === channel.address ? {} : address),
    ...switches,
  };
}
