export const PROJECTS_SCOPES = [
  // Projects; admin: project management, effort reports, billing time
  'projects:read',
  'projects:admin',
  // Project milestones / time entries / tickets / ticket attachments; writes (except comments) are admin-only
  'milestones:read',
  'milestones:admin',
  'time_entries:read',
  'time_entries:admin',
  'tickets:read',
  'tickets:write',
  'tickets:admin',
  'attachments:read',
  'attachments:admin',
] as const;
