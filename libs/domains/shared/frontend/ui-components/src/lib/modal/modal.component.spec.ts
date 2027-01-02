import { Component, signal, ChangeDetectionStrategy } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { FpcButtonComponent } from '../button/button.component';
import { provideFpcControlSize } from '../control-size/control-size';

import { FpcModalFooterDirective } from './modal-footer.directive';
import { FpcModalComponent, fpcModalContentAtCap } from './modal.component';

@Component({
  standalone: true,
  imports: [FpcModalComponent, FpcModalFooterDirective, FpcButtonComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <fpc-modal [(open)]="open" title="Create thing">
      <p>Body <fpc-button class="body-action">Add row</fpc-button></p>
      <ng-template fpcModalFooter><fpc-button class="primary">Create</fpc-button></ng-template>
    </fpc-modal>
  `,
})
class ModalHostComponent {
  readonly open = signal(true);
}

describe('FpcModalComponent initial focus', () => {
  @Component({
    standalone: true,
    imports: [FpcModalComponent],
    template: `<fpc-modal [open]="true" title="Focus"
      ><input class="first" /><input class="wanted" data-autofocus
    /></fpc-modal>`,
  })
  class FocusHostComponent {}

  const opened = () => new Promise((resolve) => setTimeout(resolve, 100));
  const focused = () => (document.activeElement as HTMLElement).className;

  it('goes to the marked element', async () => {
    TestBed.createComponent(FocusHostComponent).detectChanges();
    await opened();
    expect(focused()).toBe('wanted');
  });

  it('stays where the content has set it meanwhile', async () => {
    TestBed.createComponent(FocusHostComponent).detectChanges();
    document.querySelector<HTMLElement>('.first')?.focus();
    await opened();
    expect(focused()).toBe('first');
  });

  it('goes to the dialog when nothing is marked', async () => {
    TestBed.createComponent(ModalHostComponent).detectChanges();
    await opened();
    expect(document.activeElement?.getAttribute('role')).toBe('dialog');
  });
});

describe('FpcModalComponent guardClose', () => {
  function setup(guard: boolean) {
    const fixture = TestBed.createComponent(FpcModalComponent);

    fixture.componentRef.setInput('guardClose', guard);
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    fixture.detectChanges();

    const requests: number[] = [];

    fixture.componentInstance.closeRequest.subscribe(() => requests.push(1));

    return { fixture, requests };
  }

  it('closes on Escape / close button without a guard', () => {
    const { fixture, requests } = setup(false);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(fixture.componentInstance.open()).toBe(false);
    expect(requests).toHaveLength(0);
  });

  it('asks the consumer instead of closing while guarded; open.set(false) still closes', () => {
    const { fixture, requests } = setup(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.btn-close')?.click();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(requests).toHaveLength(2);

    fixture.componentInstance.open.set(false);
    expect(fixture.componentInstance.open()).toBe(false);
  });
});

describe('FpcModalComponent footer contract', () => {
  function render() {
    // A dense console: buttons and fields default to `sm`.
    TestBed.configureTestingModule({ providers: [provideFpcControlSize('sm')] });

    const fixture = TestBed.createComponent(ModalHostComponent);

    fixture.detectChanges();
    fixture.detectChanges();

    return document.body;
  }

  afterEach(() => document.querySelectorAll('fpc-modal, .modal').forEach((el) => el.remove()));

  it('renders only the projected action(s), no Cancel', () => {
    const footer = render().querySelector('.modal-footer');

    expect(footer?.querySelectorAll('button')).toHaveLength(1);
    expect(footer?.textContent?.trim()).toBe('Create');
  });

  it('sizes footer actions like every other button of the app tier', () => {
    const root = render();

    expect(root.querySelector('.modal-footer .primary .btn')?.classList).toContain('btn-sm');
    expect(root.querySelector('.modal-body .body-action .btn')?.classList).toContain('btn-sm');
  });
});

@Component({
  standalone: true,
  imports: [FpcModalComponent, FpcModalFooterDirective, FpcButtonComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <fpc-modal [(open)]="open" title="Wizard">
      <form>
        <p>Step</p>
        <ng-template fpcModalFooter>
          <fpc-button class="next">Next</fpc-button>
          @if (lastStep()) {
            <fpc-button class="submit" type="submit">Order</fpc-button>
          }
        </ng-template>
      </form>
    </fpc-modal>
  `,
})
class WizardModalHostComponent {
  readonly open = signal(true);
  readonly lastStep = signal(false);
}

@Component({
  standalone: true,
  imports: [FpcModalComponent, FpcModalFooterDirective, FpcButtonComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <fpc-modal [(open)]="open" title="Catalog then wizard">
      <form>
        <p>Step</p>
        @if (showFooter()) {
          <div *fpcModalFooter>
            <fpc-button class="submit" type="submit">Order</fpc-button>
          </div>
        }
      </form>
    </fpc-modal>
  `,
})
class ConditionalFooterHostComponent {
  readonly open = signal(true);
  readonly showFooter = signal(false);
}

describe('FpcModalComponent footer submit linking', () => {
  it('links the submit button of a footer that sits inside a consumer @if (shown later)', async () => {
    const fixture = TestBed.createComponent(ConditionalFooterHostComponent);

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.componentInstance.showFooter.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));

    const form = document.body.querySelector('fpc-modal form') as HTMLFormElement | null;
    const submit = document.body.querySelector('.modal-footer .submit button') as HTMLButtonElement | null;

    expect(form?.id).toBeTruthy();
    expect(submit?.form).toBe(form);
    document.querySelectorAll('fpc-modal, .modal').forEach((el) => el.remove());
  });

  afterEach(() => document.querySelectorAll('fpc-modal, .modal').forEach((el) => el.remove()));

  it('links a submit button rendered with the footer to the owning form', async () => {
    const fixture = TestBed.createComponent(WizardModalHostComponent);

    fixture.componentInstance.lastStep.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();

    const form = document.body.querySelector('fpc-modal form') as HTMLFormElement | null;
    const submit = document.body.querySelector('.modal-footer .submit button') as HTMLButtonElement | null;

    expect(submit?.getAttribute('type')).toBe('submit');
    expect(submit?.getAttribute('form')).toBe(form?.id);
  });

  it('links a submit button that only appears later (wizard last step) to the owning form', async () => {
    const fixture = TestBed.createComponent(WizardModalHostComponent);

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.componentInstance.lastStep.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    // The MutationObserver callback runs after the DOM change: let it run before reading the attribute.
    await new Promise((resolve) => setTimeout(resolve, 0));

    const form = document.body.querySelector('fpc-modal form') as HTMLFormElement | null;
    const submit = document.body.querySelector('.modal-footer .submit button') as HTMLButtonElement | null;

    expect(form?.id).toBeTruthy();
    expect(submit?.getAttribute('form')).toBe(form?.id);
    expect(submit?.form).toBe(form);
  });
});

describe('fpcModalContentAtCap', () => {
  const box = (height: number): HTMLElement =>
    ({ getBoundingClientRect: () => ({ height }) as DOMRect }) as unknown as HTMLElement;
  const view = (maxHeight: string) => ({ getComputedStyle: () => ({ maxHeight }) as CSSStyleDeclaration });

  it('is capped once the content reaches its max-height', () => {
    expect(fpcModalContentAtCap(box(800), view('800px'))).toBe(true);
    expect(fpcModalContentAtCap(box(799.4), view('800px'))).toBe(true);
  });

  it('is not capped below the max-height or without one', () => {
    expect(fpcModalContentAtCap(box(420), view('800px'))).toBe(false);
    expect(fpcModalContentAtCap(box(420), view('none'))).toBe(false);
  });
});

describe('FpcModalComponent bodyScroll', () => {
  function body(bodyScroll?: boolean): HTMLElement | null {
    const fixture = TestBed.createComponent(FpcModalComponent);

    if (bodyScroll !== undefined) fixture.componentRef.setInput('bodyScroll', bodyScroll);

    fixture.componentRef.setInput('scrollable', true);
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    fixture.detectChanges();

    return document.querySelector('.modal-body');
  }

  afterEach(() => document.querySelectorAll('fpc-modal, .modal').forEach((el) => el.remove()));

  it('lets the body scroll by default', () => {
    expect(body()?.classList.contains('fpc-modal__body--fixed')).toBe(false);
  });

  it('keeps the body from scrolling for self-scrolling content', () => {
    expect(body(false)?.classList.contains('fpc-modal__body--fixed')).toBe(true);
  });
});

describe('FpcModalComponent that covers others', () => {
  @Component({
    standalone: true,
    imports: [FpcModalComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
      <fpc-modal class="form" [(open)]="form" title="Form"><input class="field" data-autofocus /></fpc-modal>
      <fpc-modal class="question" [(open)]="question" title="Question" coversOthers />
    `,
  })
  class NestedHostComponent {
    readonly form = signal(true);
    readonly question = signal(false);
  }

  const settled = async (fixture: { detectChanges(): void }) => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 200));
    fixture.detectChanges();
  };
  const isCovered = () => document.querySelector('fpc-modal.form')?.classList.contains('fpc-modal--covered');
  const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

  it('hides the form without closing it, and gives it back with its input and focus', async () => {
    const fixture = TestBed.createComponent(NestedHostComponent);
    const { form, question } = fixture.componentInstance;

    await settled(fixture);
    const field = document.querySelector<HTMLInputElement>('.field')!;

    field.value = 'typed';
    expect(document.activeElement).toBe(field);

    question.set(true);
    await settled(fixture);
    expect(isCovered()).toBe(true);

    escape();
    await settled(fixture);
    expect([form(), question()]).toEqual([true, false]);
    expect(isCovered()).toBe(false);
    expect(document.querySelector('.field')).toBe(field);
    expect(field.value).toBe('typed');
    expect(document.activeElement).toBe(field);
    expect(document.body.classList).toContain('modal-open');

    escape();
    await settled(fixture);
    expect(form()).toBe(false);
    expect(document.body.classList).not.toContain('modal-open');
  });

  it('lets the page scroll again when it was the only one', async () => {
    const fixture = TestBed.createComponent(NestedHostComponent);

    fixture.componentInstance.form.set(false);
    fixture.componentInstance.question.set(true);
    await settled(fixture);
    fixture.componentInstance.question.set(false);
    await settled(fixture);

    expect(document.body.classList).not.toContain('modal-open');
  });
});
