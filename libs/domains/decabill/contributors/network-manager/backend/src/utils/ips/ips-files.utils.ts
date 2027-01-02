import { createHash } from 'node:crypto';

import type { NetworkChangeFile } from '@decabill/network-manager-api';

import { PROTECTION_SOURCES } from '../../constants/network-ips-scripts.constants';
import {
  NETWORK_IPS_ACTION_FILE,
  NETWORK_IPS_JAIL_FILE,
  NETWORK_IPS_JAIL_PREFIX,
  NETWORK_IPS_MANUAL_FILTER_FILE,
  NETWORK_IPS_MANUAL_KEY,
  NETWORK_IPS_NFT_TABLE,
  NETWORK_IPS_SOURCES_FILE,
  NETWORK_IPS_TABLE_FILE,
  type NetworkIpsProtectionKey,
} from '../../constants/network-ips.constants';
import type {
  IpsHostService,
  IpsRenderInput,
  NetworkIpsConfig,
  NetworkIpsProtection,
} from '../../types/network-ips.types';

import { buildIpsTable } from './ips-table.utils';

export function ipsJailName(key: string): string {
  return `${NETWORK_IPS_JAIL_PREFIX}${key}`;
}

/**
 * Fail2Ban action that only touches Decabill's table. No `actioncheck`: Fail2Ban would restore a removed table with the
 * newest address only; the collect job sees the missing table and applies everything again.
 */
export function buildIpsActionFile(): string {
  const set = `inet ${NETWORK_IPS_NFT_TABLE} <set><family>`;

  return [
    '# Managed by Decabill (IDS / IPS). Changes are overwritten.',
    '[Definition]',
    `actionstart = nft -f ${NETWORK_IPS_TABLE_FILE}`,
    `actionflush = nft flush set inet ${NETWORK_IPS_NFT_TABLE} <set>4 2> /dev/null; nft flush set inet ${NETWORK_IPS_NFT_TABLE} <set>6 2> /dev/null; true`,
    'actionstop = <actionflush>',
    `actionban = nft add element ${set} { <ip> }`,
    `actionunban = nft delete element ${set} { <ip> } 2> /dev/null || true`,
    '',
    '[Init]',
    'set = manual',
    'family = 4',
    '',
    '[Init?family=inet6]',
    'family = 6',
    '',
  ].join('\n');
}

/** Filter of the jail for manual blocks: never matches anything (Fail2Ban needs one). */
export function buildIpsManualFilterFile(): string {
  return [
    '# Managed by Decabill (IDS / IPS). Changes are overwritten.',
    '[Definition]',
    'failregex = ^decabill-manual-never-logged <HOST>$',
    'ignoreregex =',
    '',
  ].join('\n');
}

export function ipsProtectionAvailable(key: NetworkIpsProtectionKey, services: readonly IpsHostService[]): boolean {
  const service = services.find((candidate) => candidate.key === key);

  return !!service?.present && (!PROTECTION_SOURCES[key].logs || !!service.logPath);
}

export function buildIpsJailFile(params: {
  config: NetworkIpsConfig;
  ignoreRanges: readonly string[];
  services: readonly IpsHostService[];
  /** Fail2Ban was installed by Decabill: the distribution's own SSH jail stays off (Decabill's replaces it). */
  ownInstall: boolean;
}): string {
  const block = params.config.mode === 'block';
  const jails = activeIpsProtections(params.config, params.services).map((protection) =>
    jailSection(protection, block, params.services),
  );
  const manual = [
    `[${ipsJailName(NETWORK_IPS_MANUAL_KEY)}]`,
    'enabled = true',
    'filter = decabill-manual',
    'backend = systemd',
    'journalmatch = _SYSTEMD_UNIT=decabill-manual-never.service',
    'maxretry = 1000',
    'findtime = 60',
    'bantime = -1',
    ...COMMON_JAIL,
    actionLine(NETWORK_IPS_MANUAL_KEY, true),
  ].join('\n');

  return [
    '# Managed by Decabill (IDS / IPS). Changes are overwritten.',
    ...(params.ownInstall ? ['[sshd]\nenabled = false\n'] : []),
    ...[...jails, manual].map((jail) => jail.replace('@IGNORE@', params.ignoreRanges.join(' '))),
  ]
    .join('\n\n')
    .concat('\n');
}

/** Enabled protections whose server is installed on the host. */
export function activeIpsProtections(
  config: NetworkIpsConfig,
  services: readonly IpsHostService[],
): NetworkIpsProtection[] {
  return config.protections.filter(
    (protection) => protection.enabled && ipsProtectionAvailable(protection.key, services),
  );
}

const COMMON_JAIL = [
  'ignoreip = @IGNORE@',
  'ignoreself = true',
  'ignorecommand =',
  'usedns = no',
  'bantime.increment = false',
];

function actionLine(key: string, block: boolean): string {
  return block ? `action = decabill-ips[name=%(__name__)s, set="${key.replace(/-/g, '_')}"]` : 'action =';
}

function jailSection(protection: NetworkIpsProtection, block: boolean, services: readonly IpsHostService[]): string {
  const source = PROTECTION_SOURCES[protection.key];
  const logPath = services.find((service) => service.key === protection.key)?.logPath;

  return [
    `[${ipsJailName(protection.key)}]`,
    'enabled = true',
    `filter = ${source.filter}`,
    ...(source.journal
      ? ['backend = systemd', `journalmatch = ${source.journal}`]
      : ['backend = auto', `logpath = ${logPath ?? ''}`]),
    `maxretry = ${protection.maxRetries}`,
    `findtime = ${protection.findTime}`,
    `bantime = ${protection.banTime}`,
    ...COMMON_JAIL,
    actionLine(protection.key, block),
  ].join('\n');
}

/** Every file of the configuration (backed up and restored by the change pipeline). */
export function buildIpsFiles(input: IpsRenderInput): NetworkChangeFile[] {
  const files: NetworkChangeFile[] = [
    { path: NETWORK_IPS_TABLE_FILE, content: buildIpsTable(input.ignoreRanges, input.tunnels) },
    { path: NETWORK_IPS_SOURCES_FILE, content: input.sources.map((source) => `${source}\n`).join('') },
    { path: NETWORK_IPS_ACTION_FILE, content: buildIpsActionFile(), mode: '644' },
    { path: NETWORK_IPS_MANUAL_FILTER_FILE, content: buildIpsManualFilterFile(), mode: '644' },
  ];
  const jail = buildIpsJailFile(input);
  const hash = createHash('sha256')
    .update([...files.map((file) => file.content), jail].join('\0'))
    .digest('hex')
    .slice(0, 32);

  return [...files, { path: NETWORK_IPS_JAIL_FILE, content: `# decabill-hash ${hash}\n${jail}`, mode: '644' }];
}

/** Hash of the rendered configuration (first line of the jail file), compared with the one on the host. */
export function ipsFilesHash(files: readonly NetworkChangeFile[]): string | null {
  return parseIpsHash(files.find((file) => file.path === NETWORK_IPS_JAIL_FILE)?.content ?? '');
}

export function parseIpsHash(text: string): string | null {
  return /^# decabill-hash ([a-f0-9]{32})$/m.exec(text)?.[1] ?? null;
}
