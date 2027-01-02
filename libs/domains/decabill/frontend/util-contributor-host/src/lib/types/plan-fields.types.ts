import type { InputSignal, Type, ViewContainerRef } from '@angular/core';

/** Whether a plan uses own accounts of the customer. */
export type PlanAccountMode = 'prohibited' | 'optional' | 'required';

/** The part of a plan that its fields in the order wizard may use. */
export interface OrderPlan {
  readonly id: string;
  readonly serviceTypeId?: string | null;
  readonly customerCloudAccountMode?: PlanAccountMode;
  readonly customerDnsAccountMode?: PlanAccountMode;
}

/** What the order wizard gives its plan fields. A new object starts them over. */
export interface OrderPlanFieldsContext {
  plan: OrderPlan;
  /** Stored configuration of an edited cart line (secrets stay masked: sent back, the stored value is kept). */
  config: Record<string, unknown> | null;
  /** Place for own dialogs: dialogs inside the wizard would disappear with it. */
  dialogHost: ViewContainerRef;
  /** Tells the wizard about an own dialog, so it steps aside while that is open. */
  dialogToggled: (open: boolean) => void;
  changed: (state: OrderPlanFieldsState) => void;
}

export interface OrderPlanFieldsState {
  /** The step is complete. */
  valid: boolean;
  requestedConfig: Record<string, unknown>;
  /** The part of the configuration the price depends on; null while there is nothing to price. */
  pricingConfig: Record<string, unknown> | null;
  /** Rows of the order summary. */
  summary: Array<{ label: string; value: string }>;
}

export type OrderPlanFieldsComponent = Type<{ context: InputSignal<OrderPlanFieldsContext> }>;

/** Step of the order wizard for plans that do not deliver a server: replaces its server and setup choices. */
export interface OrderPlanFieldsUi {
  /** Kind of service that the plans deliver, for example `domain`. The first contributor for a kind is used. */
  readonly serviceKind: string;
  readonly stepLabel: () => string;
  /** Loaded when somebody chooses such a plan. */
  readonly load: () => Promise<OrderPlanFieldsComponent>;
}

export interface OfferPlanFieldsInputs {
  config: Record<string, unknown>;
  customerUserId: string;
  /** Gets the whole requested configuration of the line. */
  configChange: (config: Record<string, unknown>) => void;
}

export type OfferPlanFieldsComponent = Type<{
  [Name in keyof OfferPlanFieldsInputs]: InputSignal<OfferPlanFieldsInputs[Name]>;
}>;

/** Order fields of a line in an offer, for plans that do not deliver a server. */
export interface OfferPlanFieldsUi {
  readonly serviceKind: string;
  readonly load: () => Promise<OfferPlanFieldsComponent>;
}
