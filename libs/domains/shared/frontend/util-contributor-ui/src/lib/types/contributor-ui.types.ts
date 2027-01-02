import type { EnvironmentProviders, Provider } from '@angular/core';
import type { Routes } from '@angular/router';
import type { RegistrationKind } from '@forepath/shared/shared/util-contributor-contract';

import type { NotificationPresenters } from './notification-presenters.types';
import type { ContributorQuickSearchKinds } from './quick-search-kinds.types';
import type { SettingCategoryLabel, SettingLabel } from './setting-label.types';

/** Facades, services, `provideState` and `provideEffects` of one contributor, in `state/`. */
export type ContributorState = readonly (Provider | EnvironmentProviders)[];

/** Entry of a page in the navigation, for consoles where the backend does not list the entries. */
export interface ContributorPageNavigation {
  /** Key of the group of the navigation, for example `agents`. */
  readonly group: string;
  /** Bootstrap icon without `bi-`. */
  readonly icon: string;
  readonly label: () => string;
  /** Hint of the entry. Without one the label is used. */
  readonly title?: () => string;
}

/** Page of a contributor. The backend decides who sees it. */
export interface ContributorPageRoute {
  /** Same id as in the backend's navigation entry. The address of the page ends with it. */
  readonly id: string;
  /** Former ids, whose addresses lead to this page. */
  readonly formerIds?: readonly string[];
  readonly navigation?: ContributorPageNavigation;
  readonly area: 'customer' | 'admin';
  /** Name in the navigation. Without one the name of the backend is shown. */
  readonly label?: () => string;
  /** Title of the page and hint in the navigation. Without one the label is used. */
  readonly title?: () => string;
  /** Loaded when the page is opened. `path: ''` is the first page. */
  readonly load: () => Promise<Routes>;
}

/** Names of what the backend part declares. */
export interface ContributorLabels {
  readonly settings?: Readonly<Record<string, SettingLabel>>;
  readonly settingCategories?: Readonly<Record<string, SettingCategoryLabel>>;
  readonly scopes?: Readonly<Record<string, string>>;
  readonly events?: Readonly<Record<string, string>>;
}

export interface ContributorNotices {
  /** By event type, for example `antivirus_threat.detected`. */
  readonly events?: NotificationPresenters;
  /** By the code of a free notice, for example `antivirus.daemon_inactive`. */
  readonly codes?: NotificationPresenters;
}

/** Something that one registration adds to a place of the console: a tab, a step, a task. */
export interface UiContribution<T = unknown> {
  readonly type: string;
  readonly value: T;
}

/** What areas and contributors can bring in every console. */
export interface ContributorUiParts<NoticeContext = unknown> {
  /** Loaded once, before the first page or tab opens. */
  readonly state?: () => Promise<ContributorState>;
  readonly routes?: readonly ContributorPageRoute[];
  readonly labels?: ContributorLabels;
  /** Words of events. The context builds links for the person who looks at them. */
  readonly notices?: (context: NoticeContext) => ContributorNotices;
  readonly quickSearch?: () => ContributorQuickSearchKinds;
  /** What it adds to the pages of this console, built with the contribution types. */
  readonly contributes?: readonly UiContribution[];
}

export interface ContributorUiOptions<NoticeContext = unknown> extends ContributorUiParts<NoticeContext> {
  /** Same key as the backend part. */
  readonly key: string;
  /** Name that people see, for example as the source of a notice. */
  readonly displayName: () => string;
}

/** The console part of an area or a contributor as the console sees it. */
export interface ContributorUi<NoticeContext = unknown> extends ContributorUiOptions<NoticeContext> {
  /** Marks the format. Packages have their own copy of this library, so classes cannot be compared. */
  readonly registration: 1;
  readonly kind: RegistrationKind;
  /** Version of the host API that it was written for. */
  readonly apiVersion: number;
}
