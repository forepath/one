import type { LinodeType } from '../types/linode.types';

export const LINODE_TEST_TOKEN = 'linode-secret';

/** Small, large and a type with a graphics card, which is never offered. */
export const LINODE_TEST_TYPES: LinodeType[] = [
  {
    id: 'g6-nanode-1',
    label: 'Nanode 1GB',
    class: 'nanode',
    disk: 25600,
    memory: 1024,
    vcpus: 1,
    price: { hourly: 0.0075, monthly: 5 },
    region_prices: [{ id: 'br-gru', hourly: 0.0105, monthly: 7 }],
  },
  { id: 'g6-standard-1', label: 'Linode 2GB', class: 'standard', disk: 51200, memory: 2048, vcpus: 1, price: {} },
  { id: 'g1-gpu-1', label: 'GPU', class: 'gpu', disk: 1, memory: 1, vcpus: 1, price: { monthly: 1 } },
];
