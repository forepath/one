import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { CATALOG_SEARCH_DELAY_MS } from '../../constants/editor.constants';
import { SectionPage, createEditor } from '../../testing/editor.testing';

import { CatalogTypeaheadComponent } from './catalog-typeahead.component';
import { ProviderSearchStore } from './provider-search.store';

describe('CatalogTypeaheadComponent', () => {
  it('searches and reports what is chosen', async () => {
    const { facade } = createEditor();
    const search = TestBed.inject(ProviderSearchStore);
    const fixture = TestBed.createComponent(CatalogTypeaheadComponent);
    const page = new SectionPage(fixture);
    const picked: unknown[] = [];

    facade.searchProviders.mockReturnValue(of([{ id: 'openai', name: 'OpenAI', env: [], models: [] }]));

    for (const [name, value] of Object.entries({ search, field: 'override', inputId: 'find', placeholder: 'Find' })) {
      fixture.componentRef.setInput(name, value);
    }

    fixture.componentInstance.picked.subscribe((item) => picked.push((item as { id: string }).id));
    await page.settle();
    await page.enter('#find', 'open');
    await new Promise((resolve) => setTimeout(resolve, CATALOG_SEARCH_DELAY_MS + 50));
    await page.settle();

    const option = document.querySelector<HTMLElement>('.dropdown-item');

    expect(option?.textContent).toContain('OpenAI (openai)');
    option?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await page.settle();

    expect(picked).toEqual(['openai']);
    expect(search.queryOf('override')).toBe('');
    expect(document.querySelector('.dropdown-item')).toBeNull();
  });
});
