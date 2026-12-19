import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import type { DocumentSigningTarget } from '@forepath/decabill/frontend/data-access-billing-console';
import { map } from 'rxjs';

import { DocumentSigningComponent } from '../document-signing/document-signing.component';

/**
 * Signing link of an external signer (`/sign/:token` from the invitation email). Open to everybody: anonymous
 * visitors and signed-in users alike (the link token is the signer's credential; the code from the email confirms).
 */
@Component({
  selector: 'framework-public-signing-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DocumentSigningComponent],
  templateUrl: './public-signing-page.component.html',
  styleUrl: './public-signing-page.component.scss',
})
export class PublicSigningPageComponent implements OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly document = inject(DOCUMENT);
  /** The URL carries the link token: no referrer while the page is open (restored on leave). */
  private readonly referrerMeta = this.applyNoReferrer();

  private readonly token = toSignal(this.route.paramMap.pipe(map((params) => params.get('token'))), {
    initialValue: this.route.snapshot.paramMap.get('token'),
  });

  readonly target = computed<DocumentSigningTarget | null>(() => {
    const token = this.token();

    return token ? { kind: 'public', token } : null;
  });

  ngOnDestroy(): void {
    this.referrerMeta.restore();
  }

  private applyNoReferrer(): { restore: () => void } {
    const head = this.document.head;
    const existing = head?.querySelector<HTMLMetaElement>('meta[name="referrer"]') ?? null;
    const previous = existing?.content ?? null;
    const meta = existing ?? this.document.createElement('meta');

    meta.name = 'referrer';
    meta.content = 'no-referrer';

    if (!existing) head?.appendChild(meta);

    return {
      restore: () => {
        if (previous === null) meta.remove();
        else meta.content = previous;
      },
    };
  }
}
