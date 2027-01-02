import type { CloudCredential } from '@forepath/shared/backend/util-cloud-providers';

export const VULTR_CREDENTIALS: readonly CloudCredential[] = [
  { key: 'VULTR_API_KEY', name: 'apiKey', label: 'API key', secret: true },
];

/** Names of the regions by id. */
export const VULTR_LOCATIONS: Readonly<Record<string, string>> = {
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
