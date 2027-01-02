import { VERSION } from '@angular/core';
import { type ContributorUi, isContributorUi } from '@forepath/shared/frontend/util-contributor-ui';
import { SHARED_MODULES_SLOT } from '@forepath/shared/shared/util-contributor-contract';

import { CONSOLE_PARTS_ELEMENT_ID } from '../constants/console-parts.constants';
import type {
  ConsolePartProblem,
  ConsolePartsOptions,
  ListedConsolePart,
  LoadedConsoleParts,
} from '../types/console-parts.types';

const FALLBACK_LANGUAGE = 'en';

function readList(): ListedConsolePart[] {
  const json = document.getElementById(CONSOLE_PARTS_ELEMENT_ID)?.textContent;

  return json ? (JSON.parse(json) as ListedConsolePart[]) : [];
}

function findProblem(
  { angular, hostApi }: ListedConsolePart,
  { application, apiVersions }: ConsolePartsOptions,
): ConsolePartProblem | null {
  if (angular !== `${VERSION.major}.${VERSION.minor}`) return 'angular';

  return apiVersions.includes(hostApi[application]) ? null : 'version';
}

function importFromConsole(address: string): Promise<unknown> {
  if (new URL(address).origin !== location.origin) throw new Error('the address is not one of the console');

  // eslint-disable-next-line no-unsanitized/method -- same origin, from the list that the console server has checked
  return import(address);
}

async function importPart({ key, languages, url }: ListedConsolePart, options: ConsolePartsOptions): Promise<unknown> {
  const { language, importModule = importFromConsole } = options;
  const folder = [language, language.split('-')[0]].find((name) => languages.includes(name)) ?? FALLBACK_LANGUAGE;
  const { default: part } = (await importModule(new URL(`${url}/${folder}/index.js`, location.origin).href)) as {
    default?: unknown;
  };

  if (!isContributorUi(part) || part.key !== key) throw new Error('the package does not export its console part');

  return part;
}

/** Loads the pages of installed packages. It never fails: what cannot be loaded is left out and reported. */
export async function loadConsoleParts<NoticeContext = unknown>(
  options: ConsolePartsOptions,
): Promise<LoadedConsoleParts<NoticeContext>> {
  const list = readList();
  const parts: ContributorUi<NoticeContext>[] = [];
  const problems = new Map<string, ConsolePartProblem>();

  if (list.length === 0) return { parts, problems };

  Object.assign(globalThis, { [Symbol.for(SHARED_MODULES_SLOT)]: Object.freeze(await options.loadSharedModules()) });

  for (const part of list) {
    const problem = findProblem(part, options);

    if (problem) {
      problems.set(part.key, problem);
      continue;
    }

    try {
      parts.push((await importPart(part, options)) as ContributorUi<NoticeContext>);
    } catch (error) {
      console.error(`The pages of the package "${part.key}" could not be loaded`, error);
      problems.set(part.key, 'failed');
    }
  }

  return { parts, problems };
}
