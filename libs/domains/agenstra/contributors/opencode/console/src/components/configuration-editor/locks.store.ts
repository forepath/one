import { Injectable, inject } from '@angular/core';
import {
  AGENT_CONFIG_TAB_LOCK_PATHS,
  type AgentConfigTabId,
  normalizeStoredLocks,
  parseTabIdFromLock,
  tabLockPointer,
} from '@forepath/agenstra/shared/util-opencode-config';

import { isTabLockedByParent, isDraftLockActive } from '../../utils/lock-visibility.utils';

import { AllowDenyStore } from './allow-deny.store';
import { DraftStore } from './draft.store';
import { RawJsonStore } from './raw-json.store';
import { SecretsStore } from './secrets.store';

/** Locks for the levels below. */
@Injectable()
export class LocksStore {
  private readonly draft = inject(DraftStore);
  private readonly rawJson = inject(RawJsonStore);
  private readonly allowDeny = inject(AllowDenyStore);
  private readonly secrets = inject(SecretsStore);

  setDraftLock(pointer: string, locked: boolean): void {
    if (!this.draft.canManageLocks()) {
      return;
    }

    const normalized = pointer.startsWith('/') ? pointer : `/${pointer}`;
    const current = new Set(this.draft.locks());

    if (locked) {
      // Freeze the inherited/default value - discard local overlay edits for this path first.
      if (!isDraftLockActive([...current], normalized)) {
        this.resetLocalValuesForLock(normalized);
      }

      current.add(normalized);
    } else {
      current.delete(normalized);
    }

    this.draft.locks.set(normalizeStoredLocks([...current]));
    this.rawJson.showDraft();
    this.rawJson.showOverrides();
    this.allowDeny.showDefaultModel();
    this.rawJson.validateRaw();
    this.rawJson.validateOverrides();
    this.allowDeny.applyListChange(normalized.slice(1));
  }

  toggleDraftLock(pointer: string): void {
    if (!this.canToggleLock(pointer)) {
      return;
    }

    this.setDraftLock(pointer, !this.draft.isDraftLocked(pointer));
  }

  /** Authors may toggle only locks they own - not parent-enforced locks. */
  canToggleLock(pointer: string): boolean {
    return this.draft.canManageLocks() && !this.draft.isParentLocked(pointer);
  }

  /** Icon for the tab-bar lock action (always shown; read-only when not toggleable). */
  tabLockActionIcon(tabId: AgentConfigTabId | string): string | null {
    return this.tabLockActionPressed(tabId) ? 'lock-fill' : 'unlock';
  }

  tabLockActionPressed(tabId: AgentConfigTabId | string): boolean {
    return this.isTabLockedByParent(tabId) || this.draft.isDraftLocked(this.tabLockPath(tabId));
  }

  tabLockActionLabel(tabId: AgentConfigTabId | string): string {
    if (!this.canToggleLock(this.tabLockPath(tabId))) {
      return this.tabLockActionPressed(tabId)
        ? $localize`:@@opencode-lockedByHigherLayer:Locked by a higher layer`
        : $localize`:@@opencode-unlockedInherited:Not locked by a higher layer`;
    }

    return this.draft.isDraftLocked(this.tabLockPath(tabId))
      ? $localize`:@@opencode-unlockTabAria:Unlock entire tab for lower layers`
      : $localize`:@@opencode-lockTabAria:Lock entire tab for lower layers`;
  }

  listLockAria(pointer: string): string {
    if (!this.canToggleLock(pointer)) {
      return this.listLockIconLocked(pointer)
        ? $localize`:@@opencode-lockedByHigherLayer:Locked by a higher layer`
        : $localize`:@@opencode-unlockedInherited:Not locked by a higher layer`;
    }

    return this.draft.isDraftLocked(pointer)
      ? $localize`:@@opencode-unlockList:Unlock list for lower layers`
      : $localize`:@@opencode-lockList:Lock list for lower layers`;
  }

  listLockIconLocked(pointer: string): boolean {
    return this.draft.isParentLocked(pointer) || this.draft.isDraftLocked(pointer);
  }

  isTabLockedByParent(tabId: AgentConfigTabId | string): boolean {
    return isTabLockedByParent(this.draft.lockedPaths(), tabId);
  }

  toggleTabLock(tabId: AgentConfigTabId | string): void {
    this.toggleDraftLock(this.tabLockPath(tabId));
  }

  private tabLockPath(tabId: AgentConfigTabId | string): string {
    return tabLockPointer(tabId);
  }

  /**
   * Drop local overlay values for a lock pointer so the locked snapshot is the inherited/default
   * value (effective), not an in-progress edit on this layer.
   */
  private resetLocalValuesForLock(pointer: string): void {
    const tabId = parseTabIdFromLock(pointer);

    if (tabId) {
      for (const owned of AGENT_CONFIG_TAB_LOCK_PATHS[tabId]) {
        this.resetLocalValuesForLock(owned);
      }

      return;
    }

    if (pointer === '/overrides') {
      this.draft.overrides.set({});

      return;
    }

    if (pointer.startsWith('/secrets/')) {
      const key = pointer.slice('/secrets/'.length);

      if (!key) {
        return;
      }

      this.secrets.secretDrafts.update((current) => {
        const next = { ...current };

        delete next[key];

        return next;
      });

      if (this.secrets.secretKeys().includes(key)) {
        this.secrets.clearSecretKeys.update((current) => new Set(current).add(key));
      }

      return;
    }

    const dotPath = pointer.replace(/^\//, '').replace(/\//g, '.');

    if (!dotPath) {
      return;
    }

    this.draft.clearPath(dotPath);
  }
}
