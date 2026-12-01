import { CommonModule } from '@angular/common';
import { Component, inject, ElementRef, HostListener, Input, ViewChild, effect, signal, ChangeDetectionStrategy } from '@angular/core';
import { VersionChipComponent } from '../../../../components/version-chip/version-chip.component';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { WorkspacePageComponent } from '../../workspace.page';
import { OptionsService } from '../../../../services/options.service';
import { StorageService } from '../../../../services/storage.service';
import { TranslationPipe } from '../../../../i18n/translation.pipe';
import { LanguageSelectorComponent } from '../../../../components/language-selector/language-selector.component';
import { ToastBellComponent } from '../../../../components/toast-bell/toast-bell.component';
import { MigrationBarComponent } from '../migration/migration-bar.component';
import { ThemeToggleComponent } from '../../../../components/theme-toggle/theme-toggle.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-workspace-header',
  standalone: true,
  templateUrl: './workspace-header.component.html',
  styleUrls: ['./workspace-header.component.scss'],
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    TranslationPipe,
    LanguageSelectorComponent,
    ThemeToggleComponent,
    MigrationBarComponent,
    ToastBellComponent,
    VersionChipComponent,
  ],
})
export class WorkspaceHeaderComponent {
  @Input({ required: true }) vm!: WorkspacePageComponent;

  @ViewChild('coordsFileInput', { static: false })
  coordsFileInputRef?: ElementRef<HTMLInputElement>;

  readonly storage = inject(StorageService);
  readonly options = inject(OptionsService);
  readonly prefsOpen = signal(false);
  readonly clearOpen = signal(false);
  readonly exportOpen = signal(false);
  readonly fileOpen = signal(false);
  readonly helpOpen = signal(false);
  private seenClearRequest = -1;

  constructor() {
    // The command palette asks for «Limpiar»: the same confirmation opens as with the button.
    effect(() => {
      const request = this.vm.clearRequest();
      if (this.seenClearRequest >= 0 && request !== this.seenClearRequest) {
        this.prefsOpen.set(false);
        this.clearOpen.set(true);
      }
      this.seenClearRequest = request;
    });
  }

  togglePrefs(event: Event): void {
    event.stopPropagation();
    this.clearOpen.set(false);
    const open = !this.prefsOpen();
    this.closeMenus();
    this.prefsOpen.set(open);
  }

  toggleExport(event: Event): void {
    event.stopPropagation();
    const open = !this.exportOpen();
    this.closeMenus();
    this.exportOpen.set(open);
  }

  /** «Archivo ▾» and «Ayuda ▾» (P-231): what used to hide in the ⋯ menu, grouped by what it does. */
  toggleMenu(which: 'file' | 'help', event: Event): void {
    event.stopPropagation();
    const target = which === 'file' ? this.fileOpen : this.helpOpen;
    const open = !target();
    this.closeMenus();
    target.set(open);
  }

  closeMenus(): void {
    this.prefsOpen.set(false);
    this.clearOpen.set(false);
    this.exportOpen.set(false);
    this.fileOpen.set(false);
    this.helpOpen.set(false);
  }

  runExport(action: () => unknown): void {
    this.exportOpen.set(false);
    void action();
  }

  toggleClear(event: Event): void {
    event.stopPropagation();
    this.closeMenus();
    this.clearOpen.set(true);
  }

  confirmClear(): void {
    this.clearOpen.set(false);
    this.vm.clearAll();
  }

  /** A click anywhere else, or Esc, closes the open menu. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event): void {
    const target = event.target as HTMLElement | null;
    if (target?.closest('.toolbar__menu, .toolbar__prefs .toolbar__group')) {
      return;
    }
    this.closeMenus();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeMenus();
  }

  get coordsFileInputElement(): HTMLInputElement | null {
    return this.coordsFileInputRef?.nativeElement ?? null;
  }
}
