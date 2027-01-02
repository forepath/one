import type { CanActivateFn } from '@angular/router';

/** Who may open the pages. The application decides. */
export interface DocumentsRouteGuards {
  customer: CanActivateFn[];
  staff: CanActivateFn[];
}
