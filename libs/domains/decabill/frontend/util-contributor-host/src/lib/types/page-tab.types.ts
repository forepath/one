import type { InputSignal, Type } from '@angular/core';

/** Inputs of a tab on the detail page of another contributor. */
export interface PageTabInputs {
  /** Record of the page, for example a swarm. */
  recordId: string;
  /** Opened in the administration, with the routes for staff. */
  adminMode: boolean;
}

export type PageTabComponent = Type<{ [Name in keyof PageTabInputs]: InputSignal<PageTabInputs[Name]> }>;

/** Tab that a contributor adds to the detail page of another one. `?tab=<id>` opens it. */
export interface PageTabUi {
  /** Id of the page, from the `api` library of its contributor. */
  readonly pageId: string;
  readonly id: string;
  readonly label: () => string;
  /** Loaded when the tab is opened. */
  readonly load: () => Promise<PageTabComponent>;
}

/** Inputs of the view that loads and shows a tab of another contributor. */
export interface PageTabViewInputs extends PageTabInputs {
  pageId: string;
  tabId: string;
}

/** What others add to the detail page of a contributor. */
export interface PageTabsApi {
  list(pageId: string): readonly { id: string; label: string }[];
  readonly view: Type<{ [Name in keyof PageTabViewInputs]: InputSignal<PageTabViewInputs[Name]> }>;
}
