import type { InputSignal, Type } from '@angular/core';

/** Inputs of a tab on the detail page of another contributor. */
export interface PageTabInputs {
  /** Record of the page, for example a swarm. */
  recordId: string;
  /** Opened in the administration, with the routes for staff. */
  adminMode: boolean;
}

/** What a page knows about its record, for tabs that need more than its id. */
export interface PageTabSubject {
  /** Account behind the record. Empty until it is known or if there is none. */
  readonly userId?: string;
  /** Name of the record as the page shows it. */
  readonly name?: string;
}

export type PageTabContext = PageTabInputs & PageTabSubject;

export type PageTabComponent = Type<{ [Name in keyof PageTabInputs]: InputSignal<PageTabInputs[Name]> }>;

/** Tab that a contributor adds to the detail page of another one. `?tab=<id>` opens it. */
export interface PageTabUi {
  /** Id of the page, from the `api` library of its contributor. */
  readonly pageId: string;
  readonly id: string;
  readonly label: () => string;
  /** Place among the tabs of a page that sorts them, for example 30. */
  readonly position?: number;
  /** Loaded when the tab is opened. */
  readonly load: () => Promise<PageTabComponent>;
}

/** Inputs of the view that loads and shows a tab of another contributor. */
export interface PageTabViewInputs extends PageTabInputs {
  pageId: string;
  tabId: string;
  subject: PageTabSubject;
}

export interface PageTabEntry {
  readonly id: string;
  readonly label: string;
  readonly position?: number;
}

/** What others add to the detail page of a contributor. */
export interface PageTabsApi {
  list(pageId: string): readonly PageTabEntry[];
  readonly view: Type<{ [Name in keyof PageTabViewInputs]: InputSignal<PageTabViewInputs[Name]> }>;
}
