import type { ContributorUi } from '@forepath/shared/frontend/util-contributor-ui';

/** Pages of an installed package, as the server of the console lists them. */
export interface ListedConsolePart {
  key: string;
  displayName: string;
  version: string;
  /** Major and minor version of Angular that it was built with. */
  angular: string;
  /** Version of the host interface per application. */
  hostApi: Readonly<Record<string, number>>;
  languages: readonly string[];
  /** Folder with one folder per language. */
  url: string;
}

/** `angular`: built for another version of Angular. `version`: for another host interface. `failed`: see the browser log. */
export type ConsolePartProblem = 'angular' | 'version' | 'failed';

/** What the console gives to packages, by import name. */
export type SharedModules = Readonly<Record<string, unknown>>;

export interface ConsolePartsOptions {
  /** Name in the description of packages, for example `decabill`. */
  application: string;
  /** Versions of the host interface that this console offers. */
  apiVersions: readonly number[];
  /** Language of this build, for example `de`. */
  language: string;
  /** Only called when there is something to load. */
  loadSharedModules: () => Promise<SharedModules>;
  /** Loads a module. Only tests replace it. */
  importModule?: (url: string) => Promise<unknown>;
}

export interface LoadedConsoleParts<NoticeContext = unknown> {
  parts: readonly ContributorUi<NoticeContext>[];
  /** Packages whose pages are missing, by the key of the contributor. */
  problems: ReadonlyMap<string, ConsolePartProblem>;
}
