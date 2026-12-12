import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { AddonResponse, ChildAddonLink } from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcFormCheckComponent } from '@forepath/shared/frontend/ui-components';

import { type ChildAddonSelection, toggleChildAddon, toggleMandatoryChildAddon } from './child-addon-selection';

/** Default hint on children declared by the parent's code module. */
export const CHILD_ADDON_DECLARED_BY_MODULE = $localize`:@@featureChildAddonsPicker-declaredByModule:Declared by module`;

interface ChildAddonRow {
  addon: AddonResponse;
  /** Set when a code module declares this child (shown ticked and locked). */
  declared: ChildAddonLink | null;
}

/**
 * Child addon picker of an addon, CloudInit config or integrated stack: one "include" check per addon and, once
 * included, a "Mandatory" check. Unticking include also clears mandatory, ticking mandatory also includes. Children
 * declared by a code module are shown ticked and disabled and never part of the emitted selection.
 */
@Component({
  selector: 'framework-child-addons-picker',
  standalone: true,
  imports: [FpcFormCheckComponent],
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

  readonly selectionChange = output<ChildAddonSelection>();

  readonly rows = computed<ChildAddonRow[]>(() => {
    const declaredById = new Map((this.declared() ?? []).map((link) => [link.addonId, link]));

    return (this.addons() ?? []).map((addon) => ({ addon, declared: declaredById.get(addon.id) ?? null }));
  });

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

  onMandatoryChange(addonId: string, checked: boolean): void {
    if (this.isDeclared(addonId)) return;

    this.selectionChange.emit(toggleMandatoryChildAddon(this.selection(), addonId, checked));
  }

  private isDeclared(addonId: string): boolean {
    return (this.declared() ?? []).some((link) => link.addonId === addonId);
  }
}
