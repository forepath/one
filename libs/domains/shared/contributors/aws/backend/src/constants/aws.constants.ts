import type { CloudCredential } from '@forepath/shared/backend/util-cloud-providers';

/**
 * Names of their own: the usual `AWS_*` variables may already belong to another client of the process, such as the
 * file storage, and must never be used for servers by accident.
 */
export const AWS_CREDENTIALS: readonly CloudCredential[] = [
  { key: 'AWS_PROVISIONING_ACCESS_KEY_ID', name: 'accessKeyId', label: 'Access key ID', secret: true },
  { key: 'AWS_PROVISIONING_SECRET_ACCESS_KEY', name: 'secretAccessKey', label: 'Secret access key', secret: true },
];

/** Names of the regions by id. */
export const AWS_LOCATIONS: Readonly<Record<string, string>> = {
  'af-south-1': 'Cape Town',
  'ap-east-1': 'Hong Kong',
  'ap-northeast-1': 'Tokyo',
  'ap-northeast-2': 'Seoul',
  'ap-northeast-3': 'Osaka',
  'ap-south-1': 'Mumbai',
  'ap-south-2': 'Hyderabad',
  'ap-southeast-1': 'Singapore',
  'ap-southeast-2': 'Sydney',
  'ap-southeast-3': 'Jakarta',
  'ap-southeast-4': 'Melbourne',
  'ca-central-1': 'Montreal',
  'ca-west-1': 'Calgary',
  'eu-central-1': 'Frankfurt',
  'eu-central-2': 'Zurich',
  'eu-north-1': 'Stockholm',
  'eu-south-1': 'Milan',
  'eu-south-2': 'Spain',
  'eu-west-1': 'Ireland',
  'eu-west-2': 'London',
  'eu-west-3': 'Paris',
  'il-central-1': 'Tel Aviv',
  'me-central-1': 'UAE',
  'me-south-1': 'Bahrain',
  'sa-east-1': 'São Paulo',
  'us-east-1': 'N. Virginia',
  'us-east-2': 'Ohio',
  'us-west-1': 'N. California',
  'us-west-2': 'Oregon',
};

export const REGION_ID = /^(?:af|ap|ca|eu|il|me|mx|sa|us)-[a-z]{2,12}-\d$/;
export const INSTANCE_TYPE = /^[a-z][a-z0-9-]{0,20}\.[a-z0-9-]{1,20}$/;
export const DEFAULT_REGION = 'eu-central-1';
export const SERVER_TAG = 'cloud-server';
export const STOP_TIMEOUT_MS = 10 * 60_000;
