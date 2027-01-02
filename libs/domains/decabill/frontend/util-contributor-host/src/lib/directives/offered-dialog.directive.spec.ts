import { ChangeDetectionStrategy, Component, EnvironmentInjector, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { consoleOffer } from '@forepath/shared/shared/util-contributor-contract';

import { CONTRIBUTOR_OFFERS } from '../constants/host-services.tokens';

import { OfferedDialogDirective } from './offered-dialog.directive';

const DIALOG = consoleOffer<string>('sample', 'dialog');

@Component({
  selector: 'decabill-test-dialog',
  template: '{{ context() ?? "closed" }}',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestDialogComponent {
  readonly context = input<string | null>(null);
}

@Component({
  selector: 'decabill-test-page',
  imports: [OfferedDialogDirective],
  template: '<ng-container [decabillOfferedDialog]="dialog" [context]="context()" />',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPageComponent {
  readonly dialog = DIALOG;
  readonly context = signal<string | null>(null);
}

describe('OfferedDialogDirective', () => {
  function open(isOffered: boolean) {
    const findDialog = jest.fn(async () =>
      isOffered ? { component: TestDialogComponent, environmentInjector: TestBed.inject(EnvironmentInjector) } : null,
    );

    TestBed.configureTestingModule({
      imports: [TestPageComponent],
      providers: [{ provide: CONTRIBUTOR_OFFERS, useValue: { find: jest.fn(), findDialog } }],
    });

    const fixture = TestBed.createComponent(TestPageComponent);
    const show = async (context: string | null): Promise<string> => {
      fixture.componentInstance.context.set(context);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      return fixture.nativeElement.textContent;
    };

    return { show, findDialog };
  }

  it('loads the dialog once, when it is opened', async () => {
    const { show, findDialog } = open(true);

    expect(await show(null)).toBe('');
    expect(findDialog).not.toHaveBeenCalled();
    expect([await show('first'), await show(null), await show('second')]).toEqual(['first', 'closed', 'second']);
    expect(findDialog.mock.calls).toEqual([[DIALOG]]);
  });

  it('stays empty when nobody offers the dialog', async () => {
    expect(await open(false).show('first')).toBe('');
  });
});
