export interface CfEnvelope<T> {
  success?: boolean;
  result?: T;
  errors?: { code?: number; message?: string }[];
  result_info?: { cursor?: string };
}

export interface CfRegistration {
  domain_name: string;
  status?: string;
  expires_at?: string;
  auto_renew?: boolean;
  locked?: boolean;
  privacy_mode?: string;
}

export interface CfWorkflow {
  state?: string;
  completed?: boolean;
  error?: { code?: string } | null;
}

export interface CfCheck {
  name: string;
  registrable?: boolean;
  reason?: string;
  tier?: string;
  pricing?: { currency?: string; registration_cost?: string; renewal_cost?: string };
}

export interface CfExtension {
  metadata?: { name?: string; tld?: string };
  registration_schema?: { required?: string[] };
}
