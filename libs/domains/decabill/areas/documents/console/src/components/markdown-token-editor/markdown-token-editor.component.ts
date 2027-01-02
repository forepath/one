import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { Crepe, CrepeFeature } from '@milkdown/crepe';
import { editorViewCtx } from '@milkdown/kit/core';
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { $prose } from '@milkdown/kit/utils';
import { listener, listenerCtx } from '@milkdown/plugin-listener';

import { documentRoleColor } from '../../utils/document-editor.utils';
import { findTokenRanges, normalizeEditorMarkdown } from '../../utils/document-tokens.utils';

const TOKEN_CHIPS_KEY = new PluginKey('documentTokenChips');

/** Decorates field and variable tokens in text nodes as chips (role colour for fields). */
function tokenChipsPlugin(roles: readonly { key: string }[]): ReturnType<typeof $prose> {
  const decorate = (doc: Parameters<typeof DecorationSet.create>[0]): DecorationSet => {
    const decorations: Decoration[] = [];

    doc.descendants((node, position) => {
      if (!node.isText || !node.text) return;

      for (const range of findTokenRanges(node.text)) {
        const color = range.kind === 'field' ? documentRoleColor(range.role ?? '', roles) : null;

        decorations.push(
          Decoration.inline(position + range.from, position + range.to, {
            class: `doc-token-chip doc-token-chip--${range.kind}${range.required === false ? ' doc-token-chip--optional' : ''}`,
            style: color ? `--doc-token-color: ${color}` : '',
          }),
        );
      }
    });

    return DecorationSet.create(doc, decorations);
  };

  return $prose(
    () =>
      new Plugin({
        key: TOKEN_CHIPS_KEY,
        state: {
          init: (_, state) => decorate(state.doc),
          apply: (tr, previous) => (tr.docChanged ? decorate(tr.doc) : previous),
        },
        props: {
          decorations(state) {
            return TOKEN_CHIPS_KEY.getState(state);
          },
        },
      }),
  );
}

/**
 * Markdown editor (Milkdown Crepe) of document text blocks: field tokens (`[[type:role:id]]`) and variables
 * (`{{customer.company}}`) are plain text in the markdown and shown as coloured chips (decorations); {@link insert}
 * puts a token at the cursor. Emits the markdown with tokens kept verbatim (serializer escapes undone).
 */
@Component({
  selector: 'framework-document-markdown-editor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './markdown-token-editor.component.html',
  styleUrl: './markdown-token-editor.component.scss',
})
export class MarkdownTokenEditorComponent implements AfterViewInit, OnChanges, OnDestroy {
  private readonly editorHost = viewChild.required<ElementRef<HTMLDivElement>>('editorHost');

  readonly markdown = input('');
  readonly disabled = input(false);
  /** Roles of the fields (chip colours). */
  readonly roles = input<readonly { key: string }[]>([]);
  readonly ariaLabel = input<string | null>(null);
  readonly markdownChange = output<string>();

  private readonly destroyRef = inject(DestroyRef);
  private crepe: Crepe | null = null;
  private viewReady = false;
  private lastEmitted = '';
  /** Role keys the chips were coloured with (a new array with the same keys does not recreate the editor). */
  private rolesKey = '';

  async ngAfterViewInit(): Promise<void> {
    this.viewReady = true;
    await this.create(this.markdown());
  }

  async ngOnChanges(changes: SimpleChanges): Promise<void> {
    if (!this.viewReady) return;

    const markdownChange = changes['markdown'];
    const rolesChanged = !!changes['roles'] && this.roleKeys() !== this.rolesKey;

    if (changes['disabled'] || rolesChanged || (markdownChange && markdownChange.currentValue !== this.lastEmitted)) {
      await this.destroy();
      await this.create(this.markdown());
    }
  }

  async ngOnDestroy(): Promise<void> {
    await this.destroy();
  }

  /** Inserts text (a token) at the cursor (replacing the selection). */
  insert(text: string): void {
    this.crepe?.editor.action((ctx) => {
      const view = ctx.get(editorViewCtx);

      view.dispatch(view.state.tr.insertText(text));
      view.focus();
    });
  }

  private async create(value: string): Promise<void> {
    if (this.destroyRef.destroyed) return;

    const readonly = this.disabled();
    const crepe = new Crepe({
      root: this.editorHost().nativeElement,
      defaultValue: value,
      features: {
        [CrepeFeature.ImageBlock]: false,
        [CrepeFeature.Latex]: false,
        [CrepeFeature.CodeMirror]: false,
        ...(readonly
          ? { [CrepeFeature.Toolbar]: false, [CrepeFeature.BlockEdit]: false, [CrepeFeature.Placeholder]: false }
          : {}),
      },
    });
    const roles = this.roles();

    this.rolesKey = this.roleKeys();
    crepe.editor.use(tokenChipsPlugin(roles));

    if (!readonly) {
      crepe.editor.use(listener);
      crepe.editor.config((ctx) => {
        ctx.get(listenerCtx).markdownUpdated((_, markdown, previous) => {
          if (markdown === previous) return;

          const normalized = normalizeEditorMarkdown(markdown);

          if (normalized !== this.lastEmitted) {
            this.lastEmitted = normalized;
            this.markdownChange.emit(normalized);
          }
        });
      });
    }

    await crepe.create();

    if (readonly) crepe.setReadonly(true);

    if (this.destroyRef.destroyed) {
      await crepe.destroy();

      return;
    }

    this.crepe = crepe;
    this.lastEmitted = value;
  }

  private roleKeys(): string {
    return this.roles()
      .map((role) => role.key)
      .join('|');
  }

  private async destroy(): Promise<void> {
    const crepe = this.crepe;

    this.crepe = null;
    await crepe?.destroy();
  }
}
