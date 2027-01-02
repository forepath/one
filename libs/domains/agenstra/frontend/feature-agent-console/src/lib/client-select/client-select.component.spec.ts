import { type ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { ClientsService } from '@forepath/agenstra/frontend/data-access-agent-console';
import { of } from 'rxjs';

import { ClientSelectComponent } from './client-select.component';

describe('ClientSelectComponent', () => {
  const listClients = jest.fn(() => of([{ id: 'c1', name: 'Website' }]));
  let fixture: ComponentFixture<ClientSelectComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [{ provide: ClientsService, useValue: { listClients } }] });
    fixture = TestBed.createComponent(ClientSelectComponent);
    fixture.detectChanges();
  });

  it('searches workspaces and offers them with name and id', fakeAsync(() => {
    const field = fixture.nativeElement.querySelector('input') as HTMLInputElement;

    field.value = 'web';
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    tick(300);
    fixture.detectChanges();

    expect(listClients).toHaveBeenCalledWith({ search: 'web', limit: 20 });

    const option = document.querySelector('[data-testid="fpc-record-select-option"]') as HTMLElement;

    expect(option.textContent).toContain('Website');
    expect(option.textContent).toContain('c1');

    option.dispatchEvent(new MouseEvent('mousedown', { cancelable: true }));
    fixture.detectChanges();

    expect(fixture.componentInstance.selectedClientId()).toBe('c1');
    expect(fixture.nativeElement.textContent).toContain('Website');
  }));

  it('shows the name of a preset workspace that the page knows, and gives an empty text after clearing', () => {
    fixture.componentRef.setInput('clients', [{ id: 'c2', name: 'Shop' }]);
    fixture.componentRef.setInput('selectedClientId', 'c2');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Shop');

    (fixture.nativeElement.querySelector('.btn-close') as HTMLElement).click();
    expect(fixture.componentInstance.selectedClientId()).toBe('');
  });
});
