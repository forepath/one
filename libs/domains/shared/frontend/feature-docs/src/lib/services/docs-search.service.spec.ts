import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { SearchIndex } from '@forepath/shared/frontend/util-docs-parser';

import { DocsSearchService } from './docs-search.service';

describe('DocsSearchService', () => {
  let service: DocsSearchService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [DocsSearchService, { provide: HttpClient, useValue: {} }],
    });
    service = TestBed.inject(DocsSearchService);
  });

  function indexWith(title: string, content = ''): SearchIndex {
    return { entries: [{ path: '/docs/page', title, summary: '', content, headings: [] }] };
  }

  it('highlights a plain term in the title', () => {
    const [result] = service.search('setup', indexWith('Setup guide'));

    expect(result.highlights[0]).toBe('Title: <mark>Setup</mark> guide');
  });

  it('matches regular expression characters literally instead of throwing', () => {
    expect(() => service.search('(a+', indexWith('Retry (a+b) policy'))).not.toThrow();

    const [result] = service.search('(a+', indexWith('Retry (a+b) policy'));

    expect(result.highlights[0]).toBe('Title: Retry <mark>(a+</mark>b) policy');
  });

  it('escapes HTML of the index text before highlighting', () => {
    const [result] = service.search('img', indexWith('<img src=x onerror=alert(1)> image'));

    expect(result.highlights[0]).toBe('Title: &lt;<mark>img</mark> src=x onerror=alert(1)&gt; image');
    expect(result.highlights[0]).not.toContain('<img');
  });

  it('escapes HTML in the search term', () => {
    const [result] = service.search('<b>', indexWith('Use <b> tags'));

    expect(result.highlights[0]).toBe('Title: Use <mark>&lt;b&gt;</mark> tags');
  });
});
