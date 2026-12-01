import { CommonModule } from '@angular/common';
import { Component, ViewChild, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { APP_AUTHOR, APP_NAME, APP_VERSION } from '../../app-version';
import { TranslationPipe } from '../../i18n/translation.pipe';
import { VersionChipComponent } from '../../components/version-chip/version-chip.component';
import { Language, TranslationService } from '../../i18n/translation.service';
import { OptionsService } from '../../services/options.service';
import { AppMetadataService } from '../../services/app-metadata.service';
import { SessionStoreService, SavedSessionSummary } from '../../services/session-store.service';
import { ToastService } from '../../services/toast.service';
import { PendingFileService } from '../../services/pending-file.service';
import { BatchStoreService } from '../../services/batch-store.service';
import { ProjectStoreService } from '../../services/project-store.service';
import { TransferStartService } from '../../services/transfer-start.service';
import { isPdfFile } from '../../utils/pdf-file.utils';
import { LandingDropzoneComponent } from './components/dropzone/landing-dropzone.component';
import { LandingFooterComponent } from './components/footer/landing-footer.component';
import { LandingHeroComponent } from './components/hero/landing-hero.component';
import { LandingLanguageBarComponent } from './components/language-bar/landing-language-bar.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-landing-page',
  standalone: true,
  templateUrl: './landing.page.html',
  styleUrls: ['./landing.page.scss'],
  imports: [
    CommonModule,
    LandingLanguageBarComponent,
    LandingHeroComponent,
    LandingDropzoneComponent,
    LandingFooterComponent,
    TranslationPipe,
    VersionChipComponent,
    RouterLink,
  ],
})
export class LandingPageComponent {
  private readonly translationService = inject(TranslationService);
  private readonly pendingFileService = inject(PendingFileService);
  private readonly router = inject(Router);
  private readonly metadataService = inject(AppMetadataService);
  private readonly toast = inject(ToastService);
  private readonly sessionStore = inject(SessionStoreService);
  private readonly batchStore = inject(BatchStoreService);
  private readonly transfer = inject(TransferStartService);
  /** Two PDFs dropped: asks whether they are original + new version or two documents (P-229). */
  readonly pairAsk = signal<File[] | null>(null);
  readonly projectStore = inject(ProjectStoreService);
  readonly options = inject(OptionsService);
  /** Último proyecto abierto (solo escritorio): ofrece «Continuar en…». */
  readonly lastProject = signal<{ ref: string; name: string } | null>(null);
  // With a project open the batch belongs to the project (it has its own «Continuar en…» card).
  readonly batchCount = computed(() => (this.projectStore.active() ? 0 : this.batchStore.items().length));
  readonly savedSession = signal<SavedSessionSummary | null>(null);
  /** «Continuar» (P-229): one card, the most relevant, and «Ver otros» for the rest. */
  readonly showOtherResumes = signal(false);
  readonly resumeKinds = computed<Array<'session' | 'project' | 'batch'>>(() => {
    const timed: Array<{ kind: 'session' | 'batch'; at: number }> = [];
    const session = this.savedSession();
    if (session) {
      timed.push({ kind: 'session', at: session.savedAt });
    }
    if (this.batchCount() > 0) {
      timed.push({ kind: 'batch', at: Math.max(0, ...this.batchStore.items().map((item) => item.updatedAt)) });
    }
    timed.sort((a, b) => b.at - a.at);
    // On the desktop a project is the main way back in; the newest session or batch follows it.
    return [...(this.lastProject() ? (['project'] as const) : []), ...timed.map((entry) => entry.kind)];
  });

  readonly appName = APP_NAME;
  readonly version = APP_VERSION;
  readonly currentYear = new Date().getFullYear();
  readonly appAuthor = APP_AUTHOR;
  readonly languages: readonly Language[] = this.translationService.supportedLanguages;
  readonly languageModel = signal<Language>(this.translationService.getCurrentLanguage());
  readonly fileDropActive = signal(false);

  @ViewChild(LandingDropzoneComponent)
  private landingDropzoneComponent?: LandingDropzoneComponent;

  constructor() {
    this.metadataService.applyDefaultMetadata();
    if (typeof window !== 'undefined') {
      void this.sessionStore.summary().then((summary) => this.savedSession.set(summary));
      void this.batchStore.load();
      if (this.projectStore.available()) {
        this.lastProject.set(this.projectStore.lastProject());
      }
    }
  }

