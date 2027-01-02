import { CloudProviderError } from '@forepath/shared/backend/util-cloud-providers';

import { AWS_TEST_CREDENTIALS, awsError } from '../testing/aws.testing';

import { AwsApiClient } from './aws-api.client';

describe('AwsApiClient', () => {
  const api = new AwsApiClient(AWS_TEST_CREDENTIALS);
  const failWith = (error: unknown) => api.call(() => Promise.reject(error));

  it('keeps one client per region', () => {
    expect(api.ec2('eu-central-1')).toBe(api.ec2('eu-central-1'));
    expect(api.ec2('us-east-1')).not.toBe(api.ec2('eu-central-1'));
  });

  it('always uses the given credentials and endpoint', async () => {
    const { config } = api.ec2('eu-west-1');

    await expect(config.credentials()).resolves.toMatchObject(AWS_TEST_CREDENTIALS);
    await expect(config.region()).resolves.toBe('eu-west-1');
    await expect(config.endpoint?.()).resolves.toMatchObject({ hostname: 'ec2.eu-west-1.amazonaws.com' });
  });

  it('passes answers on', async () => {
    await expect(api.call(async () => 'answer')).resolves.toBe('answer');
  });

  it.each([
    ['AuthFailure', 401, 'credentials'],
    ['SignatureDoesNotMatch', 403, 'credentials'],
    ['UnauthorizedOperation', 403, 'forbidden'],
    ['AccessDeniedException', 400, 'forbidden'],
    ['InvalidInstanceID.NotFound', 400, 'not_found'],
    ['InsufficientInstanceCapacity', 500, 'capacity'],
    ['InvalidParameterValue', 400, 'invalid_input'],
    ['InternalError', 500, 'unavailable'],
  ])('turns %s (HTTP %i) into %s', async (name, status, code) => {
    await expect(failWith(awsError(name, status))).rejects.toMatchObject({ code, providerCode: name });
  });

  it('counts an error without an answer as unavailable', async () => {
    await expect(failWith(new Error('socket hang up'))).rejects.toMatchObject({ code: 'unavailable' });
  });

  it('keeps errors that are already explained', async () => {
    const error = new CloudProviderError('timeout', 'Too slow');

    await expect(failWith(error)).rejects.toBe(error);
  });

  it('explains used up quotas and hides the encoded text of permission errors', async () => {
    await expect(failWith(awsError('AddressLimitExceeded'))).rejects.toThrow('no Elastic IP address left');
    await expect(failWith(awsError('UnauthorizedOperation', 403, 'Encoded message: abc'))).rejects.toThrow(
      /^AWS request failed: the access key lacks a required permission$/,
    );
  });

  it('never repeats the credentials', async () => {
    const text = 'bad key aws-secret-value of AKIAEXAMPLE';

    await expect(failWith(awsError('Other', 400, text))).rejects.toThrow('AWS request failed: bad key *** of ***');
    expect(api.safeMessage(text)).toBe('bad key *** of ***');
    expect(api.safeMessage(undefined)).toBe('');
  });

  it('only ignores what is missing', async () => {
    await expect(api.ignoreMissing(async () => undefined)).resolves.toBe(true);
    await expect(api.ignoreMissing(() => Promise.reject(awsError('InvalidGroup.NotFound')))).resolves.toBe(false);
    await expect(api.ignoreMissing(() => Promise.reject(awsError('DependencyViolation')))).rejects.toMatchObject({
      providerCode: 'DependencyViolation',
    });
  });
});
