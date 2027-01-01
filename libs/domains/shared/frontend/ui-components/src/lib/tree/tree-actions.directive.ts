import { Directive } from '@angular/core';

import type { FpcTreeNode } from './tree.model';

/** Buttons of a tree row: `<ng-template fpcTreeActions let-node>`. They show while the row is pointed at or focused. */
@Directive({ selector: 'ng-template[fpcTreeActions]', standalone: true })
export class FpcTreeActionsDirective {
  static ngTemplateContextGuard(
    _directive: FpcTreeActionsDirective,
    _context: unknown,
  ): _context is { $implicit: FpcTreeNode } {
    return true;
  }
}
