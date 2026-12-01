import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslationPipe } from '../../i18n/translation.pipe';
import { TransferStartService } from '../../services/transfer-start.service';
import { isPdfFile } from '../../utils/pdf-file.utils';

type Slot = 'original' | 'next' | 'json';

/** «Trasladar a una versión nueva» (P-230): two slots, an optional JSON of fields and one button. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-transfer-page',
  standalone: true,
  imports: [RouterLink, TranslationPipe],
  templateUrl: './transfer.page.html',
  styleUrls: ['./transfer.page.scss'],
})
export class TransferPageComponent {
  private readonly starter = inject(TransferStartService);

  readonly original = signal<File | null>(null);
  readonly next = signal<File | null>(null);
  readonly json = signal<File | null>(null);
  readonly invalid = signal<Slot | null>(null);
  readonly drag = signal<Slot | null>(null);
  readonly busy = signal(false);
  readonly canStart = computed(() => !!this.original() && !!this.next() && !this.busy());

  pick(slot: Slot, event: Event): void {
    const input = event.target as HTMLInputElement;
    this.take(slot, input.files?.[0] ?? null);
    input.value = '';
  }

  onDragOver(slot: Slot, event: DragEvent): void {
    event.preventDefault();
    this.drag.set(slot);
  }

  onDrop(slot: Slot, event: DragEvent): void {
    event.preventDefault();
    this.drag.set(null);
    this.take(slot, event.dataTransfer?.files?.[0] ?? null);
  }

  clear(slot: Slot): void {
    this.set(slot, null);
  }

  async start(): Promise<void> {
    const original = this.original();
    const next = this.next();
    if (!original || !next || this.busy()) {
      return;
    }
    this.busy.set(true);
    try {
      await this.starter.start(original, next, this.json());
    } finally {
      this.busy.set(false);
    }
  }

  private take(slot: Slot, file: File | null): void {
    if (!file) {
      return;
    }
    const ok = slot === 'json' ? /\.json$/i.test(file.name) || file.type === 'application/json' : isPdfFile(file);
    this.invalid.set(ok ? null : slot);
    if (ok) {
      this.set(slot, file);
    }
  }

  private set(slot: Slot, file: File | null): void {
    (slot === 'original' ? this.original : slot === 'next' ? this.next : this.json).set(file);
  }
}
