import { isIP } from 'node:net';
import { domainToASCII } from 'node:url';

import {
  DNS_CUSTOM_LABEL_PATTERN,
  DNS_RECORD_CONTENT_MAX_LENGTH,
  DNS_RECORD_TTL_AUTO,
  DNS_RECORD_TTL_MAX,
  DNS_RECORD_TTL_MIN,
  DNS_RECORD_TYPES,
  DNS_TXT_CONTENT_MAX_LENGTH,
  RESERVED_DNS_LABELS,
  type DnsRecordType,
} from '../constants/dns.constants';

const MAX_FQDN_LENGTH = 253;
/** Service labels (`_acme-challenge`, `_sip._tcp`) are allowed inside a name, besides host labels and `*`. */
const LABEL_CHARS_PATTERN = /^[a-z0-9-]{1,63}$/;
const SERVICE_LABEL_CHARS_PATTERN = /^[a-z0-9_-]{1,62}$/;

/** Single-label host name (RFC 1123), lower case: 1-63 characters, no leading / trailing hyphen. */
export function isDnsLabel(label: string): boolean {
  return LABEL_CHARS_PATTERN.test(label) && !label.startsWith('-') && !label.endsWith('-');
}

/** Label of a record name: `*`, a host label or a service label (`_acme-challenge`, `_tcp`). */
function isRecordNameLabel(label: string): boolean {
  if (label === '*') {
    return true;
  }

  const body = label.startsWith('_') ? label.slice(1) : label;

  return SERVICE_LABEL_CHARS_PATTERN.test(body) && /^[a-z0-9]/.test(body) && /[a-z0-9]$/.test(body);
}

/**
 * Normalizes a domain name: trims, lower-cases, removes a trailing dot and converts IDN to punycode.
 * Returns `null` for anything that is not a syntactically valid domain name (at least two labels).
 */
export function normalizeZoneName(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') {
    return null;
  }

  const trimmed = raw.trim().toLowerCase().replace(/\.$/, '');

  if (!trimmed || trimmed.length > MAX_FQDN_LENGTH || /[\s/:@]/.test(trimmed)) {
    return null;
  }

  const ascii = domainToASCII(trimmed);

  if (!ascii || ascii.length > MAX_FQDN_LENGTH) {
    return null;
  }

  const labels = ascii.split('.');

  if (labels.length < 2 || !labels.every((label) => isDnsLabel(label))) {
    return null;
  }

  // The top-level label is never purely numeric (rules out IPv4 addresses).
  if (/^\d+$/.test(labels.at(-1) ?? '')) {
    return null;
  }

  return ascii;
}

/**
 * Resolves a record name entered relative to `root` (`@` / empty = the root itself, `www` = `www.<root>`)
 * or as an absolute name (ending with `.<root>` or a trailing dot). Returns the lower-case FQDN, or `null`
 * when the name is malformed or would leave the `root` subtree.
 */
export function resolveRecordName(raw: string | null | undefined, root: string): string | null {
  const normalizedRoot = root.toLowerCase();
  const value = (raw ?? '').trim().toLowerCase();

  if (value === '' || value === '@') {
    return normalizedRoot;
  }

  let fqdn: string;

  if (value.endsWith('.')) {
    fqdn = value.slice(0, -1);
  } else if (value === normalizedRoot || value.endsWith(`.${normalizedRoot}`)) {
    fqdn = value;
  } else {
    fqdn = `${value}.${normalizedRoot}`;
  }

  const asciiLabels = fqdn
    .split('.')
    .map((label) => (label === '*' || label.startsWith('_') ? label : toAsciiLabel(label)));

  if (asciiLabels.some((label) => label === null)) {
    return null;
  }

  fqdn = asciiLabels.join('.');

  if (fqdn.length > MAX_FQDN_LENGTH || !isWithinRoot(fqdn, normalizedRoot)) {
    return null;
  }

  const relativeLabels = relativeLabelsOf(fqdn, normalizedRoot);

  if (!relativeLabels.every((label) => isRecordNameLabel(label))) {
    return null;
  }

  // A wildcard is only valid as the left-most label.
  if (relativeLabels.slice(1).includes('*')) {
    return null;
  }

  return fqdn;
}

function toAsciiLabel(label: string): string | null {
  if (!label) {
    return null;
  }

  const ascii = domainToASCII(`${label}.invalid`);

  if (!ascii) {
    return null;
  }

  return ascii.slice(0, -'.invalid'.length);
}

/** Whether `fqdn` equals `root` or is a name below it (label boundary aware). */
export function isWithinRoot(fqdn: string, root: string): boolean {
  const name = fqdn.toLowerCase().replace(/\.$/, '');
  const base = root.toLowerCase().replace(/\.$/, '');

  return name === base || name.endsWith(`.${base}`);
}

function relativeLabelsOf(fqdn: string, root: string): string[] {
  if (fqdn === root) {
    return [];
  }

  return fqdn.slice(0, -(root.length + 1)).split('.');
}

/** Relative display name (`@` for the root). */
export function toRelativeRecordName(fqdn: string, root: string): string {
  const name = fqdn.toLowerCase().replace(/\.$/, '');
  const base = root.toLowerCase();

  if (name === base) {
    return '@';
  }

  return name.endsWith(`.${base}`) ? name.slice(0, -(base.length + 1)) : name;
}

