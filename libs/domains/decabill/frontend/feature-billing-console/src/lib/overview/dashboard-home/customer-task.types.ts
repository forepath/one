import type { CustomerTask } from '@forepath/decabill/frontend/data-access-billing-console';

/** Words one type of dashboard task. Texts are read per call, after the locale is loaded. */
export interface CustomerTaskPresenter {
  /** One line that says what to do and for what. */
  title: (task: CustomerTask) => string;
  /** Short facts at the end of the row (amount, date, number of findings). */
  meta?: (task: CustomerTask) => string;
  /** Console path where the task is solved. */
  link: (task: CustomerTask) => string;
}

export type CustomerTaskPresenters = Readonly<Record<string, CustomerTaskPresenter>>;
