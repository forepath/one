import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ModuleGridComponent } from './module-grid.component';

const MODULES = [
  {
    id: 'backups',
    label: 'Backups',
    description: 'Backups and restores of your services',
    icon: 'bi-archive',
    moduleName: 'Backups',
    link: '/addons/backups',
  },
  {
    id: 'domains',
    label: 'DNS zones',
    description: 'DNS zones and subdomains of your services',
    icon: 'bi-globe',
    moduleName: 'DNS',
    link: '/addons/domains',
  },
];

describe('ModuleGridComponent', () => {
  let fixture: ComponentFixture<ModuleGridComponent>;
  const cards = () => [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>('[data-testid^="module-card-"]'),
  ];

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ModuleGridComponent], providers: [provideRouter([])] });
    fixture = TestBed.createComponent(ModuleGridComponent);
    fixture.componentRef.setInput('modules', MODULES);
    fixture.detectChanges();
  });

  it('shows a card per module that links to its page', () => {
    expect(cards().map((card) => card.getAttribute('href'))).toEqual(['/addons/backups', '/addons/domains']);
    expect(cards()[1].textContent).toContain('DNS zones and subdomains');
  });

  it('names the add-on on every card', () => {
    expect(cards().map((card) => card.querySelector('fpc-badge')?.textContent?.trim())).toEqual(['Backups', 'DNS']);
  });

  it('searches name, description and add-on', () => {
    fixture.componentInstance.search.set('services dns');
    fixture.detectChanges();
    expect(cards()).toHaveLength(1);

    fixture.componentInstance.search.set('nothing');
    fixture.detectChanges();
    expect(cards()).toHaveLength(0);
    expect((fixture.nativeElement as HTMLElement).querySelector('fpc-empty-state')).not.toBeNull();
  });
});
