import { ElementRef, Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { FpcTooltipComponent } from './tooltip.component';

describe('FpcTooltipComponent on the server', () => {
  it('is destroyed without touching the document while closed', () => {
    TestBed.configureTestingModule({
      providers: [{ provide: ElementRef, useValue: new ElementRef({ parentElement: null }) }],
    });

    const tooltip = runInInjectionContext(TestBed.inject(Injector), () => new FpcTooltipComponent());
    const access = jest.spyOn(Document.prototype, 'body', 'get').mockImplementation(() => {
      throw new ReferenceError('document is not defined');
    });

    try {
      expect(() => tooltip.ngOnDestroy()).not.toThrow();
    } finally {
      access.mockRestore();
    }
  });
});
