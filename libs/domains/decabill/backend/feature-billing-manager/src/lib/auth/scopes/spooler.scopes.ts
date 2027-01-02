export const SPOOLER_SCOPES = [
  // Spooler (background printouts and sends): list jobs, download their files, retry and cancel; also required in
  // addition to the domain scope to spool printouts (labels, inventory documents, effort reports)
  'spooler:admin',
] as const;
