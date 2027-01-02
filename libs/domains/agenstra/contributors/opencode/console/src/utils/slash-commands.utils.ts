import type { SlashCommand } from '@forepath/agenstra/frontend/util-contributor-host';

import { BUILTIN_SLASH_COMMANDS } from '../constants/slash-commands.constants';
import type { OpencodeConfigDto } from '../types/configuration.types';

function normalizeCommandName(name: string): string | null {
  const trimmed = name.trim();
  const withSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;

  return withSlash.length > 1 ? withSlash : null;
}

/** Each command once, by name. Later entries complete earlier ones. */
export function mergeSlashCommands(entries: readonly SlashCommand[]): SlashCommand[] {
  const commands = new Map<string, SlashCommand>();

  for (const { name: rawName, description, source } of entries) {
    const name = normalizeCommandName(rawName);

    if (!name) continue;

    const known = commands.get(name);

    commands.set(name, {
      name,
      description: description?.trim() || known?.description,
      source: source ?? known?.source,
    });
  }

  return [...commands.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function listConfiguredCommands(configuration: object | undefined): SlashCommand[] {
  const commands = (configuration as Record<string, unknown> | undefined)?.['commands'];

  if (!commands || typeof commands !== 'object' || Array.isArray(commands)) return [];

  return Object.entries(commands).map(([name, entry]) => {
    const description = (entry as { description?: unknown } | null)?.description;

    return { name, description: typeof description === 'string' ? description : undefined };
  });
}

/** Commands as far as the configuration knows them, for environments that do not run. Skills are not among them. */
export function slashCommandsOfConfiguration({
  inheritedAdditive,
  effective,
  config,
}: OpencodeConfigDto): SlashCommand[] {
  const inherited = inheritedAdditive?.find(({ path }) => path === '/commands' || path === 'commands')?.keys ?? [];

  return mergeSlashCommands([
    ...BUILTIN_SLASH_COMMANDS,
    ...inherited.map((name) => ({ name })),
    ...listConfiguredCommands(effective),
    ...listConfiguredCommands(config),
  ]);
}
