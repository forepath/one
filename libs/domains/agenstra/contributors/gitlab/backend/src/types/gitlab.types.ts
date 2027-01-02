export interface GitLabPipelineRun {
  id: number;
  iid?: number;
  name?: string | null;
  status?: string | null;
  ref?: string | null;
  sha?: string | null;
  web_url?: string | null;
  created_at?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
}

export interface GitLabJob {
  id: number;
  name: string;
  stage?: string | null;
  status?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
  web_url?: string | null;
}

export interface GitLabProject {
  id: number;
  name: string;
  path_with_namespace: string;
  default_branch?: string | null;
  web_url?: string | null;
  visibility?: string | null;
}
