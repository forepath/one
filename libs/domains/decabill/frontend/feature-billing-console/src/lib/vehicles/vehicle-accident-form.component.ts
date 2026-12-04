import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminVehiclesService,
  type VehicleAccident,
  type VehicleAccidentInput,
  type VehicleAccidentParty,
  type VehicleAccidentWitness,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { firstValueFrom } from 'rxjs';

import { BillingAdminUserSelectComponent } from '../billing-admin-user-select/billing-admin-user-select.component';
import { formatBillingMoney } from '../billing-format';
import { numberInputValue } from '../optional-number-input.util';
import { CurrencySelectComponent } from '../shared/currency-select.component';
import { billingDownloadErrorMessage } from '../shared/download-error';

import { VehicleAttachmentsComponent } from './vehicle-attachments.component';
import {
  emptyVehicleLocation,
  vehicleLocation,
  VehicleLocationFieldComponent,
  type VehicleLocationValue,
} from './vehicle-location-field.component';
import { VehicleSelectComponent } from './vehicle-select.component';
import {
  accidentFaultLabel,
  accidentStatusLabel,
  accidentStatusState,
  emptyVehicleResource,
  fromLocalInput,
  saveVehicleBlob,
  textOrNull,
  toLocalInput,
  VEHICLE_ACCIDENT_FAULTS,
  VEHICLE_ACCIDENT_STATUSES,
} from './vehicles-ui';

type Money = string | number;

interface PartyForm {
  name: string;
  address: string;
  phone: string;
  email: string;
  licensePlate: string;
  vehicle: string;
  insurer: string;
  policyNumber: string;
  greenCardNumber: string;
  damage: string;
}

interface WitnessForm {
  name: string;
  address: string;
  phone: string;
}

interface AccidentForm {
  vehicleId: string | null;
  occurredAt: string;
  location: VehicleLocationValue;
  driverUserId: string;
  driverName: string;
  status: string;
  fault: string;
  description: string;
  circumstances: string;
  conditions: string;
  odometerKm: Money;
  injuries: boolean;
  injuriesDescription: string;
  policeInvolved: boolean;
  policeReportNumber: string;
  policeStation: string;
  vehicleDrivable: boolean;
  otherParties: PartyForm[];
  witnesses: WitnessForm[];
  damageDescription: string;
  estimatedDamage: Money;
  repairCost: Money;
  insuranceReimbursement: Money;
  deductible: Money;
  currency: string;
  insurer: string;
  insuranceClaimNumber: string;
  notes: string;
}

function emptyParty(): PartyForm {
  return {
    name: '',
    address: '',
    phone: '',
    email: '',
    licensePlate: '',
    vehicle: '',
    insurer: '',
    policyNumber: '',
    greenCardNumber: '',
    damage: '',
  };
}

function emptyWitness(): WitnessForm {
  return { name: '', address: '', phone: '' };
}

function emptyForm(vehicleId: string | null): AccidentForm {
  return {
    vehicleId,
    occurredAt: toLocalInput(new Date()),
    location: emptyVehicleLocation(),
    driverUserId: '',
    driverName: '',
    status: 'reported',
    fault: 'unknown',
    description: '',
    circumstances: '',
    conditions: '',
    odometerKm: '',
    injuries: false,
    injuriesDescription: '',
    policeInvolved: false,
    policeReportNumber: '',
    policeStation: '',
    vehicleDrivable: true,
    otherParties: [],
    witnesses: [],
    damageDescription: '',
    estimatedDamage: '',
    repairCost: '',
    insuranceReimbursement: '',
    deductible: '',
    currency: 'EUR',
    insurer: '',
    insuranceClaimNumber: '',
    notes: '',
  };
}

const text = (value: string | null | undefined) => value ?? '';
const money = (value: number | null | undefined): Money => (value === null || value === undefined ? '' : value);

