import type { WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { AntivirusFacade } from '../../state/antivirus/antivirus.facade';
import { createAntivirusFacade } from '../../testing/antivirus.testing';

import { AntivirusScanDialogComponent } from './antivirus-scan-dialog.component';

/** The parts that the template uses. */
interface Dialog {
  target: WritableSignal<string>;
  pathsText: WritableSignal<string>;
  isValid(): boolean;
  start(): void;
}

describe('AntivirusScanDialogComponent', () => {
  const facade = createAntivirusFacade();
  let fixture: ComponentFixture<AntivirusScanDialogComponent>;
  let dialog: Dialog;

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [AntivirusScanDialogComponent],
      providers: [{ provide: AntivirusFacade, useValue: facade }],
    });
    fixture = TestBed.createComponent(AntivirusScanDialogComponent);
    dialog = fixture.componentInstance as unknown as Dialog;
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
  });

  it('scans the whole system by default and closes', () => {
    dialog.start();

    expect(facade.run).toHaveBeenCalledWith({ kind: 'startScan', input: { target: 'full' } }, 'scan');
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('only starts with folders that the server accepts', () => {
    dialog.target.set('paths');
    expect(dialog.isValid()).toBe(false);
    dialog.start();
    expect(facade.run).not.toHaveBeenCalled();

    dialog.pathsText.set('/srv');
    dialog.start();
    expect(facade.run).toHaveBeenCalledWith({ kind: 'startScan', input: { target: 'paths', paths: ['/srv'] } }, 'scan');
  });

  it('starts over when it is opened again', () => {
    dialog.target.set('paths');
    dialog.pathsText.set('/srv');
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    expect([dialog.target(), dialog.pathsText()]).toEqual(['full', '']);
  });
});
