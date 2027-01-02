import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { UpdateManagerFacade } from '../../state/update-manager/update-manager.facade';
import { createUpdateManagerFacade, OVERVIEW } from '../../testing/update-manager.testing';

import { UpdateManagerPackagesDialogComponent } from './update-manager-packages-dialog.component';

describe('UpdateManagerPackagesDialogComponent', () => {
  let facade: ReturnType<typeof createUpdateManagerFacade>;
  let fixture: ComponentFixture<UpdateManagerPackagesDialogComponent>;

  beforeEach(() => {
    facade = createUpdateManagerFacade();
    TestBed.configureTestingModule({
      imports: [UpdateManagerPackagesDialogComponent],
      providers: [{ provide: UpdateManagerFacade, useValue: facade }],
    });
    fixture = TestBed.createComponent(UpdateManagerPackagesDialogComponent);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('request', { mode: 'remove', manager: 'apt' });
    fixture.detectChanges();
  });

  const form = (): {
    text: { (): string; set(text: string): void };
    managers(): readonly { manager: string }[];
    isValid(): boolean;
    submit(): void;
  } => fixture.componentInstance as never;

  it('sends typed packages and closes', () => {
    form().text.set('htop, jq');
    expect(form().isValid()).toBe(true);
    form().submit();

    expect(facade.startTask).toHaveBeenCalledWith('remove:apt', {
      kind: 'remove',
      manager: 'apt',
      packages: ['htop', 'jq'],
    });
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('refuses names that are none', () => {
    form().text.set('rm;id');
    form().submit();

    expect(form().isValid()).toBe(false);
    expect(facade.startTask).not.toHaveBeenCalled();
  });

  it('starts empty for every request and only offers managers that can do it', () => {
    const [apt] = OVERVIEW.managers;
    const flatpak = { ...apt, manager: 'flatpak' as const, capabilities: { ...apt.capabilities, install: false } };

    form().text.set('htop');
    facade.overview$.next({ ...OVERVIEW, managers: [apt, flatpak] });
    fixture.componentRef.setInput('request', { mode: 'install', manager: 'apt' });
    fixture.detectChanges();

    expect(form().text()).toBe('');
    expect(
      form()
        .managers()
        .map(({ manager }) => manager),
    ).toEqual(['apt']);
  });
});
