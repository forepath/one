import { type FakeResponse, fakeHttp } from '@forepath/shared/backend/util-cloud-providers/testing';
import type { AxiosRequestConfig } from 'axios';

import type {
  DataforestImage,
  DataforestImageVersion,
  DataforestModel,
  DataforestRegion,
  DataforestSeed,
} from '../types/dataforest.types';

export const DATAFOREST_TEST_TOKEN = 'dataforest-secret-token';
export const DATAFOREST_TEST_PROJECT = '550e8400-e29b-41d4-a716-446655440001';
export const TEST_SEED = '550e8400-e29b-41d4-a716-446655440000';
export const TEST_ACTION = '660e8400-e29b-41d4-a716-446655440001';
export const TEST_SSH_KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGJ1bW15a2V5ZHVtbXlrZXlkdW1teWtleWR1bW15a2V5 test';
export const TEST_DEBIAN = 'images/debian/versions/debian-v13';

export function dataforestError(status: number, code: string, message = code, extra = {}): FakeResponse {
  return { status, data: { code, message, ...extra } };
}

export const testModel = (slug: string, extra = {}): DataforestModel => ({
  slug,
  name: slug,
  cpu: 1,
  memory: 2,
  storage: 20,
  gpu: null,
  is_selectable: true,
  max_price_per_month: '3.0672',
  price_per_hour: '0.004914',
  max_ipv4_price_per_month: '0.5',
  ipv4_price_per_hour: '0.000801',
  capacity: { capacity_status: 'available' },
  ...extra,
});
const image = (slug: string, name: string, versions: DataforestImageVersion[], extra = {}): DataforestImage => ({
  slug,
  name,
  hardware: 'generic',
  is_selectable: true,
  versions: versions.map((version) => ({
    is_selectable: true,
    os_family: 'linux',
    supports_ssh_keys: true,
    supports_user_data: true,
    ...version,
  })),
  ...extra,
});

export const TEST_REGION: DataforestRegion = {
  slug: 'fra01',
  name: 'Frankfurt 1',
  city: 'Frankfurt',
  country_code: 'DE',
  is_active: true,
  ipv4: { capacity_status: 'available' },
  lines: [
    {
      slug: 'entry',
      class: 'shared',
      models: [testModel('entry-c1-m2-s20'), testModel('hidden', { is_selectable: false })],
    },
    {
      slug: 'basic',
      class: 'shared',
      models: [testModel('basic-c8-m16-s240', { capacity: { capacity_status: 'insufficient' } })],
    },
    { slug: 'gpu', class: 'gpu', models: [testModel('gpu-1', { gpu: { count: 1 } })] },
  ],
  images: [
    image('debian', 'Debian', [{ slug: TEST_DEBIAN, version: '13', display_name: '13 (Trixie)' }]),
    image('ubuntu', 'Ubuntu', [
      { slug: 'images/ubuntu/versions/ubuntu-v2604', version: 'v2604', display_name: '26.04 LTS' },
      { slug: 'images/ubuntu/versions/ubuntu-old', version: '22.04', is_selectable: false },
    ]),
    image('alma-linux', 'AlmaLinux', [{ slug: 'images/alma-linux/versions/alma-9', version: '9.6' }]),
    image('windows-server', 'Windows', [{ slug: 'images/w/versions/2025', version: '2025', os_family: 'windows' }]),
    image('ubuntu-gpu', 'Ubuntu GPU', [{ slug: 'images/ubuntu-gpu/versions/v2404', version: '24.04' }], {
      hardware: 'gpu',
    }),
  ],
};
export const testSeed = (extra = {}): DataforestSeed => ({
  id: TEST_SEED,
  name: 'web',
  state: 'running',
  line: 'entry',
  plan: 'entry-c1-m2-s20',
  image_version: TEST_DEBIAN,
  location: { slug: 'fra01' },
  ipv4: [{ address: '203.0.113.70', primary_ip: '203.0.113.70' }],
  active_action: null,
  ...extra,
});

/** Answers the catalog; everything else goes to the handler. */
export function fakeDataforest(
  handler: (request: string, config: AxiosRequestConfig) => FakeResponse | undefined = () => undefined,
): ReturnType<typeof fakeHttp> {
  return fakeHttp((method, url, config) => {
    const request = `${method} ${url.replace('https://api.dataforest.net/api/v1/public', '')}`;
    const answer = handler(request, config);

    if (answer) return answer;

    if (request === 'GET /regions') {
      return {
        data: {
          data: [
            { slug: 'fra01', name: 'Frankfurt 1', city: 'Frankfurt', country_code: 'DE', is_active: true },
            { slug: 'old01', is_active: false },
          ],
          meta: { total_pages: 1 },
        },
      };
    }

    return request === 'GET /regions/fra01' ? { data: { data: TEST_REGION } } : dataforestError(404, 'ERR_NOT_FOUND');
  });
}
