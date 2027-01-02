import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { QuickSearchRecord } from '@decabill/search-api';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { QUICK_SEARCH_HOST, type QuickSearchHostApi } from '@forepath/decabill/frontend/util-contributor-host';
import { Subject } from 'rxjs';

import { QUICK_SEARCH_DEBOUNCE_MS } from '../../constants/quick-search.constants';
import { QuickSearchService } from '../../services/quick-search.service';

import { QuickSearchComponent } from './quick-search.component';

const kind = (label: string, page: string, icon = 'box') => ({
  label,
  icon,
  link: ({ area, id }: { area: string; id: string }) => ({
    commands: [`${area === 'admin' ? '/administration' : ''}${page}`, id],
  }),
});
const host: QuickSearchHostApi = {
  listKinds: () => ({
    'domain-manager.domain': kind('Domains', '/addons/registered-domains'),
    services: kind('Services', '/services'),
    projects: kind('Projects', '/projects'),
  }),
  listPageTexts: () => ({}),
  listParameterPages: () => [],
  listOpenGuards: () => new Set(),
  findPageArea: (path) => {
    if (path.startsWith('/administration')) return 'admin';

    return path.startsWith('/settings') ? 'shared' : 'user';
  },
};
const hit = (extra: Partial<QuickSearchRecord> = {}): QuickSearchRecord => ({
  type: 'projects',
  area: 'customer',
  id: 'p-1',
  title: 'Acme shop',
  subtitle: null,
  number: null,
  parentId: null,
  itemId: null,
  swarmId: null,
  section: null,
  ...extra,
});

