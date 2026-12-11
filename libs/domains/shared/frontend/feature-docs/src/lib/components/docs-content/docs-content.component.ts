import { CommonModule, DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  AfterViewInit,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  PLATFORM_ID,
  signal,
  ViewChild,
  ViewContainerRef,
  ChangeDetectionStrategy,
} from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { DocMetadata, docsRoutePathForFile, resolveDocsRelativePath } from '@forepath/shared/frontend/util-docs-parser';

import { DocsLocaleService } from '../../services/docs-locale.service';
import { MermaidDiagramComponent } from '../mermaid-diagram/mermaid-diagram.component';

/**
 * Component for rendering markdown content
 */
/** Marks rewritten docs page links (a class, since Angular's sanitizer drops `data-*` attributes). */
const INTERNAL_LINK_CLASS = 'docs-internal-link';
/** Height of the sticky docs header (same offset as the table of contents). */
const HEADER_OFFSET = 80;

@Component({
  selector: 'framework-docs-content',
  imports: [CommonModule],
  templateUrl: './docs-content.component.html',
  styleUrls: ['./docs-content.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
  host: { '(click)': 'onContentClick($event)' },
})
export class DocsContentComponent implements AfterViewInit {
  private readonly sanitizer = inject(DomSanitizer);
  private readonly document = inject<Document>(DOCUMENT);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly viewContainer = inject(ViewContainerRef);
  private readonly docsLocale = inject(DocsLocaleService);
  private readonly router = inject(Router);
  /** Page whose URL fragment was already scrolled to (once per loaded page). */
  private scrolledFor: DocMetadata | null = null;

  /**
   * Documentation metadata
   */
  metadata = input<DocMetadata | null>(null);

  /**
   * Mermaid diagrams extracted from content
   */
  readonly mermaidDiagrams = signal<Array<{ id: string; code: string }>>([]);

  /**
   * Sanitized HTML content
   */
  readonly htmlContent = computed(() => {
    const meta = this.metadata();

    if (!meta?.html) {
      return '';
    }

    // Process HTML to replace mermaid code blocks with placeholders
    let html = meta.html;
    // Replace mermaid code blocks with placeholders (diagrams are handled separately via effect)
    const mermaidRegex = /<pre><code class="language-mermaid">([\s\S]*?)<\/code><\/pre>/gi;
    let match;
    let diagramIndex = 0;

    while ((match = mermaidRegex.exec(html)) !== null) {
      const diagramId = `mermaid-${diagramIndex++}`;

      html = html.replace(match[0], `<div class="mermaid-placeholder" data-diagram-id="${diagramId}"></div>`);
    }

    // Each table scrolls sideways in its own box, so a wide one does not widen the page.
    html = html.replace(/<table\b[\s\S]*?<\/table>/gi, (table) => `<div class="docs-table-scroll">${table}</div>`);

    // Process links to convert to router links
    html = this.processLinks(html);

    return this.sanitizer.sanitize(1, html) || '';
  });

  @ViewChild('contentContainer', { static: false })
  private contentContainer!: ElementRef<HTMLDivElement>;

  constructor() {
    // Extract mermaid diagrams when metadata changes
    effect(() => {
      const meta = this.metadata();

      if (!meta) {
        this.mermaidDiagrams.set([]);

        return;
      }

      // Extract mermaid diagrams from raw markdown content (not HTML) to avoid HTML entity encoding issues
      // This is more reliable than extracting from HTML
      const mermaidDiagrams: Array<{ id: string; code: string }> = [];

      // Try to extract from raw content first (if available)
      if (meta.content) {
        const mermaidRegex = /```mermaid\s*([\s\S]*?)```/gi;
        let match;
        let diagramIndex = 0;

        while ((match = mermaidRegex.exec(meta.content)) !== null) {
          const diagramId = `mermaid-${diagramIndex++}`;
          let code = match[1].trim();

          // Clean up the code: normalize line endings and trim
          code = code.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();

          mermaidDiagrams.push({ id: diagramId, code });
        }
      }

      // Fallback: if no raw content or no diagrams found, try extracting from HTML
      if (mermaidDiagrams.length === 0 && meta.html) {
        const mermaidRegex = /<pre><code class="language-mermaid">([\s\S]*?)<\/code><\/pre>/gi;
        let match;
        let diagramIndex = 0;

        while ((match = mermaidRegex.exec(meta.html)) !== null) {
          const diagramId = `mermaid-${diagramIndex++}`;
          let code = match[1];

          // Decode HTML entities that might have been encoded by marked
          if (isPlatformBrowser(this.platformId)) {
            const tempDiv = this.document.createElement('div');

            tempDiv.innerHTML = code;
            code = tempDiv.textContent || tempDiv.innerText || code;
          } else {
            // During SSR, use a simple decode approach
            code = code
              .replace(/&lt;/g, '<')
              .replace(/&gt;/g, '>')
              .replace(/&quot;/g, '"')
              .replace(/&#39;/g, "'")
              // `&amp;` last so `&amp;quot;` decodes to `&quot;`, not `"`.
              .replace(/&amp;/g, '&');
          }

          // Clean up the code: normalize line endings and trim
          code = code.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();

          mermaidDiagrams.push({ id: diagramId, code });
        }
      }

      this.mermaidDiagrams.set(mermaidDiagrams);
    });

    // Add IDs to headings for anchor links when metadata changes
    // Also replace mermaid placeholders when diagrams are ready
    // Note: contentContainer may not be available yet, so we check in ngAfterViewInit too
    effect(() => {
      const meta = this.metadata();
      const diagrams = this.mermaidDiagrams();

      if (meta && this.contentContainer) {
        // Use setTimeout to ensure DOM is ready
        setTimeout(() => {
          this.addHeadingIds(meta.headings);

          this.scrollToUrlFragmentOnce(meta);

          // Replace placeholders if diagrams are ready
          if (diagrams.length > 0) {
            this.replaceMermaidPlaceholders();
          }

          // Remove links to non-existent files
          this.removeInvalidLinks();
        }, 0);
      }
    });
  }

  ngAfterViewInit(): void {
    // Trigger heading ID assignment if metadata is already loaded
    // This handles the case where metadata was set before the view was initialized
    const meta = this.metadata();
    const diagrams = this.mermaidDiagrams();

    if (meta && this.contentContainer) {
      setTimeout(() => {
        this.addHeadingIds(meta.headings);
        this.scrollToUrlFragmentOnce(meta);

        // Only replace if diagrams are ready
        if (diagrams.length > 0) {
          this.replaceMermaidPlaceholders();
        }
      }, 100); // Slightly longer delay to ensure DOM is fully ready
    }
  }

  /**
   * Replace mermaid placeholders in the DOM with actual rendered diagrams
   */
  private replaceMermaidPlaceholders(): void {
    if (!this.contentContainer || !isPlatformBrowser(this.platformId)) {
      return;
    }

    const container = this.contentContainer.nativeElement;
    const diagrams = this.mermaidDiagrams();

    // Only process if we have diagrams
    if (diagrams.length === 0) {
      return;
    }

    // Find all mermaid code blocks (either placeholders or actual code blocks)
    // We need to find the actual <pre> elements to replace, not just the code elements
    const preElements = Array.from(container.querySelectorAll('pre'));
    const mermaidPreElements: Element[] = [];

    // Filter to only include <pre> elements that contain mermaid code
    for (const pre of preElements) {
      const codeElement = pre.querySelector('code.language-mermaid');
      const placeholder = pre.querySelector('.mermaid-placeholder');

      if (codeElement || placeholder) {
        mermaidPreElements.push(pre);
      }
    }

    // Also check for standalone placeholder divs (not inside pre)
    const standalonePlaceholders = Array.from(container.querySelectorAll('.mermaid-placeholder')).filter(
      (p) => !p.closest('pre'),
    );
    // Combine both: pre elements first, then standalone placeholders
    // This matches the order they appear in the HTML
    const allElementsToReplace = [...mermaidPreElements, ...standalonePlaceholders];

    if (allElementsToReplace.length === 0) {
      return;
    }

    // Ensure we don't process more elements than we have diagrams
    const elementsToProcess = allElementsToReplace.slice(0, diagrams.length);

    // Process in reverse order to avoid index issues when replacing DOM elements
    // When we replace an element, it doesn't affect the indices of elements we haven't processed yet
    for (let i = elementsToProcess.length - 1; i >= 0; i--) {
      const elementToReplace = elementsToProcess[i];
      const diagram = diagrams[i];

      if (!diagram || !elementToReplace.parentNode) {
        continue;
      }

      // Skip if already replaced (check if element still exists in DOM)
      if (!elementToReplace.parentNode) {
        continue;
      }

      // Create a wrapper div for the mermaid diagram
      const wrapper = this.document.createElement('div');

      wrapper.className = 'mermaid-diagram-wrapper';

      // Create the mermaid diagram component dynamically
      // First create it in the view container (for Angular change detection)
      const componentRef = this.viewContainer.createComponent(MermaidDiagramComponent);

      componentRef.setInput('diagramCode', diagram.code);

      // Get the component's host element
      const componentElement = componentRef.location.nativeElement;

      // Remove it from the view container's location
      componentElement.remove();

      // Append it to the wrapper
      wrapper.appendChild(componentElement);

      // Replace element with the wrapper (which now contains the component)
      elementToReplace.parentNode.replaceChild(wrapper, elementToReplace);
    }
  }

  /**
   * Rewrites relative Markdown links (`../security/x.md#a`) to the page's route, relative to the document base
   * (`docs/security/x#a`, so `<base href="/de/">` keeps the locale) and marks them with {@link INTERNAL_LINK_CLASS}
   * (classes survive Angular's HTML sanitizer, `data-*` and `routerLink` do not). Links leaving the docs keep no
   * `href` and are unlinked later. YAML links (OpenAPI specs) open in a new tab; external links stay as they are.
   */
  private processLinks(html: string): string {
    const metadata = this.metadata();

    if (!metadata) {
      return html;
    }

    const filePath = metadata.path;
    const baseDir = filePath.includes('/') ? filePath.substring(0, filePath.lastIndexOf('/')) : '';

    return html.replace(/<a href="([^"]+)"/gi, (match, href: string) => {
      if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//') || href.startsWith('/') || href.startsWith('#')) {
        return match;
      }

      const hashIndex = href.indexOf('#');
      const linkPath = hashIndex === -1 ? href : href.substring(0, hashIndex);
      const fragment = hashIndex === -1 ? '' : href.substring(hashIndex);

      if (/\.ya?ml$/i.test(linkPath)) {
        return `<a href="${href}" target="_blank" rel="noopener noreferrer"`;
      }

      if (!/\.md$/i.test(linkPath)) {
        return match;
      }

      const resolved = resolveDocsRelativePath(baseDir, linkPath);

      if (resolved === null) {
        return `<a class="${INTERNAL_LINK_CLASS}"`;
      }

      return `<a href="${docsRoutePathForFile(resolved).substring(1)}${fragment}" class="${INTERNAL_LINK_CLASS}"`;
    });
  }

  /**
   * Unlinks internal links whose page does not exist in any locale (untranslated pages redirect to the source
   * locale, so they stay linked) and links that leave the docs, keeping their text.
   */
  private removeInvalidLinks(): void {
    if (!this.contentContainer || !isPlatformBrowser(this.platformId)) {
      return;
    }

    const container = this.contentContainer.nativeElement;

    for (const link of Array.from(container.querySelectorAll<HTMLAnchorElement>(`a.${INTERNAL_LINK_CLASS}`))) {
      const href = link.getAttribute('href');
      const routePath = href ? `/${href.split('#')[0]}` : null;

      if (routePath && this.docsLocale.pageExists(routePath)) {
        continue;
      }

      link.parentNode?.replaceChild(this.document.createTextNode(link.textContent ?? ''), link);
    }
  }

  /**
   * In-page navigation for content links: internal page links use the router (no reload, locale kept), `#anchor`
   * links scroll within the page (with `<base href>` the browser would resolve them against the site root).
   * Modified clicks (new tab, …) keep the browser default.
   */
  onContentClick(event: MouseEvent): void {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const target = event.target as Element | null;
    const link = target?.closest?.('a');
    const href = link?.getAttribute('href');

    if (!link || !href || !this.contentContainer?.nativeElement.contains(link)) {
      return;
    }

    if (href.startsWith('#')) {
      event.preventDefault();
      this.scrollToFragment(href.substring(1));
      this.document.defaultView?.history.replaceState(
        this.document.defaultView.history.state,
        '',
        `${this.document.location.pathname}${this.document.location.search}${href}`,
      );

      return;
    }

    if (link.classList.contains(INTERNAL_LINK_CLASS)) {
      event.preventDefault();
      void this.router.navigateByUrl(`/${href}`);
    }
  }

  /** Scrolls to the URL fragment once per loaded page (deep links, links to a heading of another page). */
  private scrollToUrlFragmentOnce(meta: DocMetadata): void {
    if (meta === this.scrolledFor || !this.contentContainer) {
      return;
    }

    this.scrolledFor = meta;
    this.scrollToFragment(this.document.location?.hash?.substring(1) ?? '');
  }

  /**
   * Scrolls the docs content area (or the window) to the heading with the given id (URL-encoded or not), below the
   * sticky header like the table of contents does; no-op when there is none.
   */
  private scrollToFragment(fragment: string): void {
    if (!fragment || !this.contentContainer) {
      return;
    }

    let id = fragment;

    try {
      id = decodeURIComponent(fragment);
    } catch {
      // Keep the raw fragment.
    }

    const element = this.document.getElementById(id);

    if (!element) {
      return;
    }

    const container = element.closest<HTMLElement>('.docs-content-area-container');

    if (container) {
      const top =
        element.getBoundingClientRect().top -
        container.getBoundingClientRect().top +
        container.scrollTop -
        HEADER_OFFSET;

      container.scrollTo({ top });
    } else {
      this.document.defaultView?.scrollTo({
        top: element.getBoundingClientRect().top + (this.document.defaultView?.scrollY ?? 0) - HEADER_OFFSET,
      });
    }
  }

  /**
   * Add IDs to headings for anchor links
   */
  private addHeadingIds(headings: Array<{ id: string; text: string }>): void {
    if (!this.contentContainer) {
      return;
    }

    const container = this.contentContainer.nativeElement;
    const headingElements = container.querySelectorAll('h1, h2, h3, h4, h5, h6');

    headingElements.forEach((heading, index) => {
      if (index < headings.length) {
        heading.id = headings[index].id;
      }
    });
  }

  /**
   * Get mermaid diagram code by ID
   */
  getMermaidCode(diagramId: string): string | null {
    const diagram = this.mermaidDiagrams().find((d) => d.id === diagramId);

    return diagram?.code || null;
  }
}
