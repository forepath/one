export interface CloudflareEnvelope<T> {
  success?: boolean;
  result: T;
  errors?: Array<{ code?: number; message?: string }>;
  result_info?: { page?: number; total_pages?: number };
}

export interface CloudflareZone {
  id: string;
  name: string;
  status?: string;
  name_servers?: string[];
  account?: { id?: string };
}

export interface CloudflareDnssec {
  status?: string;
  key_tag?: number | null;
  algorithm?: string | null;
  digest_type?: string | null;
  digest?: string | null;
  public_key?: string | null;
}

export interface CloudflareRecord {
  id: string;
  type: string;
  name: string;
  content: string;
  ttl: number;
  priority?: number;
  proxied?: boolean;
  data?: { weight?: number; port?: number; target?: string; flags?: number; tag?: string; value?: string };
}
