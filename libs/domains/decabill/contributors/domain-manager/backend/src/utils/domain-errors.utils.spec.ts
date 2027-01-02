import { RegistrarError } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ConflictException, HttpException } from '@nestjs/common';

import {
  domainBadRequest,
  domainConflict,
  domainNotSupported,
  isAccessProblem,
  isAccountProblem,
  toDomainHttpException,
} from './domain-errors.utils';

const answerOf = (error: RegistrarError, hideAccount?: boolean): unknown =>
  (toDomainHttpException(error, hideAccount) as HttpException).getResponse();

describe('errors of domains', () => {
  it('have stable codes', () => {
    const refused = domainBadRequest('contactIncomplete', 'Incomplete', { contactId: 'c1' });

    expect(refused).toBeInstanceOf(BadRequestException);
    expect(refused.getResponse()).toMatchObject({ code: 'DOMAIN_CONTACT_INCOMPLETE', contactId: 'c1' });
    expect(domainConflict('busy', 'Busy')).toBeInstanceOf(ConflictException);
    expect(domainNotSupported().getResponse()).toMatchObject({ code: 'DOMAIN_NOT_SUPPORTED' });
  });

  it('tell problems of the account from those of the order', () => {
    expect(isAccountProblem('insufficient_balance')).toBe(true);
    expect(isAccountProblem('invalid_contact')).toBe(false);
    expect(isAccessProblem('ip_not_allowed')).toBe(true);
    expect(isAccessProblem('insufficient_balance')).toBe(false);
  });

  it('never repeat the text of the registrar', () => {
    const refused = answerOf(new RegistrarError('raw', 'refused', 'rejected'));

    expect(refused).toMatchObject({
      statusCode: 400,
      reason: 'rejected',
      message: 'The registrar refused the request',
    });
    expect(answerOf(new RegistrarError('raw', 'refused', 'rate_limited'))).toMatchObject({ statusCode: 503 });
    expect(answerOf(new RegistrarError('raw', 'unknown', 'unreachable'))).toMatchObject({ statusCode: 503 });
  });

  it('hide trouble with the account of the operator', () => {
    const error = new RegistrarError('raw', 'refused', 'credentials_rejected');

    expect(answerOf(error, true)).toMatchObject({ statusCode: 503, reason: 'unreachable' });
    expect(answerOf(error)).toMatchObject({ statusCode: 400, reason: 'credentials_rejected' });
  });

  it('leave other errors as they are', () => {
    const error = new Error('other');

    expect(toDomainHttpException(error)).toBe(error);
  });
});
