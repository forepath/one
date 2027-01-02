export interface GitHubRepo {
  id: number;
  name: string;
  full_name: string;
  default_branch?: string | null;
  html_url?: string | null;
  private?: boolean;
}

export interface GitHubRun {
  id: number;
  name?: string | null;
  display_title?: string | null;
  status?: string | null;
  conclusion?: string | null;
  head_branch?: string | null;
  head_sha?: string | null;
  html_url?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  run_started_at?: string | null;
  event?: string | null;
}

export interface GitHubJob {
  id: number;
  name: string;
  status?: string | null;
  conclusion?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  html_url?: string | null;
}

export interface GitHubInstallationToken {
  fingerprint: string;
  token: string;
  expiresAt: number;
}
