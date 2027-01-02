import { UPDATE_MANAGER_MAX_HISTORY_ENTRIES } from '../constants/update-manager.constants';
import type { UpdateManagerHistoryEntry } from '../types/update-manager-host.types';

import { splitSections } from './update-manager-sections.utils';

/** apt history log blocks (`Start-Date:` … `End-Date:`) and `dnf history list` table rows, newest first. */
export function parseUpdateManagerHistory(stdout: string | undefined): UpdateManagerHistoryEntry[] {
  const sections = splitSections(stdout);

  if (sections.has('apt-history')) {
    return parseAptHistory(sections.get('apt-history') ?? []);
  }

  if (sections.has('dnf-history')) {
    return parseDnfHistory(sections.get('dnf-history') ?? []);
  }

  return [];
}

function parseAptHistory(lines: readonly string[]): UpdateManagerHistoryEntry[] {
  const entries: UpdateManagerHistoryEntry[] = [];
  let current: UpdateManagerHistoryEntry | null = null;

  for (const line of lines) {
    const [key, ...rest] = line.split(': ');
    const value = rest.join(': ').trim();

    if (key === 'Start-Date') {
      current = {
        id: `apt-${entries.length}`,
        startedAt: toIsoOrNull(value.replace(/\s+/, 'T')),
        command: null,
        installed: 0,
        upgraded: 0,
        removed: 0,
        actions: null,
      };
      entries.push(current);
    } else if (current && key === 'Commandline') {
      current.command = value.slice(0, 300);
    } else if (current && key === 'Install') {
      current.installed += countAptPackages(value);
    } else if (current && key === 'Upgrade') {
      current.upgraded += countAptPackages(value);
    } else if (current && (key === 'Remove' || key === 'Purge')) {
      current.removed += countAptPackages(value);
    }
  }

  return entries
    .reverse()
    .slice(0, UPDATE_MANAGER_MAX_HISTORY_ENTRIES)
    .map((entry, index) => ({ ...entry, id: `apt-${index}` }));
}

/** `pkg:arch (1.0, 1.1), other:arch (2.0)`: commas outside parentheses separate the packages. */
function countAptPackages(value: string): number {
  return value
    .replace(/\([^)]*\)/g, '')
    .split(',')
    .filter((part) => part.trim() !== '').length;
}

function parseDnfHistory(lines: readonly string[]): UpdateManagerHistoryEntry[] {
  const entries: UpdateManagerHistoryEntry[] = [];

  for (const line of lines) {
    const columns = line.split('|').map((value) => value.trim());

    if (columns.length < 5 || !/^\d+$/.test(columns[0])) continue;

    const altered = Number.parseInt(columns[4], 10);
    const actions = columns[3] || null;

    entries.push({
      id: `dnf-${columns[0]}`,
      command: columns[1] ? columns[1].slice(0, 300) : null,
      startedAt: toIsoOrNull(columns[2].replace(' ', 'T')),
      installed: /Install/i.test(actions ?? '') ? altered || 0 : 0,
      upgraded: /Upgrade|Update/i.test(actions ?? '') ? altered || 0 : 0,
      removed: /Removed|Erase/i.test(actions ?? '') ? altered || 0 : 0,
      actions,
    });
  }

  return entries.slice(0, UPDATE_MANAGER_MAX_HISTORY_ENTRIES);
}

function toIsoOrNull(value: string): string | null {
  const parsed = Date.parse(value);

  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}
