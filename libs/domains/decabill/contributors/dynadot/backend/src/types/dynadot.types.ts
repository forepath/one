export interface DynadotDomainInfo {
  domain_name: string;
  expiration_date?: number | string;
  locked?: string;
  disabled?: string;
  hold?: string;
  registrant_unverified?: string;
  privacy?: string;
  renew_option?: string;
  status?: string;
}

export interface DynadotTldPrice {
  tld: string;
  all_years_register_price?: unknown[];
  all_years_renew_price?: unknown[];
  transfer_price?: unknown;
  support_privacy?: string;
  min_duration?: number;
  restriction?: string;
}

export interface DynadotEnvelope {
  code?: number | string;
  message?: string;
  data?: Record<string, unknown>;
}

export interface DynadotRow {
  record_type?: string;
  record_value1?: string;
  record_value2?: string;
  sub_host?: string;
}

export interface DynadotGlue {
  glue_type?: string;
  dns_main_list?: DynadotRow[];
  dns_sub_list?: DynadotRow[];
}
