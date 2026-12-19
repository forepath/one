import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { FpcCollapsibleCardComponent, provideFpcCollapsibleCardLabels } from './collapsible-card.component';

@Component({
  standalone: true,
  imports: [FpcCollapsibleCardComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `<fpc-collapsible-card
    title="References"
    collapseId="testCollapse"
    [forceOpen]="force"
    (collapsed)="collapsed = collapsed + 1"
  >
    <button id="projected" type="button">Body</button>
  </fpc-collapsible-card>`,
})
class HostComponent {
  collapsed = 0;
  force = false;
}

describe('FpcCollapsibleCardComponent', () => {
  function setup() {
    TestBed.configureTestingModule({ imports: [HostComponent] });

    const fixture = TestBed.createComponent(HostComponent);
    const element = fixture.nativeElement as HTMLElement;

    fixture.detectChanges();

    const body = () => element.querySelector('#testCollapse') as HTMLElement;
    const chevronButton = () => element.querySelector('[data-testid="collapsible-card-toggle"] button') as HTMLElement;
    const chevron = () => element.querySelector('.fpc-collapsible-card__chevron') as HTMLElement;

    return { fixture, element, body, chevronButton, chevron };
  }

  it('starts collapsed with a chevron button bound to the body', () => {
    const { element, body, chevronButton, chevron } = setup();

    expect(element.textContent).toContain('References');
    expect(body().classList.contains('collapse')).toBe(true);
    expect(body().classList.contains('show')).toBe(false);
    expect(chevronButton().getAttribute('aria-expanded')).toBe('false');
    expect(chevron().classList.contains('bi-chevron-down')).toBe(true);
    expect(chevron().classList.contains('fpc-collapsible-card__chevron--open')).toBe(false);
  });

  it('toggles on a click anywhere in the header, flipping the chevron', () => {
    const { fixture, element, body, chevronButton, chevron } = setup();

    (element.querySelector('.fpc-item-card__header') as HTMLElement).click();
    fixture.detectChanges();
    expect(body().classList.contains('show')).toBe(true);
    expect(chevronButton().getAttribute('aria-expanded')).toBe('true');
    expect(chevron().classList.contains('fpc-collapsible-card__chevron--open')).toBe(true);

    (element.querySelector('.fpc-list-header__title-text') as HTMLElement).click();
    fixture.detectChanges();
    expect(body().classList.contains('show')).toBe(false);
    expect(fixture.componentInstance.collapsed).toBe(1);
  });

  it('toggles once per chevron click and never on clicks inside the body', () => {
    const { fixture, element, body, chevronButton } = setup();

    chevronButton().click();
    fixture.detectChanges();
    expect(body().classList.contains('show')).toBe(true);

    (element.querySelector('#projected') as HTMLElement).click();
    fixture.detectChanges();
    expect(body().classList.contains('show')).toBe(true);
    expect(fixture.componentInstance.collapsed).toBe(0);
  });

  it('opens the body while forceOpen is set (e.g. an invalid field that blocks saving)', () => {
    const { fixture, body, chevronButton } = setup();

    fixture.componentInstance.force = true;
    fixture.detectChanges();
    expect(body().classList.contains('show')).toBe(true);
    expect(chevronButton().getAttribute('aria-expanded')).toBe('true');
  });

  it('shows a warning triangle in front of the title only while a warning is set', () => {
    @Component({
      standalone: true,
      imports: [FpcCollapsibleCardComponent],
      changeDetection: ChangeDetectionStrategy.Eager,
      template: `<fpc-collapsible-card title="Billing currency" collapseId="cur" [warning]="warning"
        >x</fpc-collapsible-card
      >`,
    })
    class WarningHostComponent {
      warning: string | null = null;
    }

    TestBed.configureTestingModule({ imports: [WarningHostComponent] });

    const fixture = TestBed.createComponent(WarningHostComponent);
    const element = fixture.nativeElement as HTMLElement;

    fixture.detectChanges();
    expect(element.querySelector('[data-testid="collapsible-card-warning"]')).toBeNull();

    fixture.componentInstance.warning = 'Cannot be changed';
    fixture.detectChanges();

    const icon = element.querySelector('[data-testid="collapsible-card-warning"]') as HTMLElement;

    expect(icon.tagName.toLowerCase()).toBe('fpc-badge');
    expect(icon.querySelector('.bi-exclamation-triangle')).toBeTruthy();
    expect(icon.getAttribute('aria-label')).toBe('Cannot be changed');
    expect(icon.getAttribute('title')).toBe('Cannot be changed');
    expect(icon.closest('.fpc-list-header__title')).toBeTruthy();
  });

  it('binds the open state two-way and keeps header actions from toggling', () => {
    @Component({
      standalone: true,
      imports: [FpcCollapsibleCardComponent],
      changeDetection: ChangeDetectionStrategy.Eager,
      template: `<fpc-collapsible-card title="Refs" collapseId="bound" [(expanded)]="open">
        <button fpcCollapsibleCardActions id="action" type="button" (click)="actions = actions + 1">Act</button>
        <span fpcCollapsibleCardTitle id="titleExtra">3</span>
        body
      </fpc-collapsible-card>`,
    })
    class BoundHostComponent {
      open = true;
      actions = 0;
    }

    TestBed.configureTestingModule({ imports: [BoundHostComponent] });

    const fixture = TestBed.createComponent(BoundHostComponent);
    const element = fixture.nativeElement as HTMLElement;

    fixture.detectChanges();
    expect(element.querySelector('#bound')?.classList.contains('show')).toBe(true);
    expect(element.querySelector('.fpc-list-header__title #titleExtra')).toBeTruthy();

    (element.querySelector('#action') as HTMLElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.actions).toBe(1);
    expect(fixture.componentInstance.open).toBe(true);

    (element.querySelector('.fpc-item-card__header') as HTMLElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open).toBe(false);
  });

  it('uses app-wide labels from provideFpcCollapsibleCardLabels', () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideFpcCollapsibleCardLabels({ show: 'Anzeigen', hide: 'Ausblenden' })],
    });

    const fixture = TestBed.createComponent(HostComponent);

    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('[data-testid="collapsible-card-toggle"] button')
        ?.getAttribute('aria-label'),
    ).toBe('Anzeigen');
  });
});
