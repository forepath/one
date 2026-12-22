import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { AddonResponse, ChildAddonLink } from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcCheckPickerComponent,
  FpcCheckPickerRowDirective,
  FpcFormCheckComponent,
  type FpcCheckPickerItem,
} from '@forepath/shared/frontend/ui-components';

import { type ChildAddonSelection, toggleChildAddon, toggleMandatoryChildAddon } from './child-addon-selection';

/** Default hint on children declared by the parent's code module. */
export const CHILD_ADDON_DECLARED_BY_MODULE = $localize`:@@featureChildAddonsPicker-declaredByModule:Declared by module`;
/** Hint on required modules of the parent's code module (installed first, kept when the parent is removed). */
export const CHILD_ADDON_REQUIRED_MODULE = $localize`:@@featureChildAddonsPicker-requiredModule:Required by the module (installed first, kept when this add-on is removed)`;

interface ChildAddonRow {
  addon: AddonResponse;
  /** Set when a code module declares this child (shown ticked and locked). */
  declared: ChildAddonLink | null;
}

/**
 * Child addon picker of an addon, script or integrated stack (searchable `fpc-check-picker` with select-all): one
 * "include" check per addon and, once included, a "Mandatory" check. Select-all includes or removes the shown addons. Unticking include also clears mandatory, ticking mandatory also includes. Children
 * declared by a code module are shown ticked and disabled and never part of the emitted selection.
 */
@Component({
  selector: 'framework-child-addons-picker',
  standalone: true,
  imports: [FpcCheckPickerComponent, FpcCheckPickerRowDirective, FpcFormCheckComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './child-addons-picker.component.html',
  styleUrl: './child-addons-picker.component.scss',
})
export class ChildAddonsPickerComponent {
  /** Selectable addons (the parent itself already left out). */
  readonly addons = input<readonly AddonResponse[] | null | undefined>([]);
  readonly childAddonIds = input<readonly string[] | null | undefined>([]);
  readonly mandatoryChildAddonIds = input<readonly string[] | null | undefined>([]);
  /** Children declared by a code module (read-only). */
  readonly declared = input<readonly ChildAddonLink[] | null | undefined>([]);
  readonly disabled = input(false);
  /** Prefix of the check ids (unique per form). */
  readonly idPrefix = input('childAddon');
  readonly declaredHint = input(CHILD_ADDON_DECLARED_BY_MODULE);
  readonly requiredModuleHint = CHILD_ADDON_REQUIRED_MODULE;

  readonly selectionChange = output<ChildAddonSelection>();

  readonly searchPlaceholder = $localize`:@@featureChildAddonsPicker-searchPlaceholder:Search add-ons`;
  readonly noMatchesText = $localize`:@@featureChildAddonsPicker-noMatches:No add-ons match your search`;
  readonly selectAllAriaLabel = $localize`:@@featureChildAddonsPicker-selectAll:All shown add-ons`;

  readonly rows = computed<ChildAddonRow[]>(() => {
    const declaredById = new Map((this.declared() ?? []).map((link) => [link.addonId, link]));

    return (this.addons() ?? []).map((addon) => ({ addon, declared: declaredById.get(addon.id) ?? null }));
  });

  private readonly rowsById = computed(() => new Map(this.rows().map((row) => [row.addon.id, row])));

  /** Picker entries: name, description and key are searched; declared children are locked. */
  readonly items = computed<FpcCheckPickerItem[]>(() =>
    this.rows().map((row) => ({
      id: row.addon.id,
      label: row.addon.name,
      hint: row.addon.description ?? null,
      keywords: row.addon.key,
      disabled: row.declared !== null,
    })),
  );

  /** Included plus declared children (declared ones show ticked and count as selected). */
  readonly selectedIds = computed(() => [
    ...new Set([...this.selection().childAddonIds, ...(this.declared() ?? []).map((link) => link.addonId)]),
  ]);

  private readonly selection = computed<ChildAddonSelection>(() => ({
    childAddonIds: [...(this.childAddonIds() ?? [])],
    mandatoryChildAddonIds: [...(this.mandatoryChildAddonIds() ?? [])],
  }));

  isIncluded(addonId: string): boolean {
    return this.selection().childAddonIds.includes(addonId);
  }

  isMandatory(addonId: string): boolean {
    return this.selection().mandatoryChildAddonIds.includes(addonId);
  }

  onIncludeChange(addonId: string, checked: boolean): void {
    if (this.isDeclared(addonId)) return;

    this.selectionChange.emit(toggleChildAddon(this.selection(), addonId, checked));
  }

  /** Select-all of the shown entries: includes them or removes them (and their mandatory flag). */
  onIncludeAll(addonIds: readonly string[], checked: boolean): void {
    const next = addonIds
      .filter((addonId) => !this.isDeclared(addonId))
      .reduce((selection, addonId) => toggleChildAddon(selection, addonId, checked), this.selection());

    this.selectionChange.emit(next);
  }

  rowOf(addonId: string): ChildAddonRow | undefined {
    return this.rowsById().get(addonId);
  }

  onMandatoryChange(addonId: string, checked: boolean): void {
    if (this.isDeclared(addonId)) return;

    this.selectionChange.emit(toggleMandatoryChildAddon(this.selection(), addonId, checked));
  }

  private isDeclared(addonId: string): boolean {
    return (this.declared() ?? []).some((link) => link.addonId === addonId);
  }
}
