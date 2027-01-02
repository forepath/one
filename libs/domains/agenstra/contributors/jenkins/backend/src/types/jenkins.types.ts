export interface JenkinsJobNode {
  _class?: string;
  name?: string;
  fullName?: string;
  url?: string;
  jobs?: JenkinsJobNode[];
}

export interface JenkinsBuild {
  number: number;
  url?: string | null;
  building?: boolean;
  result?: string | null;
  timestamp?: number | null;
  duration?: number | null;
  displayName?: string | null;
  fullDisplayName?: string | null;
  actions?: Array<{ lastBuiltRevision?: { SHA1?: string } } | null>;
}

export interface JenkinsQueueItem {
  id: number;
  cancelled?: boolean;
  why?: string | null;
  task?: { name?: string; url?: string } | null;
  executable?: { number?: number; url?: string } | null;
}

export interface JenkinsParameterizedJob {
  _class?: string;
  property?: Array<{ parameterDefinitions?: Array<{ name: string }> } | null>;
}
