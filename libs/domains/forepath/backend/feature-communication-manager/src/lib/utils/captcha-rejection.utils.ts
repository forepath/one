import { incrementCounter } from '@forepath/shared/backend/util-otel/metrics';
import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';

import { PublicContactRequestsController } from '../controllers/public-contact-requests.controller';
import { PublicContentReportsController } from '../controllers/public-content-reports.controller';
import { PublicVulnerabilityReportsController } from '../controllers/public-vulnerability-reports.controller';

const CAPTCHA_FORMS = new Map<unknown, string>([
  [PublicContactRequestsController, 'contact_request'],
  [PublicContentReportsController, 'content_report'],
  [PublicVulnerabilityReportsController, 'vulnerability_report'],
]);

/** Public form of a guarded route (`other` for anything else): never the path, body or client data. */
export function captchaFormLabel(context: ExecutionContext | undefined): string {
  try {
    return CAPTCHA_FORMS.get(context?.getClass()) ?? 'other';
  } catch {
    return 'other';
  }
}

/**
 * Turnstile `exceptionFactory` of the communication app: counts the rejection as
 * `communication.captcha_rejected{form,reason}` and returns the same 401 as before.
 */
export function createCaptchaRejectedException(reason: string, context?: ExecutionContext): Error {
  const missing = reason === 'missing';

  incrementCounter('forepath.communication', 'communication.captcha_rejected', {
    form: captchaFormLabel(context),
    reason: missing ? 'missing' : 'invalid',
  });

  return new UnauthorizedException(missing ? 'Captcha verification is required.' : 'Captcha verification failed.');
}
