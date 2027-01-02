import type { Observable } from 'rxjs';

/** One suggestion for the target of a link: `id` is the id that the link stores. */
export interface LinkTargetOption {
  id: string;
  /** Number or name (first line). */
  primary: string;
  /** Customer, email or other context (second line). */
  secondary?: string | null;
  /** Customer profiles: the account id (scopes the customer reference search). */
  userId?: string;
}

/** Finds records of all areas that something can be linked to. */
export interface LinkTargetSearch {
  /** Child records are only found within their parent. */
  search(type: string, term: string, parentId?: string | null, limit?: number): Observable<LinkTargetOption[]>;
}
