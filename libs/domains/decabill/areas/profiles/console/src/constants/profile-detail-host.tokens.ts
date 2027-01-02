import { InjectionToken } from '@angular/core';
import type { Observable } from 'rxjs';

/** Row actions the profile list pages already offer; the detail page reuses their modals instead of duplicating them. */
export type ProfileHostAction = 'edit' | 'custom-data' | 'trust' | 'delete' | 'revalue';

export interface ProfileMutationEvent {
  type: 'updated' | 'deleted' | 'custom-data' | 'revalued';
  id: string;
}

/**
 * Implemented by the profile list pages (parent route of the detail pages): opens their existing edit / custom data /
 * delete / … modals for a profile and announces successful mutations, so the detail page can refresh or leave.
 */
export interface ProfileDetailHost {
  runProfileAction(action: ProfileHostAction, profile: { id: string }): void;
  readonly profileMutations: Observable<ProfileMutationEvent>;
}

export const PROFILE_DETAIL_HOST = new InjectionToken<ProfileDetailHost>('PROFILE_DETAIL_HOST');

/** Tabs are part of the URL (`/administration/<kind>-profiles/:profileId/:tab`). */
export function parseProfileTab<T extends string>(value: string | null | undefined, tabs: readonly T[]): T {
  return (tabs as readonly string[]).includes(value ?? '') ? (value as T) : tabs[0];
}
