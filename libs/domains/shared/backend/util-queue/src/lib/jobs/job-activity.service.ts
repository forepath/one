import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { type Observable, Subject } from 'rxjs';

/** Tells other parts of this process which queue has just changed, for example to keep the Queues page up to date. */
@Injectable()
export class JobActivity implements OnModuleDestroy {
  private readonly changes = new Subject<string>();

  /** Names of queues in which a job was added, started or finished. */
  readonly changed$: Observable<string> = this.changes.asObservable();

  changed(queueName: string): void {
    this.changes.next(queueName);
  }

  onModuleDestroy(): void {
    this.changes.complete();
  }
}
