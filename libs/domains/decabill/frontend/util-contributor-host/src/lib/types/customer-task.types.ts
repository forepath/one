/** Something a customer should look at, as the dashboard shows it. */
export interface CustomerTaskRecord {
  type: string;
  itemId: string;
  severity: string;
  occurredAt: string | null;
  params: Record<string, string | number | null>;
}

/** Words one type of dashboard task. Texts are read per call, after the locale is loaded. */
export interface CustomerTaskPresenter {
  /** One line that says what to do and for what. */
  title: (task: CustomerTaskRecord) => string;
  /** Short facts at the end of the row (amount, date, number of findings). */
  meta?: (task: CustomerTaskRecord) => string;
  /** Console path where the task is solved. */
  link: (task: CustomerTaskRecord) => string;
}

/** By task type, for example `alert-manager.firing`. */
export type CustomerTaskPresenters = Readonly<Record<string, CustomerTaskPresenter>>;
