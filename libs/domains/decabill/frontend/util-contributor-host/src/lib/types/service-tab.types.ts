import type { InputSignal, Type } from '@angular/core';

/** Inputs that every service tab gets. */
export interface ServiceTabInputs {
  subscriptionId: string;
  itemId: string;
  /** Opened in the administration, with the routes for staff. */
  adminMode: boolean;
}

/** A component with these inputs, as signals or as plain properties. */
export type ServiceTabComponent = Type<
  ServiceTabInputs | { [Name in keyof ServiceTabInputs]: InputSignal<ServiceTabInputs[Name]> }
>;

/** Tab on the detail page of a service. The backend decides which services have it. */
export interface ServiceTabUi {
  /** Same id as the tab of the backend. */
  readonly id: string;
  /** Name of the tab. Without one the name of the backend is shown. */
  readonly label?: () => string;
  /** Loaded when the tab is opened. */
  readonly load: () => Promise<ServiceTabComponent>;
}
