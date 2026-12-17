import { Injectable, computed, effect, inject, signal } from '@angular/core';
import type { BatchItem } from '../models/batch.model';
import {
  buildFamilies,
  countFields,
  equalKey,
  workPages,
  workSide,
} from '../utils/equal-pdf.utils';
import { sha256Hex } from '../utils/pdf-hash.utils';
import { BatchStoreService } from './batch-store.service';

/**
 * Reconoce los PDFs idénticos del lote (P-244). Calcula la huella SHA-256 del PDF con el que se trabaja
 * (B si existe, A si no), en el navegador y sin subir nada. Una huella se calcula una vez por fichero.
 */
@Injectable({ providedIn: 'root' })
export class EqualPdfService {
  private readonly store = inject(BatchStoreService);
  private readonly hashes = new WeakMap<Blob, Promise<string | null>>();
  private readonly keys = signal<ReadonlyMap<string, string>>(new Map());
  private run = 0;

  /** Familias de PDFs idénticos (dos o más), con su donante y los que les falta copiar. */
  readonly families = computed(() =>
    buildFamilies(
      this.store.items().map((item) => ({
        id: item.id,
        key: this.keys().get(item.id) ?? null,
        fields: countFields(workPages(item)),
      })),
    ),
  );
  /** Familia de cada PDF que tiene igual. */
  readonly familyById = computed(() => {
    const map = new Map<string, ReturnType<typeof buildFamilies>[number]>();
    for (const family of this.families()) {
      for (const id of family.ids) {
        map.set(id, family);
      }
    }
    return map;
  });

  constructor() {
    if (typeof window === 'undefined') {
      return;
    }
    effect(() => {
      const items = this.store.items();
      void this.refresh(items);
    });
  }

  private hashOf(blob: Blob): Promise<string | null> {
    let hash = this.hashes.get(blob);
    if (!hash) {
      hash = sha256Hex(blob);
      this.hashes.set(blob, hash);
    }
    return hash;
  }

  private async refresh(items: readonly BatchItem[]): Promise<void> {
    const run = ++this.run;
    const next = new Map<string, string>();
    for (const item of items) {
      const key = equalKey(workSide(item), await this.hashOf(item.bPdf ?? item.aPdf));
      if (run !== this.run) {
        return;
      }
      if (key) {
        next.set(item.id, key);
      }
    }
    const current = this.keys();
    const same =
      current.size === next.size && [...next].every(([id, key]) => current.get(id) === key);
    if (!same) {
      this.keys.set(next);
    }
  }
}
