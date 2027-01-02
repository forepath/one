import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  LOCALE_ID,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcBadgeComponent,
  FpcEmptyStateComponent,
  FpcKeyValueDirective,
  type FpcKeyValueItem,
  FpcKeyValueListComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcSpinnerComponent,
  type FpcTableState,
} from '@forepath/shared/frontend/ui-components';

import { UPDATE_MANAGER_STICK_BOTTOM_PX } from '../../constants/update-manager.constants';
import { runStateLabel, runTitle } from '../../labels/update-manager.labels';
import { UpdateManagerFacade } from '../../state/update-manager/update-manager.facade';
import type { UpdateManagerLogToken } from '../../types/update-manager-log.types';
import { runFacts } from '../../utils/update-manager-facts.utils';
import { highlightLogLines } from '../../utils/update-manager-log.utils';

/** An update task: facts, and its output, which scrolls along while it grows. */
@Component({
  selector: 'decabill-update-manager-run',
  imports: [
    FpcBadgeComponent,
    FpcEmptyStateComponent,
    FpcKeyValueDirective,
    FpcKeyValueListComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcSpinnerComponent,
  ],
  templateUrl: './update-manager-run.component.html',
  styleUrl: './update-manager-run.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdateManagerRunComponent {
  private readonly facade = inject(UpdateManagerFacade);
  private readonly locale = inject(LOCALE_ID);
  private readonly outputViewport = viewChild<ElementRef<HTMLPreElement>>('outputViewport');
  private isAtBottom = true;
  private shownRunId: string | null = null;

  protected readonly selectedRun = toSignal(this.facade.selectedRun$, { initialValue: null });
  protected readonly loading = toSignal(this.facade.loadingRunDetail$, { initialValue: false });
  protected readonly title = computed(() => {
    const run = this.selectedRun();

    return run ? runTitle(run) : '';
  });
  protected readonly state = computed<FpcTableState>(() => runStateLabel(this.selectedRun() ?? { status: 'running' }));
  protected readonly facts = computed<FpcKeyValueItem[]>(() => {
    const run = this.selectedRun();

    return run ? runFacts(run, this.locale) : [];
  });
  protected readonly log = computed(() => {
    const run = this.selectedRun();

    return run && 'logTail' in run ? run.logTail : '';
  });
  protected readonly lines = computed<UpdateManagerLogToken[][]>(() => highlightLogLines(this.log()));

  constructor() {
    afterRenderEffect(() => {
      const runId = this.selectedRun()?.id ?? null;
      const hasOutput = this.log().length > 0;
      const viewport = this.outputViewport()?.nativeElement;

      if (runId !== this.shownRunId) {
        this.shownRunId = runId;
        this.isAtBottom = true;
      }

      if (this.isAtBottom && viewport && hasOutput) viewport.scrollTop = viewport.scrollHeight;
    });
  }

  /** Somebody who scrolls up to read stays there. */
  protected rememberScrollPosition({ target }: Event): void {
    if (!(target instanceof HTMLElement)) return;

    this.isAtBottom = target.scrollHeight - target.scrollTop - target.clientHeight <= UPDATE_MANAGER_STICK_BOTTOM_PX;
  }
}
