export interface DataforestCapacity {
  capacity_status?: 'available' | 'insufficient' | 'unavailable';
  capacity_reason?: string;
}

export interface DataforestModel {
  slug: string;
  name?: string;
  cpu: number;
  memory: number;
  storage: number;
  gpu?: unknown;
  is_selectable?: boolean;
  max_price_per_month?: string;
  price_per_hour?: string;
  max_ipv4_price_per_month?: string;
  ipv4_price_per_hour?: string;
  capacity?: DataforestCapacity;
}

export interface DataforestImageVersion {
  slug: string;
  version?: string;
  display_name?: string;
  is_selectable?: boolean;
  os_family?: string;
  supports_ssh_keys?: boolean;
  supports_user_data?: boolean;
}

export interface DataforestImage {
  slug: string;
  name?: string;
  hardware?: string;
  is_selectable?: boolean;
  versions?: DataforestImageVersion[];
}

export interface DataforestRegion {
  slug: string;
  name?: string;
  city?: string;
  country_code?: string;
  is_active?: boolean;
  lines?: Array<{ slug: string; class?: string; models?: DataforestModel[] }>;
  images?: DataforestImage[];
  ipv4?: DataforestCapacity;
}

export interface DataforestAction {
  id?: string;
  type?: string;
  status?: string;
  resource_type?: string;
  resource_id?: string;
}

export interface DataforestSeed {
  id: string;
  name?: string;
  state?: string;
  line?: string;
  plan?: string;
  image_version?: string;
  location?: { slug?: string };
  ipv4?: Array<{ address?: string; primary_ip?: string }>;
  active_action?: DataforestAction | null;
}

export interface DataforestError {
  code?: string;
  message?: string;
  details?: Array<{ field?: string; message?: string }>;
}