describe('QuickSearchComponent', () => {
  let fixture: ComponentFixture<QuickSearchComponent>;
  let answers: Subject<QuickSearchRecord[]>[];
  let navigate: jest.SpyInstance;
  const service = { search: jest.fn() };
  const input = () => document.querySelector<HTMLInputElement>('[data-testid="fpc-command-palette-input"]');
  const options = () => Array.from(document.querySelectorAll('[role="option"]'));
  const settle = (ms = 0) => {
    jest.advanceTimersByTime(ms);
    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();
  };
  const press = (init: KeyboardEventInit, target: EventTarget = document.body) => {
    const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });

    target.dispatchEvent(event);
    settle();

    return event;
  };
  const type = (text: string, wait = QUICK_SEARCH_DEBOUNCE_MS) => {
    const field = input() as HTMLInputElement;

    field.value = text;
    field.dispatchEvent(new Event('input'));
    settle();
    settle(wait);
  };

  beforeEach(() => {
    jest.useFakeTimers();
    answers = [];
    service.search.mockReset().mockImplementation(() => {
      const answer = new Subject<QuickSearchRecord[]>();

      answers.push(answer);

      return answer;
    });
    TestBed.configureTestingModule({
      imports: [QuickSearchComponent],
      providers: [
        provideRouter([]),
        { provide: QuickSearchService, useValue: service },
        { provide: QUICK_SEARCH_HOST, useValue: host },
        { provide: ENVIRONMENT, useValue: { application: { productName: 'Decabill' } } },
      ],
    });
    navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(QuickSearchComponent);
    fixture.componentRef.setInput('mode', 'user');
    fixture.componentRef.setInput('navigation', [
      {
        item: {
          routerLink: ['/projects'],
          activePaths: ['/projects'],
          icon: 'bi-kanban',
          label: 'Projects',
          title: 'Projects',
        },
      },
    ]);
    settle();
  });

  afterEach(() => {
    fixture.destroy();
    document.body.querySelectorAll('.modal, input').forEach((element) => element.remove());
    jest.useRealTimers();
  });

  it('opens with Ctrl + K and "/", but not while typing or over another dialog', () => {
    const field = document.body.appendChild(document.createElement('input'));

    press({ key: '/' }, field);
    expect(input()).toBeNull();

    const dialog = document.body.appendChild(document.createElement('div'));

    dialog.className = 'modal show';
    expect(press({ key: 'k', ctrlKey: true }).defaultPrevented).toBe(false);
    expect(input()).toBeNull();
    dialog.remove();

    expect(press({ key: 'k', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(input()).not.toBeNull();
  });

  it('shows pages at once and records when they arrive', () => {
    press({ key: '/' });
    type('proj', 0);
    expect(options().map((option) => option.textContent)).toEqual([expect.stringContaining('Projects')]);
    expect(service.search).not.toHaveBeenCalled();

    settle(QUICK_SEARCH_DEBOUNCE_MS);
    answers[0].next([hit({ title: '<b>proj</b>' })]);
    settle();

    expect(options()).toHaveLength(2);
    expect(options()[1].textContent).toContain('<b>proj</b>');
    expect(options()[1].querySelector('b')).toBeNull();
    expect(document.querySelector('[data-testid="quick-search-status"]')?.textContent).toBe('Results: 2');
  });

  it('drops outdated requests and outdated hits', () => {
    press({ key: '/' });
    type('acme');
    answers[0].next([hit(), hit({ id: 'p-2', title: 'Acme blog' })]);
    settle();
    expect(options()).toHaveLength(2);

    type('acme blog', 0);
    expect(options()).toHaveLength(1);
    settle(QUICK_SEARCH_DEBOUNCE_MS);
    type('other');
    expect(answers[1].observed).toBe(false);
    expect(options()).toHaveLength(0);
  });

  it('asks nothing for a single character', () => {
    press({ key: '/' });
    type('a');
    expect(service.search).not.toHaveBeenCalled();
  });

  it('keeps the pages and says so when the records fail, and searches again afterwards', () => {
    press({ key: '/' });
    type('proj');
    answers[0].error(new HttpErrorResponse({ status: 500 }));
    settle();
    expect(options()).toHaveLength(1);
    expect(document.querySelector('[data-testid="quick-search-failure"]')?.textContent).toContain('Try again');

    type('project');
    answers[1].error(new HttpErrorResponse({ status: 429 }));
    settle();
    expect(document.querySelector('[data-testid="quick-search-failure"]')?.textContent).toContain('in a minute');

    type('projects');
    answers[2].next([]);
    settle();
    expect(document.querySelector('[data-testid="quick-search-failure"]')).toBeNull();
  });

  it('names the area only for users who have both, own area first', () => {
    press({ key: '/' });
    type('acme');
    answers[0].next([hit({ area: 'admin', id: 'p-9' }), hit()]);
    settle();
    expect(document.querySelector('.badge')).toBeNull();

    fixture.componentRef.setInput('canAccessAdministration', true);
    settle();
    expect(options().map((option) => option.querySelector('.badge')?.textContent)).toEqual([
      'Customer area',
      'Administration',
    ]);
  });

  it('names pages of both areas after what they are for', () => {
    const page = (path: string, label: string) => ({
      item: { routerLink: [path], activePaths: [path], icon: 'bi-gear', label, title: label },
    });

    fixture.componentRef.setInput('canAccessAdministration', true);
    fixture.componentRef.setInput('navigation', [
      page('/settings/security', 'My security'),
      page('/cloud-accounts', 'My clouds'),
      page('/administration/customer-profiles', 'My customers'),
    ]);
    press({ key: '/' });
    type('my');
    settle();
    expect(options().map((option) => option.querySelector('.badge')?.textContent)).toEqual([
      'Authentication',
      'Customer area',
      'Administration',
    ]);
  });

  it('shows kinds with an exact hit first, and within a kind the exact one before the own area', () => {
    press({ key: '/' });
    type('acme');
    answers[0].next([
      hit({ type: 'services', id: 's-1', title: 'Acme web' }),
      hit({ id: 'p-1', title: 'Acme shop' }),
      hit({ id: 'p-2', title: 'ACME', area: 'admin' }),
      hit({ type: 'domain-manager.domain', id: 'd-1', title: 'Acme domain' }),
      hit({ type: 'unknown.kind', id: 'u-1', title: 'Acme unknown' }),
    ]);
    settle();

    expect(options().map((option) => option.textContent?.trim())).toEqual([
      expect.stringContaining('ACME'),
      expect.stringContaining('Acme shop'),
      expect.stringContaining('Acme web'),
      expect.stringContaining('Acme domain'),
    ]);
  });

  it('opens records of modules on the page the module names', () => {
    press({ key: '/' });
    type('acme');
    answers[0].next([hit({ type: 'domain-manager.domain', id: 'd-1', title: 'Acme domain' })]);
    settle();
    press({ key: 'Enter' }, input() as HTMLInputElement);

    expect(String(navigate.mock.calls[0][0])).toBe('/addons/registered-domains/d-1');
  });

  it('opens the hit with Enter and closes; the next search starts empty', () => {
    press({ key: '/' });
    type('acme');
    answers[0].next([hit({ area: 'admin' })]);
    settle();
    press({ key: 'Enter' }, input() as HTMLInputElement);

    expect(String(navigate.mock.calls[0][0])).toBe('/administration/projects/p-1');
    settle(1000);
    expect(input()).toBeNull();
    press({ key: '/' });
    expect(input()?.value).toBe('');
  });
});
