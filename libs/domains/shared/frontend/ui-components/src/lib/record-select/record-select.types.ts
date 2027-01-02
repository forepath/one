import type { Observable } from 'rxjs';

/** Where an `fpc-record-select` gets its records, and how it shows them. */
export interface FpcRecordSource<T> {
  /** Records that match the text. It is never empty. */
  readonly search: (term: string) => Observable<readonly T[]>;
  /** The chosen record, if only its id is known, for example while editing. */
  readonly load?: (id: string) => Observable<T | null | undefined>;
  readonly id: (record: T) => string;
  readonly label: (record: T) => string;
  /** Second line, such as a number or an address. */
  readonly detail?: (record: T) => string | null | undefined;
}
