import { EC2Client } from '@aws-sdk/client-ec2';
import {
  CloudProviderError,
  type CloudProviderErrorCode,
  codeForHttpStatus,
  safeProviderMessage,
} from '@forepath/shared/backend/util-cloud-providers';

import { type AwsClientConfig } from '../types/aws.types';

const REJECTED_CREDENTIAL_ERRORS = new Set([
  'AuthFailure',
  'InvalidClientTokenId',
  'SignatureDoesNotMatch',
  'UnrecognizedClientException',
  'IncompleteSignature',
  'InvalidAccessKeyId',
  'MissingAuthenticationToken',
]);
const CAPACITY_ERRORS = new Set([
  'InsufficientInstanceCapacity',
  'InsufficientFreeAddressesInSubnet',
  'InsufficientCapacity',
  'Unsupported',
]);
/** Errors with a clearer explanation than AWS gives. */
const EXPLANATIONS: Readonly<Record<string, string>> = {
  AddressLimitExceeded:
    'the account has no Elastic IP address left in this region (raise the EC2-VPC Elastic IPs quota)',
  VcpuLimitExceeded: 'the vCPU quota of the account is used up in this region',
  InstanceLimitExceeded: 'the instance quota of the account is used up in this region',
  OptInRequired: 'the region or image is not enabled in this AWS account',
};

/** Access to one account. The clients of AWS are created per region and always with the credentials of the account. */
export class AwsApiClient {
  private readonly credentials: { accessKeyId: string; secretAccessKey: string };
  private readonly ec2Clients = new Map<string, EC2Client>();

  constructor({ accessKeyId, secretAccessKey }: { accessKeyId: string; secretAccessKey: string }) {
    // Always explicit: the SDK would otherwise look for credentials of the host.
    this.credentials = { accessKeyId, secretAccessKey };
  }

  /** Lowest-level access for one region; the endpoint is fixed so host-wide endpoint overrides never apply. */
  ec2(region: string): EC2Client {
    let client = this.ec2Clients.get(region);

    if (!client) {
      client = new EC2Client(this.clientConfig(region, `https://ec2.${region}.amazonaws.com`));
      this.ec2Clients.set(region, client);
    }

    return client;
  }

  clientConfig(region: string, endpoint: string): AwsClientConfig {
    return {
      region,
      endpoint,
      credentials: this.credentials,
      maxAttempts: 4,
      requestHandler: { connectionTimeout: 10_000, requestTimeout: 30_000 },
    };
  }

  async call<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      throw this.toError(error);
    }
  }

  async ignoreMissing(action: () => Promise<unknown>): Promise<boolean> {
    try {
      await this.call(action);

      return true;
    } catch (error) {
      if (error instanceof CloudProviderError && error.code === 'not_found') {
        return false;
      }

      throw error;
    }
  }

  /** Text of AWS without the credentials. */
  safeMessage(message: string | undefined): string {
    return safeProviderMessage(message, [this.credentials.accessKeyId, this.credentials.secretAccessKey]);
  }

  private toError(error: unknown): CloudProviderError {
    if (error instanceof CloudProviderError) {
      return error;
    }

    const { name, message, $metadata } = error as {
      name?: string;
      message?: string;
      $metadata?: { httpStatusCode?: number };
    };
    const providerCode = name ?? 'Error';
    const secrets = [this.credentials.accessKeyId, this.credentials.secretAccessKey];
    const detail = EXPLANATIONS[providerCode] ?? safeProviderMessage(message, secrets);
    let code: CloudProviderErrorCode = codeForHttpStatus($metadata?.httpStatusCode);

    if (REJECTED_CREDENTIAL_ERRORS.has(providerCode)) {
      code = 'credentials';
    } else if (/^(UnauthorizedOperation|AccessDenied)/.test(providerCode)) {
      code = 'forbidden';
    } else if (/NotFound$/.test(providerCode)) {
      code = 'not_found';
    } else if (CAPACITY_ERRORS.has(providerCode)) {
      code = 'capacity';
    }

    // Permission errors carry an encoded blob that helps nobody.
    return code === 'forbidden'
      ? new CloudProviderError(code, 'AWS request failed: the access key lacks a required permission', providerCode)
      : new CloudProviderError(code, `AWS request failed: ${detail || providerCode}`, providerCode);
  }
}
