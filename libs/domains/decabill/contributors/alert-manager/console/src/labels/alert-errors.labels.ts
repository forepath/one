import type { HttpErrorResponse } from '@angular/common/http';

/** Why a message was not delivered. */
export function deliveryErrorText(error: string | null): string {
  switch (error) {
    case 'rate_limited':
      return $localize`:@@alert-manager-errorRateLimited:Too many messages within an hour`;
    case 'channel_disabled':
      return $localize`:@@alert-manager-errorDisabled:The channel is switched off`;
    case 'channel_paused':
      return $localize`:@@alert-manager-errorPaused:The channel is paused because several messages in a row failed`;
    case 'channel_unconfirmed':
      return $localize`:@@alert-manager-errorUnconfirmed:The address is not confirmed`;
    case 'no_address':
      return $localize`:@@alert-manager-errorNoAddress:No address`;
    case 'address_refused':
      return $localize`:@@alert-manager-errorRefused:The address is not reachable from the internet`;
    case 'rejected':
      return $localize`:@@alert-manager-errorRejected:The receiver rejected the message`;
    case 'timeout':
      return $localize`:@@alert-manager-errorTimeout:The receiver did not answer in time`;
    case 'unreachable':
      return $localize`:@@alert-manager-errorUnreachable:The receiver could not be reached`;
    default:
      return $localize`:@@alert-manager-errorInternal:The message could not be sent`;
  }
}

/** Message of an API error in the console language where the code is known. */
export function alertErrorMessage(error: unknown): string {
  const body = (error as HttpErrorResponse)?.error as { code?: string; message?: string | string[] } | null;

  switch (body?.code) {
    case 'too_many_channels':
      return $localize`:@@alert-manager-apiTooManyChannels:You have reached the maximum number of channels.`;
    case 'too_many_presets':
      return $localize`:@@alert-manager-apiTooManyPresets:You have reached the maximum number of presets.`;
    case 'too_many_rules':
      return $localize`:@@alert-manager-apiTooManyRules:The maximum number of alerts on a service would be exceeded.`;
    case 'rule_locked':
      return $localize`:@@alert-manager-apiRuleLocked:This alert is predefined and can only be switched on or off.`;
    case 'login_channel':
      return $localize`:@@alert-manager-apiLoginChannel:The login email cannot be deleted. Switch it off instead.`;
    case 'channel_unconfirmed':
      return $localize`:@@alert-manager-apiUnconfirmed:Confirm the email address first.`;
    case 'code_recent':
      return $localize`:@@alert-manager-apiCodeRecent:A code was sent just now. Try again in a moment.`;
    case 'address_check_busy':
      return $localize`:@@alert-manager-apiAddressCheckBusy:Other addresses are being checked. Try again in a moment.`;
    case 'code_limit':
      return $localize`:@@alert-manager-apiCodeLimit:Too many codes were requested. Try again later.`;
    case 'invalid_name':
      return $localize`:@@alert-manager-apiInvalidName:Enter a name without line breaks and control characters.`;
    case 'code_invalid':
      return $localize`:@@alert-manager-apiCodeInvalid:The code is not correct.`;
    case 'code_expired':
      return $localize`:@@alert-manager-apiCodeExpired:The code is no longer valid. Request a new one.`;
    case 'address_refused':
      return $localize`:@@alert-manager-apiAddressRefused:This address cannot be reached from the internet.`;
    case 'invalid_email':
      return $localize`:@@alert-manager-apiInvalidEmail:Enter a valid email address.`;
    case 'invalid_url':
      return $localize`:@@alert-manager-apiInvalidUrl:Enter a valid address that starts with https://.`;
  }

  if (Array.isArray(body?.message)) return body.message.join('\n');

  return body?.message || $localize`:@@alert-manager-genericError:The request failed. Please try again.`;
}
