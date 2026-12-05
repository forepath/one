const incrementCounter = jest.fn();

jest.mock('@forepath/shared/backend/util-otel/metrics', () => ({ incrementCounter }));

import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';

import { PublicContactRequestsController } from '../controllers/public-contact-requests.controller';
import { PublicContentReportsController } from '../controllers/public-content-reports.controller';
import { PublicVulnerabilityReportsController } from '../controllers/public-vulnerability-reports.controller';

import { captchaFormLabel, createCaptchaRejectedException } from './captcha-rejection.utils';

function contextFor(controller: unknown): ExecutionContext {
  return { getClass: () => controller } as unknown as ExecutionContext;
}

describe('captcha rejection utils', () => {
  beforeEach(() => jest.clearAllMocks());

  it('maps the guarded controllers to form labels', () => {
    expect(captchaFormLabel(contextFor(PublicContactRequestsController))).toBe('contact_request');
    expect(captchaFormLabel(contextFor(PublicContentReportsController))).toBe('content_report');
    expect(captchaFormLabel(contextFor(PublicVulnerabilityReportsController))).toBe('vulnerability_report');
    expect(captchaFormLabel(contextFor(class Unknown {}))).toBe('other');
    expect(captchaFormLabel(undefined)).toBe('other');
  });

  it('returns the previous 401 responses and counts the rejection', () => {
    const missing = createCaptchaRejectedException('missing', contextFor(PublicContactRequestsController));
    const invalid = createCaptchaRejectedException('invalid', contextFor(PublicContentReportsController));

    expect(missing).toBeInstanceOf(UnauthorizedException);
    expect(missing.message).toBe('Captcha verification is required.');
    expect(invalid).toBeInstanceOf(UnauthorizedException);
    expect(invalid.message).toBe('Captcha verification failed.');
    expect(incrementCounter).toHaveBeenCalledWith('forepath.communication', 'communication.captcha_rejected', {
      form: 'contact_request',
      reason: 'missing',
    });
    expect(incrementCounter).toHaveBeenCalledWith('forepath.communication', 'communication.captcha_rejected', {
      form: 'content_report',
      reason: 'invalid',
    });
  });
});
