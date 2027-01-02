import type { Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Actions } from '@ngrx/effects';
import { type Action, Store } from '@ngrx/store';
import { BehaviorSubject, map, type Observable, Subject, Subscription } from 'rxjs';

export interface EffectBench {
  /** Starts the effect in place of the one before, sends the actions and returns what it emits, also later on. */
  run: (effect: () => Observable<Action>, ...actions: Action[]) => Action[];
  send: (action: Action) => void;
  setState: (state: object) => void;
}

/** Runs effects against one fixed state in place of the store. */
export function createEffectBench(featureKey: string, state: object, providers: Provider[]): EffectBench {
  const actions$ = new Subject<Action>();
  let running = new Subscription();
  const root$ = new BehaviorSubject<object>({ [featureKey]: state });

  TestBed.configureTestingModule({
    providers: [
      ...providers,
      { provide: Actions, useValue: new Actions(actions$) },
      {
        provide: Store,
        useValue: { select: (selector: (root: object) => unknown) => root$.pipe(map((root) => selector(root))) },
      },
    ],
  });

  return {
    run: (effect, ...actions): Action[] => {
      const emitted: Action[] = [];

      running.unsubscribe();
      running = TestBed.runInInjectionContext(effect).subscribe((action) => emitted.push(action));
      actions.forEach((action) => actions$.next(action));

      return emitted;
    },
    send: (action) => actions$.next(action),
    setState: (next) => root$.next({ [featureKey]: next }),
  };
}
