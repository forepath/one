import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { InterconnectFacade } from '../state/interconnect/interconnect.facade';
import { InterconnectLookupsFacade } from '../state/interconnect-lookups/interconnect-lookups.facade';
import { type InterconnectLookupResults } from '../types/interconnect-lookups.types';

import { createInterconnectFacade, createInterconnectLookupsFacade, createNotify } from './interconnect-facade.testing';
import { DETAIL, SECTIONS } from './interconnect.testing';

/* eslint-disable @typescript-eslint/explicit-function-return-type -- the exact fakes are the useful types */

/** Shows one component of the add-on with fakes for the store and the notification center. */
export function renderInterconnect<T>(
  component: Type<T>,
  inputs: Record<string, unknown> = {},
  results: Partial<InterconnectLookupResults> = {},
) {
  const facade = createInterconnectFacade();
  const lookups = createInterconnectLookupsFacade(results);
  const notify = createNotify();

  facade.detail$.next(DETAIL);
  facade.sections$.next(SECTIONS);
  TestBed.configureTestingModule({
    imports: [component],
    providers: [
      provideRouter([]),
      { provide: InterconnectFacade, useValue: facade },
      { provide: InterconnectLookupsFacade, useValue: lookups },
      { provide: NOTIFY, useValue: notify },
    ],
  });

  const fixture = TestBed.createComponent(component);

  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);

  fixture.detectChanges();

  return { fixture, component: fixture.componentInstance, facade, lookups, notify };
}

/** An element by its test id, also inside a dialog. */
export const byTestId = (id: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