  async continueProject() {
    const last = this.lastProject();
    if (!last) {
      return;
    }
    const result = await this.projectStore.open(last.ref);
    if (result.ok) {
      await this.router.navigate(['/lote']);
    } else {
      await this.router.navigate(['/proyectos']);
    }
  }

  readonly savedSessionDate = computed(() => {
    const saved = this.savedSession();
    return saved
      ? new Date(saved.savedAt).toLocaleString(this.languageModel(), {
          dateStyle: 'medium',
          timeStyle: 'short',
        })
      : '';
  });

  async resumeSession() {
    const session = await this.sessionStore.load();
    if (!session) {
      this.savedSession.set(null);
      this.toast.error(this.translationService.translate('toast.sessionRestoreFailed'));
      return;
    }

    const file = new File([session.pdf], session.name, { type: 'application/pdf' });
    this.pendingFileService.setPendingFile(file, {
      coords: session.coords,
      pageIndex: session.pageIndex,
      scale: session.scale,
    });
    await this.router.navigate(['/workspace']);
  }

  async discardSession() {
    await this.sessionStore.clear();
    this.pendingFileService.forgetLastOpened();
    this.savedSession.set(null);
    this.toast.show(this.translationService.translate('toast.sessionDiscarded'), 'info');
  }

  onLanguageChange(language: Language) {
    this.translationService.setLanguage(language);
    this.languageModel.set(this.translationService.getCurrentLanguage());
  }

  async onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    if (!files.length) {
      return;
    }

    try {
      await this.handleFiles(files);
    } finally {
      input.value = '';
    }
  }

  openPdfFilePicker() {
    this.fileDropActive.set(false);
    this.landingDropzoneComponent?.triggerFilePicker();
  }

  onFileUploadKeydown(event: KeyboardEvent) {
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Space') {
      return;
    }
    event.preventDefault();
    this.openPdfFilePicker();
  }

  onFileDragOver(event: DragEvent) {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
    this.fileDropActive.set(true);
  }

  onFileDragLeave(event: DragEvent) {
    if (event.currentTarget instanceof HTMLElement && event.relatedTarget instanceof Node) {
      if (event.currentTarget.contains(event.relatedTarget)) {
        return;
      }
    }
    this.fileDropActive.set(false);
  }

  async onFileDrop(event: DragEvent) {
    event.preventDefault();
    this.fileDropActive.set(false);

    const files = Array.from(event.dataTransfer?.files ?? []);
    if (!files.length) {
      return;
    }

    await this.handleFiles(files);
  }

  async loadExampleDocument() {
    try {
      const response = await fetch('/examples/factura-ejemplo.pdf');
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const blob = await response.blob();
      await this.handleFileSelection(
        new File([blob], 'factura-ejemplo.pdf', { type: 'application/pdf' })
      );
    } catch (error) {
      console.error('No se pudo cargar el documento de ejemplo.', error);
    }
  }

  async continueBatch() {
    await this.router.navigate(['/lote']);
  }

  async discardBatch() {
    this.batchStore.clear();
    this.toast.show(this.translationService.translate('batch.resume.discarded'), 'info');
  }

  /** One PDF opens the editor; two or more start the batch flow. */
  private async handleFiles(files: File[]) {
    const pdfs = files.filter(isPdfFile);
    if (pdfs.length < files.length) {
      this.toast.error(this.translationService.translate('app.upload.invalidFormat'));
    }
    if (pdfs.length === 0) {
      return;
    }
    if (pdfs.length === 1) {
      await this.handleFileSelection(pdfs[0]);
      return;
    }
    if (pdfs.length === 2) {
      this.pairAsk.set(pdfs);
      return;
    }
    await this.startBatch(pdfs);
  }

  private async startBatch(pdfs: File[]) {
    this.batchStore.startDraft(pdfs);
    await this.router.navigate(['/lote']);
  }

  swapPair() {
    const pair = this.pairAsk();
    if (pair) {
      this.pairAsk.set([pair[1], pair[0]]);
    }
  }

  async answerPair(kind: 'version' | 'batch' | 'cancel') {
    const pair = this.pairAsk();
    this.pairAsk.set(null);
    if (!pair || kind === 'cancel') {
      return;
    }
    if (kind === 'version') {
      await this.transfer.start(pair[0], pair[1]);
    } else {
      await this.startBatch(pair);
    }
  }

  private async handleFileSelection(file: File) {
    if (!isPdfFile(file)) {
      this.toast.error(this.translationService.translate('app.upload.invalidFormat'));
      return;
    }

    this.pendingFileService.setPendingFile(file);
    await this.router.navigate(['/workspace']);
  }
}
