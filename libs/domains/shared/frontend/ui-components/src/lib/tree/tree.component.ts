import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  TemplateRef,
  afterNextRender,
  computed,
  contentChild,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { FpcDensityService } from '../density/density.service';
import { FpcLongPressDirective } from '../long-press/long-press.directive';
import { FpcSpinnerComponent } from '../spinner/spinner.component';

import { FpcTreeActionsDirective } from './tree-actions.directive';
import { fpcSelectTreeRow, fpcTreeDescendantIds, type FpcTreeSelectionGesture } from './tree-selection.utils';
import {
  FpcTreeCommand,
  FpcTreeDraft,
  FpcTreeNode,
  FpcTreeRow,
  fpcFlattenTree,
  fpcScrollIntoView,
  fpcTreePath,
  fpcVirtualWindow,
} from './tree.model';

/** A context-menu request for a node (right click, long press, `Shift+F10` / the menu key). */
export interface FpcTreeContextMenuEvent<T = unknown> {
  node: FpcTreeNode<T>;
  x: number;
  y: number;
}

const ROW_HEIGHT = { compact: 28, comfortable: 34 } as const;
const DRAFT_ID = 'fpc-tree-draft';
let nextTreeId = 0;

/** A line of the tree: a node, or the field for a name that is being typed. */
type TreeLine<T> = FpcTreeRow<T> & { isDraft?: boolean };

/**
 * Virtualized, keyboard-accessible tree (`role="tree"`, WAI-ARIA tree view keys). Data-driven:
 * pass `nodes`; expansion and selection are two-way (`expanded`, `selectedId`). Lazy children:
 * a node with `hasChildren` and no `children` emits `expandRequest` when expanded. Each node shows
 * an icon, a health dot (`status`), a `●` draft mark (`mark`), a muted hint and a count badge.
 * With `multiple` several nodes can be selected (Ctrl, Shift, Space), `draft` shows a field for a name, `commands` passes
 * on keys such as Ctrl+C and Delete, and `<ng-template fpcTreeActions>` adds buttons to the rows.
 * Row height follows `FpcDensityService` (28 / 34 px). Filtering stays in the consumer
 * (`fpcFilterTree` keeps ancestors, `fpcTreeBranchIds` expands the result).
 */
@Component({
  selector: 'fpc-tree',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcLongPressDirective, FpcSpinnerComponent, NgTemplateOutlet],
  host: { class: 'fpc-tree' },
  templateUrl: './tree.component.html',
  styleUrl: './tree.component.scss',
})
export class FpcTreeComponent<T = unknown> {
  private readonly density = inject(FpcDensityService);
  private readonly viewport = viewChild<ElementRef<HTMLElement>>('viewport');
  private readonly scrollTop = signal(0);
  private readonly viewportHeight = signal(600);
  private readonly domPrefix = `fpc-tree-${nextTreeId++}`;

  readonly nodes = input<readonly FpcTreeNode<T>[]>([]);
  readonly expanded = model<readonly string[]>([]);
  readonly selectedId = model<string | null>(null);
  readonly ariaLabel = input<string | null>(null);
  readonly emptyText = input('Nothing to show');
  /** Indentation per level in rem. */
  readonly indent = input(1);
  /** Arrow keys also select (navigation trees like a resource tree). */
  readonly selectOnFocus = input(false);
  /** Several nodes can be selected: use `selectedIds` in place of `selectedId`. */
  readonly multiple = input(false, { transform: booleanAttribute });
  readonly selectedIds = model<readonly string[]>([]);
  /** A click on a node with children also opens or closes it. */
  readonly toggleOnActivate = input(false, { transform: booleanAttribute });
  /** Keys the page handles itself (output `commandRequest`). */
  readonly commands = input<readonly FpcTreeCommand[]>([]);
  /** A name that is being typed. */
  readonly draft = input<FpcTreeDraft | null>(null);
  readonly draftAriaLabel = input('Name');
  readonly saveLabel = input('Save');
  readonly cancelLabel = input('Cancel');

  /** Click / Enter on a node (after `selectedId` is updated). */
  readonly nodeActivate = output<FpcTreeNode<T>>();
  /** A lazy node (`hasChildren`, no `children`) was expanded. */
  readonly expandRequest = output<FpcTreeNode<T>>();
  readonly nodeContextMenu = output<FpcTreeContextMenuEvent<T>>();

  readonly commandRequest = output<FpcTreeCommand>();
  /** The typed name, never empty. */
  readonly draftSave = output<string>();
  readonly draftCancel = output<void>();

  protected readonly actions = contentChild(FpcTreeActionsDirective, { read: TemplateRef });
  private readonly draftInput = viewChild<ElementRef<HTMLInputElement>>('draftInput');
  private anchorId: string | null = null;
  protected readonly activeId = signal<string | null>(null);

