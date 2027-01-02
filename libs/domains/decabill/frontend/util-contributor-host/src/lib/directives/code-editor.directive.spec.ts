import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { CODE_EDITOR } from '../constants/host-services.tokens';

import { CodeEditorDirective } from './code-editor.directive';

@Component({
  selector: 'decabill-test-editor',
  template: '<button (click)="valueChange.emit(\'b: 2\')">{{ language() }} {{ editorHeight() }} {{ value() }}</button>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestEditorComponent {
  readonly value = input('');
  readonly language = input('');
  readonly readOnly = input(false);
  readonly editorHeight = input('');
  readonly valueChange = output<string>();
}

@Component({
  selector: 'decabill-test-form',
  imports: [CodeEditorDirective],
  template: '<ng-container decabillCodeEditor [(value)]="yaml" language="yaml" height="24rem" />',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestFormComponent {
  readonly yaml = signal('a: 1');
}

describe('CodeEditorDirective', () => {
  async function show(load: () => Promise<typeof TestEditorComponent>) {
    TestBed.configureTestingModule({
      imports: [TestFormComponent],
      providers: [{ provide: CODE_EDITOR, useValue: load }],
    });

    const fixture = TestBed.createComponent(TestFormComponent);

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    return fixture;
  }

  it('loads the editor of the console and passes the text in both directions', async () => {
    const fixture = await show(async () => TestEditorComponent);
    const button = (fixture.nativeElement as HTMLElement).querySelector('button')!;

    expect(button.textContent).toBe('yaml 24rem a: 1');
    button.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.yaml()).toBe('b: 2');
    expect(button.textContent).toBe('yaml 24rem b: 2');
  });

  it('creates no editor when the form is closed before it is loaded', async () => {
    let finish: (editor: typeof TestEditorComponent) => void = () => undefined;
    const fixture = await show(() => new Promise((resolve) => (finish = resolve)));

    fixture.destroy();
    finish(TestEditorComponent);
    await new Promise((resolve) => setTimeout(resolve));
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });
});
