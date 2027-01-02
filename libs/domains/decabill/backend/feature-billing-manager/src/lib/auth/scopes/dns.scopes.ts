export const DNS_SCOPES = [
  // DNS: read = zones and records of the caller's services (DNS Manager add-on), write = their records,
  // claimed subdomains and own domains, admin = zone administration and every service's DNS
  'dns:read',
  'dns:write',
  'dns:admin',
] as const;
