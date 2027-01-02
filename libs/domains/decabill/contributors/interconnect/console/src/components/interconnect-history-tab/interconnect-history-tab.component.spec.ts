import { byTestId, renderInterconnect } from '../../testing/interconnect-tabs.testing';
import { DETAIL, SECTIONS } from '../../testing/interconnect.testing';

import { InterconnectHistoryTabComponent } from './interconnect-history-tab.component';

describe('InterconnectHistoryTabComponent', () => {
  const setup = () => renderInterconnect(InterconnectHistoryTabComponent, { detail: DETAIL });

  it('names the change, the member and who made it', () => {
    const { fixture } = setup();
    const text = (fixture.nativeElement as HTMLElement).textContent;

    expect(text).toContain('Member added');
    expect(text).toContain('gateway-1');
    expect(text).toContain('Customer or system');
  });

  it('waits only for the first answer and shows its error', () => {
    const { fixture, component, facade } = setup();

    facade.sectionLoading$.next({ policy: false, routing: false, peerings: false, history: true });
    expect(component.loading()).toBe(false);

    facade.sections$.next({ ...SECTIONS, history: null });
    expect(component.loading()).toBe(true);

    facade.sectionErrors$.next({ history: 'Not now' });
    fixture.detectChanges();
    expect(byTestId('interconnect-history-error') ?? fixture.nativeElement).toHaveProperty(
      'textContent',
      expect.stringContaining('Not now'),
    );
  });
});
