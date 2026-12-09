import { CommonModule } from '@angular/common';
import { Component, DestroyRef, inject, OnInit, ChangeDetectionStrategy, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { PublicWithdrawalFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import type {
  PublicWithdrawalAddressee,
  PublicWithdrawalStep,
  PublicWithdrawalTargetType,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import {
  IdentityAuthLegalLinksComponent,
  IdentityAuthMarkStackComponent,
  IdentityAuthMascotComponent,
} from '@forepath/identity/frontend';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcFormCheckGroupComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcLaneHeaderComponent,
  FpcOtpInputComponent,
  FpcSpinnerComponent,
  FpcSectionRowComponent,
  FpcSectionColumnComponent,
  FpcFormTextDirective,
} from '@forepath/shared/frontend/ui-components';
import type { Observable } from 'rxjs';

/** Subscription numbers (SUB-123456) and article order numbers (ORD-2026-00001), as the server validates them. */
const SUBSCRIPTION_NUMBER_PATTERN = /^SUB-\d{6}$/i;
/** Order number; surrounding spaces (pasted) are allowed, the request trims them. */
const ORDER_NUMBER_PATTERN = /^\s*ORD-\d{4}-\d{5,}\s*$/i;

type DetailsForm = {
  subscriptionNumber: string;
  orderNumber: string;
  customerName: string;
  email: string;
  company: string;
  orderedOn: string;
  receivedOn: string;
};

@Component({
  selector: 'framework-public-withdrawal',
  imports: [
    IdentityAuthMascotComponent,
    IdentityAuthLegalLinksComponent,
    IdentityAuthMarkStackComponent,
    FpcFormTextDirective,
    FpcSectionRowComponent,
    FpcSectionColumnComponent,
    CommonModule,
    ReactiveFormsModule,
    RouterModule,
    FpcOtpInputComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormCheckComponent,
    FpcFormCheckGroupComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcLaneHeaderComponent,
    FpcSpinnerComponent,
  ],
  styleUrls: ['./public-withdrawal.component.scss'],
  templateUrl: './public-withdrawal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
})
export class PublicWithdrawalComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly publicWithdrawalFacade = inject(PublicWithdrawalFacade);
  protected readonly environment = inject(ENVIRONMENT);

  detailsForm!: FormGroup;
  codeForm!: FormGroup;
  acknowledgeForm!: FormGroup;
  formSubmitted = false;

  /** What is withdrawn: a subscription or an article order (switches the number field and the texts). */
  readonly targetType = signal<PublicWithdrawalTargetType>('subscription');

  readonly orderedOnHint = $localize`:@@featurePublicWithdrawal-orderedOnHelp:The date you placed the order (see your order confirmation).`;
  readonly subscriptionReceivedOnHint = $localize`:@@featurePublicWithdrawal-receivedOnHelp:Required only if your service was already received or deployed.`;
  readonly articleOrderReceivedOnHint = $localize`:@@featurePublicWithdrawal-articleOrderReceivedOnHelp:Required only if you already received articles of the order.`;
  readonly subscriptionAcknowledgeLabel = $localize`:@@featurePublicWithdrawal-acknowledgeLabel:I hereby withdraw from the contract for the subscription I provided in accordance with applicable statutory withdrawal rights.`;
  readonly articleOrderAcknowledgeLabel = $localize`:@@featurePublicWithdrawal-acknowledgeArticleOrderLabel:I hereby withdraw from the contract for the order of goods I provided in accordance with applicable statutory withdrawal rights.`;

  protected readonly requestId = toSignal(this.publicWithdrawalFacade.requestId$, { initialValue: null });
  protected readonly confirmationToken = toSignal(this.publicWithdrawalFacade.confirmationToken$, {
    initialValue: null,
  });

  readonly step$: Observable<PublicWithdrawalStep> = this.publicWithdrawalFacade.step$;
  readonly resumed$: Observable<boolean> = this.publicWithdrawalFacade.resumed$;
  readonly addressee$: Observable<PublicWithdrawalAddressee | null> = this.publicWithdrawalFacade.addressee$;
  readonly addresseeLoading$: Observable<boolean> = this.publicWithdrawalFacade.addresseeLoading$;
  readonly addresseeError$: Observable<string | null> = this.publicWithdrawalFacade.addresseeError$;
  readonly loading$: Observable<boolean> = this.publicWithdrawalFacade.loading$;
  readonly verifying$: Observable<boolean> = this.publicWithdrawalFacade.verifying$;
  readonly confirming$: Observable<boolean> = this.publicWithdrawalFacade.confirming$;
  readonly error$: Observable<string | null> = this.publicWithdrawalFacade.error$;
  readonly successMessage$: Observable<string | null> = this.publicWithdrawalFacade.successMessage$;

  ngOnInit(): void {
    this.publicWithdrawalFacade.loadAddressee();

    this.detailsForm = this.fb.group({
      subscriptionNumber: ['', [Validators.required, Validators.pattern(SUBSCRIPTION_NUMBER_PATTERN)]],
      // Enabled only for article orders (a disabled control does not count for the form's validity).
      orderNumber: [{ value: '', disabled: true }, [Validators.required, Validators.pattern(ORDER_NUMBER_PATTERN)]],
      customerName: ['', [Validators.required, Validators.maxLength(255)]],
      email: ['', [Validators.required, Validators.email]],
      company: ['', [Validators.maxLength(255)]],
      orderedOn: ['', [Validators.required]],
      receivedOn: [''],
    });

    this.codeForm = this.fb.group({
      code: ['', [Validators.required, Validators.pattern(/^[A-Z0-9]{6}$/)]],
    });

    this.acknowledgeForm = this.fb.group({
      acknowledgeWithdrawal: [false, [Validators.requiredTrue]],
    });

    this.step$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((step) => {
      this.formSubmitted = false;

      if (step === 'acknowledge') {
        this.acknowledgeForm.reset({ acknowledgeWithdrawal: false });
      }
    });
  }

  onTargetTypeSelect(value: string): void {
    const targetType: PublicWithdrawalTargetType = value === 'article_order' ? 'article_order' : 'subscription';

    if (targetType === this.targetType()) {
      return;
    }

    this.targetType.set(targetType);

    const subscriptionNumber = this.detailsForm.get('subscriptionNumber');
    const orderNumber = this.detailsForm.get('orderNumber');

    if (targetType === 'article_order') {
      subscriptionNumber?.disable();
      orderNumber?.enable();
    } else {
      orderNumber?.disable();
      subscriptionNumber?.enable();
    }
  }

  onSubmitDetails(): void {
    this.formSubmitted = true;

    if (this.detailsForm.invalid) {
      this.markAllTouched(this.detailsForm);

      return;
    }

    const value = this.detailsForm.getRawValue() as DetailsForm;
    const targetType = this.targetType();

    this.publicWithdrawalFacade.requestWithdrawal({
      targetType,
      ...(targetType === 'article_order'
        ? { orderNumber: value.orderNumber.trim().toUpperCase() }
        : { subscriptionNumber: value.subscriptionNumber.trim().toUpperCase() }),
      customerName: value.customerName.trim(),
      email: value.email.trim(),
      company: value.company?.trim() || undefined,
      orderedOn: value.orderedOn,
      receivedOn: value.receivedOn?.trim() || undefined,
    });
  }

  onSubmitCode(): void {
    this.formSubmitted = true;

    if (this.codeForm.invalid) {
      this.markAllTouched(this.codeForm);

      return;
    }

    const requestId = this.requestId();

    if (!requestId) {
      return;
    }

    const code = (this.codeForm.get('code')?.value as string).trim().toUpperCase();

    this.publicWithdrawalFacade.verifyCode({ requestId, code });
  }

  onSubmitAcknowledge(): void {
    this.formSubmitted = true;

    if (this.acknowledgeForm.invalid) {
      this.markAllTouched(this.acknowledgeForm);

      return;
    }

    const requestId = this.requestId();
    const confirmationToken = this.confirmationToken();

    if (!requestId || !confirmationToken) {
      return;
    }

    this.publicWithdrawalFacade.confirmWithdrawal({
      requestId,
      acknowledgeWithdrawal: true,
      confirmationToken,
    });
  }

  onDismissError(): void {
    this.publicWithdrawalFacade.clearError();
  }

  onDismissSuccess(): void {
    this.publicWithdrawalFacade.clearSuccessMessage();
  }

  private markAllTouched(form: FormGroup): void {
    Object.keys(form.controls).forEach((key) => {
      form.get(key)?.markAsTouched();
    });
  }
}
