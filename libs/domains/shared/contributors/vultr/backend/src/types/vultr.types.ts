export interface VultrPlan {
  id: string;
  vcpu_count: number;
  ram: number;
  disk: number;
  monthly_cost: number;
  hourly_cost?: number;
  type: string;
  locations: string[];
  location_cost?: Record<string, { monthly_cost?: number; hourly_cost?: number }> | null;
  deploy_ondemand?: boolean;
}

export interface VultrInstance {
  id: string;
  label?: string;
  hostname?: string;
  main_ip?: string;
  internal_ip?: string;
  region?: string;
  plan?: string;
  os_id?: number;
  status?: string;
  power_status?: string;
  server_status?: string;
}

export interface VultrOs {
  id: number;
  name: string;
  arch: string;
  family: string;
}
