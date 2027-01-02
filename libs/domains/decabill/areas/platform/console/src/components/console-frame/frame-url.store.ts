import { inject, Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';

/** Address of the open page. */
@Injectable()
export class FrameUrlStore {
  private readonly router = inject(Router);

  /** Every finished navigation. */
  readonly opened$ = this.router.events.pipe(
    filter((event): event is NavigationEnd => event instanceof NavigationEnd),
    map(() => this.router.url),
  );
  readonly url = toSignal(this.opened$, { initialValue: this.router.url });
}
