import type { Signal, Type } from '@angular/core';
import type { Observable } from 'rxjs';

import type { ConsoleNavItem, NavigationPart, NavigationViewer } from './console-navigation.types';

/** Components of business areas inside the frame of the console. They are loaded together with it. */
export interface ConsoleFrameParts {
  quickSearch: Type<unknown>;
  cartToggle: Type<unknown>;
  cartPanel: Type<unknown>;
  /** Services and modules below the pages of the customer. */
  customerAreas: Type<unknown>;
}

/** What the frame of the console needs from the business areas. */
export interface ConsoleFrameHostApi {
  listNavigation(): readonly NavigationPart[];
  readonly functions: Signal<
    Pick<NavigationViewer, 'areGlobalViewsAllowed' | 'isDatevExportEnabled' | 'isAccountingEnabled'>
  >;
  /** Pages of contributors, as far as the person may open them. */
  readonly contributorItems: {
    /** Always in the sidebar of customers. */
    readonly customer: readonly ConsoleNavItem[];
    /** In the sidebar area with the modules. */
    readonly modules: Signal<readonly ConsoleNavItem[]>;
    readonly admin: Signal<readonly ConsoleNavItem[]>;
  };
  readonly customerNumber: Signal<string | null>;
  readonly employeeNumber: Signal<string | null>;
  readonly hasOpenOffers: Signal<boolean>;
  readonly isCartOpen$: Observable<boolean>;
  closeCart(): void;
  /** Somebody has signed in. */
  openSession(): void;
  closeSession(): void;
  /** The frame is gone. What was loaded stays. */
  disconnect(): void;
  /** Somebody who may use the administration has signed in. */
  openAdministration(): void;
  /** The own employee profile, whose number the top bar shows. */
  loadEmployee(): void;
  clearEmployee(): void;
}