  protected readonly expandedSet = computed(() => new Set(this.expanded()));
  readonly rows = computed(() => fpcFlattenTree(this.nodes(), this.expandedSet()));
  protected readonly lines = computed<readonly TreeLine<T>[]>(() => this.withDraft(this.rows(), this.draft()));
  private readonly selectedSet = computed(
    () => new Set(this.multiple() ? this.selectedIds() : [this.selectedId()].filter((id) => id !== null)),
  );
  protected readonly rowHeight = computed(() => ROW_HEIGHT[this.density.density()]);
  private readonly window = computed(() =>
    fpcVirtualWindow(this.scrollTop(), this.viewportHeight(), this.rowHeight(), this.lines().length),
  );
  private readonly indexById = computed(() => new Map(this.lines().map((row, index) => [row.node.id, index])));
  protected readonly visibleRows = computed(() => {
    const { start, end } = this.window();

    return this.lines().slice(start, end);
  });
  protected readonly activeRowId = computed(() => {
    const id = this.activeId();

    return id !== null && this.indexById().has(id) ? this.rowDomId(id) : null;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);

    effect(() => {
      const field = this.draftInput()?.nativeElement;

      field?.focus();
      field?.select();
    });

    afterNextRender(() => {
      const element = this.viewport()?.nativeElement;

      if (!element) return;

      this.viewportHeight.set(element.clientHeight || 600);

      if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(() => this.viewportHeight.set(element.clientHeight || 600));

        observer.observe(element);
        destroyRef.onDestroy(() => observer.disconnect());
      }
    });
  }

  /** Expands the ancestors of `id`, selects it and scrolls it into view. Returns `false` when it is not in the tree. */
  reveal(id: string): boolean {
    const path = fpcTreePath(this.nodes(), id);

    if (path.length === 0) return false;

    const ancestors = path.slice(0, -1).map((node) => node.id);
    const missing = ancestors.filter((ancestor) => !this.expandedSet().has(ancestor));

    if (missing.length > 0) this.expanded.set([...this.expanded(), ...missing]);

    this.selectOnly(id);
    this.activeId.set(id);
    this.scrollToId(id);

    return true;
  }

  focus(): void {
    this.viewport()?.nativeElement.focus();
  }

  protected isSelected(id: string): boolean {
    return this.selectedSet().has(id);
  }

  protected rowDomId(id: string): string {
    return `${this.domPrefix}-${id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  }

  protected rowTop(row: FpcTreeRow<T>): number {
    return (this.indexById().get(row.node.id) ?? 0) * this.rowHeight();
  }

  protected onScroll(): void {
    this.scrollTop.set(this.viewport()?.nativeElement.scrollTop ?? 0);
  }

  protected onFocus(): void {
    if (this.activeId() === null) {
      this.activeId.set([...this.selectedSet()][0] ?? this.rows()[0]?.node.id ?? null);
    }
  }

  protected onRowClick(row: FpcTreeRow<T>, event: MouseEvent): void {
    event.stopPropagation();
    this.activeId.set(row.node.id);

    if (this.multiple() && (event.shiftKey || event.ctrlKey || event.metaKey)) {
      this.select(row.node.id, event.shiftKey ? 'range' : 'toggle');

      return;
    }

    this.activate(row);
  }

  protected onRowDoubleClick(row: FpcTreeRow<T>): void {
    // With `toggleOnActivate` both clicks have already done it.
    if (!this.toggleOnActivate()) this.toggle(row);
  }

  protected onBackgroundClick(): void {
    if (!this.multiple()) return;

    this.selectedIds.set([]);
    this.anchorId = null;
  }

  protected onDraftKeydown(event: KeyboardEvent): void {
    // The keys belong to the field, not to the tree.
    event.stopPropagation();

    if (event.key === 'Enter') this.saveDraft();
    else if (event.key === 'Escape') this.draftCancel.emit();
  }

  protected saveDraft(): void {
    const name = this.draftInput()?.nativeElement.value.trim();

    if (name) this.draftSave.emit(name);
  }

  protected onTwistyClick(row: FpcTreeRow<T>, event: MouseEvent): void {
    event.stopPropagation();
    this.activeId.set(row.node.id);
    this.toggle(row);
  }

  protected onContextMenu(row: FpcTreeRow<T>, event: MouseEvent): void {
    event.preventDefault();
    this.activeId.set(row.node.id);
    this.emitMenu(row.node, event.clientX, event.clientY);
  }

  protected emitMenu(node: FpcTreeNode<T>, x: number, y: number): void {
    if (this.multiple() && !this.isSelected(node.id)) this.select(node.id, 'only');

    this.nodeContextMenu.emit({ node, x, y });
  }

  protected toggle(row: FpcTreeRow<T>): void {
    if (!row.expandable) return;

    if (row.expanded) {
      const hidden = fpcTreeDescendantIds(
        this.rows(),
        this.rows().findIndex((other) => other.node.id === row.node.id),
      );

      if (this.multiple() && this.selectedIds().some((id) => hidden.includes(id))) {
        this.selectedIds.set(this.selectedIds().filter((id) => !hidden.includes(id)));
      }

      this.expanded.set(this.expanded().filter((id) => id !== row.node.id));
    } else {
      this.expanded.set([...this.expanded(), row.node.id]);

      if (row.node.hasChildren && row.node.children === undefined) this.expandRequest.emit(row.node);
    }
  }

  protected onKeydown(event: KeyboardEvent): void {
    const command = this.commandOf(event);

    if (command) {
      event.preventDefault();
      this.commandRequest.emit(command);

      return;
    }

    const rows = this.lines();

    if (rows.length === 0) return;

    const index = this.indexById().get(this.activeId() ?? '') ?? -1;
    const row = index >= 0 ? rows[index] : null;

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.moveTo(Math.min(rows.length - 1, index + 1), 1, event);
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.moveTo(Math.max(0, index - 1), -1, event);
        break;
      case 'Home':
        event.preventDefault();
        this.moveTo(0, 1, event);
        break;
      case 'End':
        event.preventDefault();
        this.moveTo(rows.length - 1, -1, event);
        break;
      case 'ArrowRight':
        event.preventDefault();

        if (row?.expandable && !row.expanded) this.toggle(row);
        else if (row?.expanded && row.node.children?.length) this.moveTo(index + 1);

        break;
      case 'ArrowLeft':
        event.preventDefault();

        if (row?.expanded) this.toggle(row);
        else if (row?.parentId) this.moveTo(this.indexById().get(row.parentId) ?? index);

        break;
      case 'Enter':
      case ' ':
        if (row && event.key === ' ' && this.multiple()) {
          event.preventDefault();
          this.select(row.node.id, 'toggle');
        } else if (row) {
          event.preventDefault();
          this.activate(row);
        }

        break;
      case 'ContextMenu':
      case 'F10':
        if (row && (event.key === 'ContextMenu' || event.shiftKey)) {
          event.preventDefault();
          const rect = this.viewport()?.nativeElement.getBoundingClientRect();

          this.emitMenu(row.node, (rect?.left ?? 0) + 24, (rect?.top ?? 0) + this.rowTop(row) - this.scrollTop() + 24);
        }

        break;
    }
  }

  /** The command of a key, if the page wants it. */
  private commandOf(event: KeyboardEvent): FpcTreeCommand | null {
    const isCopyKey = event.ctrlKey || event.metaKey;
    const byKey: Record<string, FpcTreeCommand> = isCopyKey
      ? { c: 'copy', x: 'cut', v: 'paste' }
      : { delete: 'delete', backspace: 'delete', f2: 'rename' };
    const command = byKey[event.key.toLowerCase()];

    return command && this.commands().includes(command) ? command : null;
  }

  private withDraft(rows: readonly FpcTreeRow<T>[], draft: FpcTreeDraft | null): readonly TreeLine<T>[] {
    if (!draft) return rows;

    const renamed = rows.findIndex((row) => row.node.id === draft.renameId);
    const parent = rows.findIndex((row) => row.node.id === draft.parentId);

    // The place of the node does not exist (any more), such as in a closed branch.
    if (draft.renameId ? renamed < 0 : draft.parentId !== null && parent < 0) return rows;

    const isRename = !!draft.renameId;
    const line: TreeLine<T> = {
      node: { id: DRAFT_ID, label: '', icon: draft.icon ?? rows[renamed]?.node.icon },
      level: isRename ? rows[renamed].level : (rows[parent]?.level ?? 0) + 1,
      expandable: false,
      expanded: false,
      parentId: draft.parentId,
      setSize: 0,
      posInSet: 0,
      isDraft: true,
    };
    const lines: TreeLine<T>[] = [...rows];

    lines.splice(isRename ? renamed : parent + 1, isRename ? 1 : 0, line);

    return lines;
  }

  private select(id: string, gesture: FpcTreeSelectionGesture): void {
    const next = fpcSelectTreeRow(this.rows(), id, gesture, {
      ids: [...this.selectedIds()],
      anchorId: this.anchorId,
    });

    this.anchorId = next.anchorId;
    this.selectedIds.set(next.ids);
  }

  private selectOnly(id: string): void {
    if (this.multiple()) this.select(id, 'only');
    else this.selectedId.set(id);
  }

  private activate(row: FpcTreeRow<T>): void {
    if (row.node.disabled) return;

    this.selectOnly(row.node.id);
    this.nodeActivate.emit(row.node);

    if (this.toggleOnActivate()) this.toggle(row);
  }

  private moveTo(index: number, step = 1, event?: KeyboardEvent): void {
    const lines = this.lines();
    const row = lines[lines[index]?.isDraft ? index + step : index];

    if (!row) return;

    this.activeId.set(row.node.id);
    this.scrollToId(row.node.id);

    if (this.multiple() && event?.shiftKey) {
      this.select(row.node.id, 'range');
    } else if (this.selectOnFocus() && !row.node.disabled) {
      this.selectOnly(row.node.id);
      this.nodeActivate.emit(row.node);
    }
  }

  private scrollToId(id: string): void {
    const index = this.indexById().get(id);
    const element = this.viewport()?.nativeElement;

    if (index === undefined || !element) return;

    const top = fpcScrollIntoView(
      index,
      element.scrollTop,
      element.clientHeight || this.viewportHeight(),
      this.rowHeight(),
    );

    if (top !== element.scrollTop) {
      element.scrollTop = top;
      this.scrollTop.set(top);
    }
  }
}