function formFromAccident(a: VehicleAccident): AccidentForm {
  return {
    vehicleId: a.vehicleId,
    occurredAt: toLocalInput(a.occurredAt),
    location: vehicleLocation(a.address, a.lat, a.lon),
    driverUserId: text(a.driverUserId),
    driverName: text(a.driverName),
    status: a.status,
    fault: a.fault,
    description: a.description,
    circumstances: text(a.circumstances),
    conditions: text(a.conditions),
    odometerKm: money(a.odometerKm),
    injuries: a.injuries,
    injuriesDescription: text(a.injuriesDescription),
    policeInvolved: a.policeInvolved,
    policeReportNumber: text(a.policeReportNumber),
    policeStation: text(a.policeStation),
    vehicleDrivable: a.vehicleDrivable,
    otherParties: (a.otherParties ?? []).map((p) => ({
      name: text(p.name),
      address: text(p.address),
      phone: text(p.phone),
      email: text(p.email),
      licensePlate: text(p.licensePlate),
      vehicle: text(p.vehicle),
      insurer: text(p.insurer),
      policyNumber: text(p.policyNumber),
      greenCardNumber: text(p.greenCardNumber),
      damage: text(p.damage),
    })),
    witnesses: (a.witnesses ?? []).map((w) => ({ name: text(w.name), address: text(w.address), phone: text(w.phone) })),
    damageDescription: text(a.damageDescription),
    estimatedDamage: money(a.estimatedDamage),
    repairCost: money(a.repairCost),
    insuranceReimbursement: money(a.insuranceReimbursement),
    deductible: money(a.deductible),
    currency: a.currency || 'EUR',
    insurer: text(a.insurer),
    insuranceClaimNumber: text(a.insuranceClaimNumber),
    notes: text(a.notes),
  };
}

/** Only parties / witnesses with at least one value; empty strings become `null`. */
function cleanEntries<T extends object>(entries: readonly T[]): Array<Record<string, string | null>> {
  return entries
    .map((entry) =>
      Object.fromEntries(Object.entries(entry).map(([key, value]) => [key, textOrNull(String(value ?? ''))])),
    )
    .filter((entry) => Object.values(entry).some((value) => value !== null));
}

/**
 * Accident report (Schadenmeldung): what happened where and when (map), driver, other parties, witnesses, police,
 * injuries, damage and costs, insurance claim and the status workflow (reported → claim filed → in repair → settled →
 * closed); photos and the accident report PDF (spooled) once saved.
 */
@Component({
  selector: 'framework-vehicle-accident-form',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    BillingAdminUserSelectComponent,
    CurrencySelectComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    VehicleAttachmentsComponent,
    VehicleLocationFieldComponent,
    VehicleSelectComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './vehicle-accident-form.component.html',
  styles: [
    `
      .vehicle-accident-section {
        font-size: 0.75rem;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--bs-secondary-color);
        margin: 1.25rem 0 0.5rem;
      }
    `,
  ],
})
export class VehicleAccidentFormComponent {
  readonly open = model(false);
  /** Accident to edit (`null` = new report). */
  readonly accidentId = input<string | null>(null);
  readonly vehicleId = input<string | null>(null);
  readonly readOnly = input(false);

  private readonly facade = inject(VehiclesFacade);
  private readonly service = inject(AdminVehiclesService);