/** Whether a customer may claim `label` as a subdomain of a shared zone. */
export function validateCustomSubdomainLabel(raw: string | null | undefined): { label: string } | { error: string } {
  const label = (raw ?? '').trim().toLowerCase();

  if (!DNS_CUSTOM_LABEL_PATTERN.test(label) || label.includes('--')) {
    return {
      error:
        'The subdomain must have 3 to 63 characters (letters, digits, single hyphens) and must not start or end with a hyphen',
    };
  }

  if (
    RESERVED_DNS_LABELS.includes(label) ||
    /^ns\d+$/.test(label) ||
    /^mx\d+$/.test(label) ||
    label.startsWith('xn--')
  ) {
    return { error: 'This subdomain is reserved' };
  }

  return { label };
}

export function isDnsRecordType(value: unknown): value is DnsRecordType {
  return typeof value === 'string' && (DNS_RECORD_TYPES as readonly string[]).includes(value);
}

export function isValidDnsTtl(ttl: number): boolean {
  return (
    Number.isInteger(ttl) && (ttl === DNS_RECORD_TTL_AUTO || (ttl >= DNS_RECORD_TTL_MIN && ttl <= DNS_RECORD_TTL_MAX))
  );
}

const TARGET_LABEL_PATTERN = /^[a-z0-9_][a-z0-9_-]{0,62}$/;

/** Host name target (CNAME / NS / MX / SRV): at least two labels, each 1-63 characters, at most 253 in total. */
function normalizeHostnameTarget(raw: string): string | null {
  const value = raw.trim().toLowerCase().replace(/\.$/, '');

  if (!value || value.length > MAX_FQDN_LENGTH) {
    return null;
  }

  const ascii = domainToASCII(value) || value;
  const labels = ascii.split('.');

  if (ascii.length > MAX_FQDN_LENGTH || labels.length < 2) {
    return null;
  }

  const valid = labels.every(
    (label, index) =>
      TARGET_LABEL_PATTERN.test(label) &&
      !label.endsWith('-') &&
      (index > 0 || !label.startsWith('-')) &&
      (index === labels.length - 1 ? /^[a-z0-9-]+$/.test(label) && !label.startsWith('-') : true),
  );

  return valid ? ascii : null;
}

export interface NormalizedDnsRecordInput {
  content: string;
  priority?: number;
}

/**
 * Validates and normalizes record content per type. Returns an error message for invalid content.
 * Content never contains control characters; hostname targets are stored without the trailing dot.
 */
export function normalizeDnsRecordContent(
  type: DnsRecordType,
  rawContent: string | null | undefined,
  priority?: number | null,
): NormalizedDnsRecordInput | { error: string } {
  const content = typeof rawContent === 'string' ? rawContent.trim() : '';

  if (!content) {
    return { error: 'Record content is required' };
  }

  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(content)) {
    return { error: 'Record content must not contain control characters' };
  }

  if (content.length > DNS_RECORD_CONTENT_MAX_LENGTH) {
    return { error: 'Record content is too long' };
  }

  if (type === 'CNAME' || type === 'NS') {
    const target = normalizeHostnameTarget(content);

    return target ? { content: target } : { error: `A ${type} record needs a host name` };
  }

  switch (type) {
    case 'A':
      return isIP(content) === 4 ? { content } : { error: 'An A record needs an IPv4 address' };
    case 'AAAA':
      return isIP(content) === 6
        ? { content: content.toLowerCase() }
        : { error: 'An AAAA record needs an IPv6 address' };

    case 'MX': {
      const target = normalizeHostnameTarget(content);

      if (!target) {
        return { error: 'An MX record needs a mail server host name' };
      }

      if (!isValidPriority(priority)) {
        return { error: 'An MX record needs a priority between 0 and 65535' };
      }

      return { content: target, priority: priority as number };
    }

    case 'TXT':
      return content.length <= DNS_TXT_CONTENT_MAX_LENGTH ? { content } : { error: 'TXT content is too long' };

    case 'SRV': {
      // weight port target (priority separate)
      const parts = content.split(/\s+/);

      if (parts.length !== 3 || !isValidPriority(priority)) {
        return { error: 'An SRV record needs a priority and "weight port target"' };
      }

      const [weight, port, rawTarget] = parts as [string, string, string];
      const target = rawTarget === '.' ? '.' : normalizeHostnameTarget(rawTarget);

      if (!isUint16(weight) || !isUint16(port) || Number(port) === 0 || !target) {
        return { error: 'An SRV record needs "weight port target" (weight 0-65535, port 1-65535)' };
      }

      return { content: `${Number(weight)} ${Number(port)} ${target}`, priority: priority as number };
    }

    case 'CAA': {
      const match = /^(\d{1,3})\s+(issue|issuewild|iodef)\s+"?([^"]*)"?$/i.exec(content);

      if (!match || Number(match[1]) > 255 || !match[3]) {
        return { error: 'A CAA record needs "flags tag value" (tag: issue, issuewild or iodef)' };
      }

      return { content: `${Number(match[1])} ${(match[2] ?? '').toLowerCase()} "${match[3]}"` };
    }
  }
}

function isUint16(value: string): boolean {
  return /^\d{1,5}$/.test(value) && Number(value) <= 65_535;
}

function isValidPriority(priority: number | null | undefined): boolean {
  return typeof priority === 'number' && Number.isInteger(priority) && priority >= 0 && priority <= 65_535;
}
