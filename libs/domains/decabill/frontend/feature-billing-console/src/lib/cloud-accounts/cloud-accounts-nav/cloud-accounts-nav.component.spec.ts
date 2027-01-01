import '@angular/localize/init';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { CloudAccountsNavComponent } from './cloud-accounts-nav.component';

describe('CloudAccountsNavComponent', () => {
  function create(active: 'cloud' | 'dns') {
    TestBed.configureTestingModule({ imports: [CloudAccountsNavComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(CloudAccountsNavComponent);

    fixture.componentRef.setInput('active', active);
    fixture.detectChanges();

    return fixture;
  }

  it('always shows both sections', () => {
    const text = create('cloud').nativeElement.textContent;

    expect(text).toContain('Cloud');
    expect(text).toContain('DNS');
  });

  it('switches between the sections', () => {
    const element = create('dns').nativeElement as HTMLElement;
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const [cloud, dns, domains] = Array.from(element.querySelectorAll<HTMLElement>('[role="tab"]'));

    dns.click();
    expect(navigate).not.toHaveBeenCalled();
    cloud.click();
    expect(navigate).toHaveBeenLastCalledWith('/cloud-accounts');
    domains.click();
    expect(navigate).toHaveBeenLastCalledWith('/cloud-accounts/domains');
  });
});
