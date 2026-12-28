import type { ProvisioningGeographyProviderId } from './provider-location.types';

/** Static Hetzner location labels aligned with billing provider config schema enums. */
export const HETZNER_LOCATION_FALLBACK_LABELS: Record<string, string> = {
  fsn1: 'Falkenstein',
  nbg1: 'Nuremberg',
  hel1: 'Helsinki',
  ash: 'Ashburn',
  hil: 'Hillsboro',
  sin: 'Singapore',
};

/** Static DigitalOcean region labels aligned with billing provider config schema enums. */
export const DIGITALOCEAN_REGION_FALLBACK_LABELS: Record<string, string> = {
  ams3: 'Amsterdam 3',
  blr1: 'Bangalore 1',
  fra1: 'Frankfurt 1',
  lon1: 'London 1',
  nyc1: 'New York 1',
  nyc3: 'New York 3',
  sfo2: 'San Francisco 2',
  sfo3: 'San Francisco 3',
  sgp1: 'Singapore 1',
  syd1: 'Sydney 1',
  tor1: 'Toronto 1',
};

/** Static Vultr region labels. */
export const VULTR_REGION_FALLBACK_LABELS: Record<string, string> = {
  ams: 'Amsterdam',
  atl: 'Atlanta',
  blr: 'Bangalore',
  bom: 'Mumbai',
  cdg: 'Paris',
  del: 'Delhi NCR',
  dfw: 'Dallas',
  ewr: 'New Jersey',
  fra: 'Frankfurt',
  hnl: 'Honolulu',
  icn: 'Seoul',
  itm: 'Osaka',
  jnb: 'Johannesburg',
  lax: 'Los Angeles',
  lhr: 'London',
  mad: 'Madrid',
  man: 'Manchester',
  mel: 'Melbourne',
  mex: 'Mexico City',
  mia: 'Miami',
  mxp: 'Milan',
  nrt: 'Tokyo',
  ord: 'Chicago',
  sao: 'São Paulo',
  scl: 'Santiago',
  sea: 'Seattle',
  sgp: 'Singapore',
  sjc: 'Silicon Valley',
  sto: 'Stockholm',
  syd: 'Sydney',
  tlv: 'Tel Aviv',
  waw: 'Warsaw',
  yto: 'Toronto',
};

/** Static Akamai (Linode) region labels. */
export const LINODE_REGION_FALLBACK_LABELS: Record<string, string> = {
  'ap-northeast': 'Tokyo 2, JP',
  'ap-south': 'Singapore, SG',
  'ap-southeast': 'Sydney, AU',
  'ap-west': 'Mumbai, IN',
  'au-mel': 'Melbourne, AU',
  'br-gru': 'Sao Paulo, BR',
  'ca-central': 'Toronto, CA',
  'de-fra-2': 'Frankfurt 2, DE',
  'es-mad': 'Madrid, ES',
  'eu-central': 'Frankfurt, DE',
  'eu-west': 'London, UK',
  'fr-par': 'Paris, FR',
  'fr-par-2': 'Paris 2, FR',
  'gb-lon': 'London 2, UK',
  'id-cgk': 'Jakarta, ID',
  'in-bom-2': 'Mumbai 2, IN',
  'in-maa': 'Chennai, IN',
  'it-mil': 'Milan, IT',
  'jp-osa': 'Osaka, JP',
  'jp-tyo-3': 'Tokyo 3, JP',
  'nl-ams': 'Amsterdam, NL',
  'se-sto': 'Stockholm, SE',
  'sg-sin-2': 'Singapore 2, SG',
  'us-central': 'Dallas, TX',
  'us-east': 'Newark, NJ',
  'us-iad': 'Washington, DC',
  'us-iad-2': 'Washington 2, DC',
  'us-lax': 'Los Angeles, CA',
  'us-mia': 'Miami, FL',
  'us-ord': 'Chicago, IL',
  'us-sea': 'Seattle, WA',
  'us-southeast': 'Atlanta, GA',
  'us-west': 'Fremont, CA',
};

/** Static AWS region labels. */
export const AWS_REGION_FALLBACK_LABELS: Record<string, string> = {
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

/** Static Azure region labels. */
export const AZURE_REGION_FALLBACK_LABELS: Record<string, string> = {
  australiaeast: 'Australia East',
  brazilsouth: 'Brazil South',
  canadacentral: 'Canada Central',
  canadaeast: 'Canada East',
  centralindia: 'Central India',
  centralus: 'Central US',
  eastasia: 'East Asia',
  eastus: 'East US',
  eastus2: 'East US 2',
  francecentral: 'France Central',
  germanywestcentral: 'Germany West Central',
  israelcentral: 'Israel Central',
  italynorth: 'Italy North',
  japaneast: 'Japan East',
  japanwest: 'Japan West',
  koreacentral: 'Korea Central',
  mexicocentral: 'Mexico Central',
  northcentralus: 'North Central US',
  northeurope: 'North Europe',
  norwayeast: 'Norway East',
  polandcentral: 'Poland Central',
  qatarcentral: 'Qatar Central',
  southafricanorth: 'South Africa North',
  southcentralus: 'South Central US',
  southeastasia: 'Southeast Asia',
  southindia: 'South India',
  spaincentral: 'Spain Central',
  swedencentral: 'Sweden Central',
  switzerlandnorth: 'Switzerland North',
  uaenorth: 'UAE North',
  uksouth: 'UK South',
  ukwest: 'UK West',
  westcentralus: 'West Central US',
  westeurope: 'West Europe',
  westus: 'West US',
  westus2: 'West US 2',
  westus3: 'West US 3',
};

/** Static dataforest region labels. */
export const DATAFOREST_REGION_FALLBACK_LABELS: Record<string, string> = {
  fra01: 'Frankfurt 1',
};

export function getProviderLocationFallbackLabels(
  providerId: ProvisioningGeographyProviderId | string,
): Record<string, string> {
  if (providerId === 'hetzner') {
    return HETZNER_LOCATION_FALLBACK_LABELS;
  }

  if (providerId === 'digital-ocean') {
    return DIGITALOCEAN_REGION_FALLBACK_LABELS;
  }

  switch (providerId) {
    case 'vultr':
      return VULTR_REGION_FALLBACK_LABELS;
    case 'linode':
      return LINODE_REGION_FALLBACK_LABELS;
    case 'aws':
      return AWS_REGION_FALLBACK_LABELS;
    case 'azure':
      return AZURE_REGION_FALLBACK_LABELS;
    case 'dataforest':
      return DATAFOREST_REGION_FALLBACK_LABELS;
    default:
      return {};
  }
}
