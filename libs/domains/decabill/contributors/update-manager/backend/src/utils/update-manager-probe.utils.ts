import { UPDATE_MANAGER_BREW_OWNER_PATTERN } from '../constants/update-manager-packages.constants';
import {
  UPDATE_MANAGER_AUTOMATIC_MODES,
  UPDATE_MANAGER_MAX_HELD_PER_MANAGER,
  UPDATE_MANAGER_MAX_UPDATES_PER_MANAGER,
  UPDATE_MANAGER_PACKAGE_MANAGERS,
  UPDATE_MANAGER_UNSUPPORTED_MANAGERS,
  type UpdateManagerAutomaticMode,
  type UpdateManagerPackageManager,
} from '../constants/update-manager.constants';
import type {
  UpdateManagerHostProbe,
  UpdateManagerManagerProbe,
  UpdateManagerPendingUpdate,
} from '../types/update-manager-host.types';

import {
  parseAptUpgradable,
  parseBrewOutdated,
  parseDnfCheckUpdate,
  parseDnfSecurity,
  parseDnfVersionlock,
  parseFlatpakUpdates,
  parseSnapRefreshList,
} from './update-manager-package-lists.utils';
import { splitSections } from './update-manager-sections.utils';

export function parseUpdateManagerProbe(stdout: string | undefined): UpdateManagerHostProbe {
  const sections = splitSections(stdout);
  const lines = (name: string): string[] => (sections.get(name) ?? []).filter((line) => line.trim() !== '');
  const [osLine] = lines('os');
  const [osId, osVersion, osName] = (osLine ?? '').split('\t');
  const detected = lines('managers').map((line) => line.split('\t'));
  const managerNames = new Set(detected.map(([name]) => name));
  const brewOwner = detected.find(([name]) => name === 'brew')?.[1] ?? null;
  const managers: UpdateManagerManagerProbe[] = [];

  for (const manager of UPDATE_MANAGER_PACKAGE_MANAGERS) {
    if (!managerNames.has(manager)) continue;

    if (manager === 'apt') {
      const held = capList(lines('apt-held').filter(isPlainToken), UPDATE_MANAGER_MAX_HELD_PER_MANAGER);
      const updates = parseAptUpgradable(lines('apt-upgradable'), new Set(held.items));

      managers.push(probe('apt', updates, held.items, held.truncated));
    } else if (manager === 'dnf') {
      const exit = [...sections.keys()].find((key) => key.startsWith('dnf-exit:'))?.slice('dnf-exit:'.length);
      const held = capList(parseDnfVersionlock(lines('dnf-held')), UPDATE_MANAGER_MAX_HELD_PER_MANAGER);
      const security = parseDnfSecurity(lines('dnf-security'));
      const updates = parseDnfCheckUpdate(lines('dnf-updates'), security, new Set(held.items));

      // check-update: 0 = none, 100 = updates, anything else = error (e.g. no cache yet).
      managers.push({
        ...probe('dnf', updates, held.items, held.truncated),
        listingFailed: exit !== '0' && exit !== '100',
      });
    } else if (manager === 'snap') {
      const installed = lines('snap-installed').filter(isPlainToken);

      managers.push({ ...probe('snap', parseSnapRefreshList(lines('snap-updates')), [], false), installed });
    } else if (manager === 'flatpak') {
      managers.push(probe('flatpak', parseFlatpakUpdates(lines('flatpak-updates')), [], false));
    } else if (manager === 'brew') {
      const owner = brewOwner && UPDATE_MANAGER_BREW_OWNER_PATTERN.test(brewOwner) ? brewOwner : null;
      const brew = parseBrewOutdated((sections.get('brew-outdated') ?? []).join('\n'));

      managers.push({ ...probe('brew', brew.updates, brew.held, false), owner, listingFailed: brew.failed });
    }
  }

  const reboot = lines('reboot');
  const automatic = lines('auto')[0]?.trim() ?? '';

  return {
    os: { id: emptyToNull(osId), versionId: emptyToNull(osVersion), prettyName: emptyToNull(osName) },
    toolingInstalled: lines('tooling')[0]?.trim() === 'installed',
    managers,
    unsupportedManagers: UPDATE_MANAGER_UNSUPPORTED_MANAGERS.filter((name) => managerNames.has(name)),
    reboot: {
      required: reboot[0]?.trim() === 'yes',
      packages: reboot
        .slice(1)
        .map((line) => line.trim())
        .filter(isPlainToken)
        .slice(0, 50),
    },
    automaticUpdates: (UPDATE_MANAGER_AUTOMATIC_MODES as readonly string[]).includes(automatic)
      ? (automatic as UpdateManagerAutomaticMode)
      : null,
  };
}

function probe(
  manager: UpdateManagerPackageManager,
  updates: UpdateManagerPendingUpdate[],
  held: string[],
  heldTruncated: boolean,
): UpdateManagerManagerProbe {
  const capped = capList(updates, UPDATE_MANAGER_MAX_UPDATES_PER_MANAGER);

  return {
    manager,
    updates: capped.items,
    held,
    listingFailed: false,
    truncated: capped.truncated || heldTruncated,
  };
}

function capList<T>(items: T[], max: number): { items: T[]; truncated: boolean } {
  return items.length > max ? { items: items.slice(0, max), truncated: true } : { items, truncated: false };
}

function isPlainToken(value: string): boolean {
  return /^[A-Za-z0-9_][A-Za-z0-9_.+:@-]*$/.test(value.trim());
}

function emptyToNull(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? '';

  return trimmed ? trimmed.slice(0, 200) : null;
}