  readonly createTitle = $localize`:@@featureVehiclesAccident-create:Report accident`;
  readonly editTitle = $localize`:@@featureVehiclesAccident-edit:Accident`;
  readonly addPartyLabel = $localize`:@@featureVehiclesAccident-addParty:Add other party`;
  readonly addWitnessLabel = $localize`:@@featureVehiclesAccident-addWitness:Add witness`;
  readonly removeLabel = $localize`:@@featureVehiclesAccident-remove:Remove`;
  readonly reportLabel = $localize`:@@featureVehiclesAccident-report:Accident report (PDF)`;
  readonly partyLabel = $localize`:@@featureVehiclesAccident-party:Other party`;
  readonly witnessLabel = $localize`:@@featureVehiclesAccident-witness:Witness`;
  readonly statuses = VEHICLE_ACCIDENT_STATUSES;
  readonly faults = VEHICLE_ACCIDENT_FAULTS;
  readonly statusLabel = accidentStatusLabel;
  readonly statusState = accidentStatusState;
  readonly faultLabel = accidentFaultLabel;

  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });
  private readonly accidentResource = toSignal(this.facade.accident$, {
    initialValue: emptyVehicleResource<VehicleAccident>(),
  });
  readonly current = computed(() => {
    const data = this.accidentResource().data;

    return data && data.id === this.accidentId() ? data : null;
  });
  readonly loading = computed(() => Boolean(this.accidentId()) && !this.current() && !this.accidentResource().error);
  readonly loadError = computed(() => (this.accidentId() ? this.accidentResource().error : null));

  form: AccidentForm = emptyForm(null);
  /** The form was filled from this accident (reloads after saving do not overwrite edits in progress). */
  private filledFrom: string | null = null;
  private readonly submitted = signal(false);
  readonly downloading = signal(false);
  readonly downloadError = signal<string | null>(null);

  constructor() {
    effect(() => {
      if (this.open()) {
        untracked(() => {
          const id = this.accidentId();

          this.facade.clearMutation();
          this.submitted.set(false);
          this.downloadError.set(null);
          this.filledFrom = null;
          this.form = emptyForm(this.vehicleId());

          if (id) this.facade.load({ key: 'accident', id });
        });
      }
    });

    effect(() => {
      const accident = this.current();

      if (accident && this.open()) {
        untracked(() => {
          if (this.filledFrom !== accident.id) {
            this.filledFrom = accident.id;
            this.form = formFromAccident(accident);
          }
        });
      }
    });

    effect(() => {
      const last = this.lastMutation();

      if (last && (last.kind === 'createAccident' || last.kind === 'updateAccident')) {
        untracked(() => {
          if (this.submitted()) {
            this.submitted.set(false);
            this.open.set(false);
          }
        });
      }
    });
  }

  get editing(): boolean {
    return this.accidentId() !== null;
  }

  get netCost(): string {
    const repair = numberInputValue(this.form.repairCost);
    const reimbursement = numberInputValue(this.form.insuranceReimbursement) ?? 0;

    return repair === null
      ? '-'
      : formatBillingMoney(Math.round((repair - reimbursement) * 100) / 100, this.form.currency);
  }

  addParty(): void {
    this.form.otherParties = [...this.form.otherParties, emptyParty()];
  }

  removeParty(index: number): void {
    this.form.otherParties = this.form.otherParties.filter((_, i) => i !== index);
  }

  addWitness(): void {
    this.form.witnesses = [...this.form.witnesses, emptyWitness()];
  }

  removeWitness(index: number): void {
    this.form.witnesses = this.form.witnesses.filter((_, i) => i !== index);
  }

  valid(): boolean {
    const f = this.form;

    return Boolean(f.vehicleId && fromLocalInput(f.occurredAt) && f.description.trim());
  }

  submit(): void {
    if (!this.valid() || this.readOnly()) return;

    const f = this.form;
    const dto: VehicleAccidentInput = {
      vehicleId: f.vehicleId ?? undefined,
      occurredAt: fromLocalInput(f.occurredAt),
      description: f.description.trim(),
      address: textOrNull(f.location.address),
      lat: f.location.lat,
      lon: f.location.lon,
      driverUserId: f.driverUserId || null,
      driverName: textOrNull(f.driverName),
      status: f.status,
      fault: f.fault,
      circumstances: textOrNull(f.circumstances),
      conditions: textOrNull(f.conditions),
      odometerKm: numberInputValue(f.odometerKm),
      injuries: f.injuries,
      injuriesDescription: f.injuries ? textOrNull(f.injuriesDescription) : null,
      policeInvolved: f.policeInvolved,
      policeReportNumber: f.policeInvolved ? textOrNull(f.policeReportNumber) : null,
      policeStation: f.policeInvolved ? textOrNull(f.policeStation) : null,
      vehicleDrivable: f.vehicleDrivable,
      otherParties: cleanEntries(f.otherParties) as VehicleAccidentParty[],
      witnesses: cleanEntries(f.witnesses) as VehicleAccidentWitness[],
      damageDescription: textOrNull(f.damageDescription),
      estimatedDamage: numberInputValue(f.estimatedDamage),
      repairCost: numberInputValue(f.repairCost),
      insuranceReimbursement: numberInputValue(f.insuranceReimbursement),
      deductible: numberInputValue(f.deductible),
      currency: f.currency || undefined,
      insurer: textOrNull(f.insurer),
      insuranceClaimNumber: textOrNull(f.insuranceClaimNumber),
      notes: textOrNull(f.notes),
    };
    const id = this.accidentId();

    this.submitted.set(true);
    this.facade.mutate(id ? { kind: 'updateAccident', id, dto } : { kind: 'createAccident', dto });
  }

  async downloadReport(): Promise<void> {
    const accident = this.current();

    if (!accident) return;

    this.downloadError.set(null);
    this.downloading.set(true);

    try {
      const blob = await firstValueFrom(
        this.service.downloadAccidentReport(accident.id, this.viewTenantId() ?? undefined),
      );

      saveVehicleBlob(blob, `accident-report-${accident.accidentNumber}.pdf`);
    } catch (error) {
      this.downloadError.set(billingDownloadErrorMessage(error));
    } finally {
      this.downloading.set(false);
    }
  }
}
