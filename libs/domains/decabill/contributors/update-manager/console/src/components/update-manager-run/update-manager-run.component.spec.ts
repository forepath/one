import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { UpdateManagerFacade } from '../../state/update-manager/update-manager.facade';
import { createUpdateManagerFacade, findByTestId, RUN } from '../../testing/update-manager.testing';

import { UpdateManagerRunComponent } from './update-manager-run.component';

describe('UpdateManagerRunComponent', () => {
  let facade: ReturnType<typeof createUpdateManagerFacade>;
  let fixture: ComponentFixture<UpdateManagerRunComponent>;

  beforeEach(() => {
    facade = createUpdateManagerFacade();
    TestBed.configureTestingModule({
      imports: [UpdateManagerRunComponent],
      providers: [{ provide: UpdateManagerFacade, useValue: facade }],
    });
    fixture = TestBed.createComponent(UpdateManagerRunComponent);
  });

  it('shows a task with its output', () => {
    facade.selectedRun$.next({ ...RUN, logTail: 'Setting up openssl\nERROR: boom\n' });
    fixture.detectChanges();

    expect(findByTestId(fixture, 'update-manager-run')?.textContent).toContain('Running');
    const output = findByTestId(fixture, 'update-manager-output');

    expect(output?.textContent).toContain('Setting up openssl');
    expect(output?.querySelectorAll('.update-manager-run__log-line')).toHaveLength(2);
    expect(output?.querySelector('.update-manager-run__log--error')?.textContent).toBe('ERROR');
  });

  it('says when there is no output yet', () => {
    facade.selectedRun$.next(RUN);
    fixture.detectChanges();
    expect(findByTestId(fixture, 'update-manager-no-output')).not.toBeNull();
  });

  it('follows the output until somebody scrolls up', () => {
    const grow = (logTail: string): void => {
      facade.selectedRun$.next({ ...RUN, logTail });
      fixture.detectChanges();
    };

    grow('a');
    const output = findByTestId(fixture, 'update-manager-output') as HTMLElement;

    Object.defineProperty(output, 'scrollHeight', { value: 500 });
    grow('a\nb');
    expect(output.scrollTop).toBe(500);

    output.scrollTop = 10;
    output.dispatchEvent(new Event('scroll'));
    grow('a\nb\nc');
    expect(output.scrollTop).toBe(10);
  });
});
