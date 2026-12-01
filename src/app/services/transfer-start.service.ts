import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { BatchStoreService } from './batch-store.service';
import { AnnotationImportService } from './annotation-import.service';
import { PendingFileService } from './pending-file.service';
import { ToastService } from './toast.service';
import { TranslationService } from '../i18n/translation.service';
import { parseLooseJson } from '../utils/loose-json';
import { BATCH_ITEM_PARAM, BATCH_OPEN_VIEW, batchItemOpening } from '../utils/batch-open.utils';
import type { BatchItem } from '../models/batch.model';
import type { PageAnnotations } from '../models/annotation.model';

const MAX_JSON_BYTES = 5 * 1024 * 1024;

/**
 * Starts the transfer of one PDF to its new version (P-229, P-230): a batch of a single PDF with A, its
 * optional fields and B already assigned, opened straight in the editor. It reuses the batch engine, so
 * «‹ Volver al lote» leads to a panel with that one PDF.
 */
@Injectable({ providedIn: 'root' })
export class TransferStartService {
  private readonly store = inject(BatchStoreService);
  private readonly importer = inject(AnnotationImportService);
  private readonly pending = inject(PendingFileService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslationService);

  /** Returns false (and tells the user) when the optional JSON of the original cannot be read. */
  async start(original: File, newVersion: File, fieldsJson?: File | null): Promise<boolean> {
    let aPages: PageAnnotations[] = [];
    if (fieldsJson) {
      const pages = await this.readFields(fieldsJson);
      if (pages === null) {
        this.toast.error(this.i18n.translate('transfer.jsonInvalid'));
        return false;
      }
      aPages = pages;
    }
    return this.startWithPages(original, newVersion, aPages);
  }

  /** Same, with the fields of the original already in memory (the editor of a single PDF turns into the pair one). */
  async startWithPages(original: File, newVersion: File, aPages: PageAnnotations[]): Promise<boolean> {
    const created = await this.create(original, newVersion, aPages);
    const { file, coords } = batchItemOpening(created);
    this.pending.setPendingFile(file, coords?.length ? { coords, ...BATCH_OPEN_VIEW } : null);
    await this.router.navigate(['/workspace'], { queryParams: { [BATCH_ITEM_PARAM]: created.id } });
    return true;
  }

  /** Creates and activates the one-PDF batch without navigating: the caller loads it (open editor) or navigates. */
  async create(original: File, newVersion: File, aPages: PageAnnotations[]): Promise<BatchItem> {
    // A new transfer starts from zero, like a new batch.
    this.store.draft.set(null);
    await this.store.clear();
    const item = this.store.add({ name: original.name, aPdf: original, aPages });
    this.store.setB(item.id, newVersion);
    const created = this.store.find(item.id) ?? item;
    this.store.activate(created.id);
    return created;
  }

  private async readFields(file: File): Promise<PageAnnotations[] | null> {
    if (file.size > MAX_JSON_BYTES) {
      return null;
    }
    try {
      const data = parseLooseJson(await file.text());
      return this.importer.normalizeImportedCoordinates(data, (field) => field);
    } catch {
      return null;
    }
  }
}
