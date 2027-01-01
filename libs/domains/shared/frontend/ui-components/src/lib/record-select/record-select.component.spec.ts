import { Component, signal } from '@angular/core';
import { type ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { type Observable, of, Subject, throwError } from 'rxjs';

import { FpcRecordChipDirective, FpcRecordOptionDirective, FpcRecordSelectComponent } from './record-select.component';
import type { FpcRecordSource } from './record-select.types';

interface Customer {
  id: string;
  name: string;
  city?: string;
}

const ANNA = { id: '1', name: 'Anna', city: 'Bonn' };
const ANTON = { id: '2', name: 'Anton' };

@Component({
  imports: [FpcRecordSelectComponent, FpcRecordChipDirective, FpcRecordOptionDirective],
  template: `
    <fpc-record-select
      inputId="customer"
      emptyText="No customers found."
      [source]="source"
      [known]="known()"
      [openOnFocus]="openOnFocus()"
      [(value)]="value"
      (picked)="picked.push($event)"
      (failed)="failed.push($event)"
    >
      @if (own()) {
        <ng-template fpcRecordOption let-record>Option {{ record.name }}</ng-template>
        <ng-template fpcRecordChip let-record>Chip {{ record.name }}</ng-template>
      }
    </fpc-record-select>
  `,
})
class HostComponent {
  search = jest.fn((_term: string): Observable<Customer[]> => of([ANNA, ANTON]));
  load = jest.fn((_id: string): Observable<Customer | null> => of(ANTON));
  readonly source: FpcRecordSource<Customer> = {
    search: (term) => this.search(term),
    load: (id) => this.load(id),
    id: ({ id }) => id,
    label: ({ name }) => name,
    detail: ({ city }) => city,
  };
  readonly known = signal<Customer[]>([]);
  readonly value = signal<string | null>(null);
  readonly openOnFocus = signal(false);
  readonly own = signal(false);
  readonly picked: (Customer | null)[] = [];
  readonly failed: unknown[] = [];
}

describe('FpcRecordSelectComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  const field = (): HTMLInputElement => fixture.nativeElement.querySelector('input');
  const options = (): HTMLElement[] =>
    Array.from(document.querySelectorAll('[data-testid="fpc-record-select-option"]'));
  const press = (key: string): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });

    field().dispatchEvent(event);
    fixture.detectChanges();

    return event;
  };
  const type = (text: string, wait = 300): void => {
    field().value = text;
    field().dispatchEvent(new Event('input'));
    fixture.detectChanges();
    tick(wait);
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('searches once after typing has paused, and shows label and detail', fakeAsync(() => {
    type('a', 100);
    type('an ');

    expect(host.search.mock.calls).toEqual([['an']]);
    expect(options().map((option) => option.textContent?.trim())).toEqual(['AnnaBonn', 'Anton']);
  }));

  it('keeps the record a person picks, and shows it in place of the field', fakeAsync(() => {
    type('an');
    options()[0].dispatchEvent(new MouseEvent('mousedown', { cancelable: true }));
    fixture.detectChanges();
    tick(300);

    expect(host.value()).toBe('1');
    expect(host.picked).toEqual([ANNA]);
    expect(field()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Anna');
    expect(host.load).not.toHaveBeenCalled();

    fixture.nativeElement.querySelector('.btn-close').click();
    fixture.detectChanges();

    expect(host.value()).toBeNull();
    expect(host.picked).toEqual([ANNA, null]);
    expect(field().value).toBe('');
  }));

  it('can be used with the arrow keys and Enter, without sending the form', fakeAsync(() => {
    type('an');
    expect(press('Enter').defaultPrevented).toBe(false);

    press('ArrowUp');
    expect(field().getAttribute('aria-activedescendant')).toBe('customer-option-1');
    press('ArrowDown');
    expect(options()[0].getAttribute('aria-selected')).toBe('true');
    expect(press('Enter').defaultPrevented).toBe(true);
    tick(300);

    expect(host.value()).toBe('1');
  }));

  it('loads a preset record only if the page does not know it', () => {
    host.value.set('2');
    fixture.detectChanges();
    fixture.detectChanges();
    expect(host.load).toHaveBeenCalledWith('2');
    expect(fixture.nativeElement.textContent).toContain('Anton');

    host.known.set([ANNA]);
    host.value.set('1');
    fixture.detectChanges();
    expect(host.load).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.textContent).toContain('Anna');
  });

  it('says if nothing was found, but not while it still searches', fakeAsync(() => {
    const answer = new Subject<Customer[]>();

    host.search.mockReturnValue(answer);
    type('x');
    expect(document.body.textContent).not.toContain('No customers found.');

    answer.next([]);
    fixture.detectChanges();
    expect(document.body.textContent).toContain('No customers found.');
  }));

  it('reports a failed search and works again with the next one', fakeAsync(() => {
    const error = new Error('no right');

    host.search.mockReturnValueOnce(throwError(() => error));
    type('a');
    expect(host.failed).toEqual([error]);
    expect(options()).toHaveLength(0);

    type('an');
    expect(options()).toHaveLength(2);
  }));

  it('never keeps waiting if the same text is typed again', fakeAsync(() => {
    type('an');
    type('', 50);
    type('an');

    expect(options()).toHaveLength(2);
    expect(fixture.nativeElement.querySelector('fpc-spinner')).toBeNull();
  }));

  it('takes own templates for suggestions and the chosen record', fakeAsync(() => {
    host.own.set(true);
    fixture.detectChanges();
    type('an');
    expect(options()[0].textContent).toContain('Option Anna');

    host.known.set([ANNA]);
    host.value.set('1');
    fixture.detectChanges();
    tick(300);
    expect(fixture.nativeElement.textContent).toContain('Chip Anna');
  }));
});
