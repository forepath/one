export interface LinodeResponse<T> {
  status: number;
  data: T;
  headers?: Record<string, unknown>;
}

export interface LinodeType {
  id: string;
  label: string;
  class: string;
  disk: number;
  memory: number;
  vcpus: number;
  price: { hourly?: number; monthly?: number };
  region_prices?: Array<{ id: string; hourly?: number; monthly?: number }>;
}

export interface LinodeInstance {
  id: number;
  label: string;
  status: string;
  ipv4?: string[];
  region?: string;
  type?: string;
  image?: string | null;
}

export interface LinodeDisk {
  id: number;
  size: number;
  status: string;
  filesystem: string;
}

export interface LinodeImage {
  id: string;
  label: string;
  deprecated: boolean;
  capabilities?: string[];
}
