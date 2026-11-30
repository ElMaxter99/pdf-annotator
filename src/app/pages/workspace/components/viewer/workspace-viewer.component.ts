import { CommonModule } from '@angular/common';
import { Component, ElementRef, Input, ViewChild, ChangeDetectionStrategy } from '@angular/core';
import { MAP_LABEL_WHERE } from '../../../../utils/map-label.utils';
import type { WorkspacePageComponent } from '../../workspace.page';
import { TranslationPipe } from '../../../../i18n/translation.pipe';
import type { AlignMode, DistributeAxis } from '../../../../utils/alignment.utils';
import { FirstStepsComponent } from '../first-steps/first-steps.component';
import { AnnotationEditorComponent } from '../annotation-editor/annotation-editor.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-workspace-viewer',
  standalone: true,
  templateUrl: './workspace-viewer.component.html',
  styleUrls: ['./workspace-viewer.component.scss'],
  imports: [CommonModule, AnnotationEditorComponent, FirstStepsComponent, TranslationPipe],
})
export class WorkspaceViewerComponent {
  /** «Dividida»: the zoom indicator sits over the pane it refers to, above the link chip (P-61). */
  splitHudLeft(side?: 'A' | 'B'): number | null {
    const box = this.vm.splitActive() ? this.vm.splitBox() : null;
    if (!box) return null;
    const x = side === 'A' ? 0.25 : side === 'B' ? 0.75 : 0.5;
    return box.left + box.width * x;
  }

  splitHudTop(): number | null {
    const box = this.vm.splitActive() ? this.vm.splitBox() : null;
    return box ? box.top + box.height - 104 : null;
  }

  @Input({ required: true }) vm!: WorkspacePageComponent;

  readonly originKinds = ['value', 'data', 'sample', 'missing'] as const;
  readonly mapLabelWhere = MAP_LABEL_WHERE;

  readonly alignModes: readonly { id: AlignMode; icon: string }[] = [
    { id: 'left', icon: '⇤' },
    { id: 'center', icon: '↔' },
    { id: 'right', icon: '⇥' },
    { id: 'top', icon: '⤒' },
    { id: 'middle', icon: '↕' },
    { id: 'bottom', icon: '⤓' },
  ];

  readonly distributeModes: readonly { id: DistributeAxis; icon: string }[] = [
    { id: 'horizontal', icon: '⇹' },
    { id: 'vertical', icon: '⇳' },
  ];

  @ViewChild('pdfCanvas', { static: false }) pdfCanvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('overlayCanvas', { static: false }) overlayCanvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('annotationsLayer', { static: false })
  annotationsLayerRef?: ElementRef<HTMLDivElement>;
  @ViewChild('referenceLayer', { static: false }) referenceLayerRef?: ElementRef<HTMLDivElement>;
  @ViewChild('splitCanvas', { static: false }) splitCanvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('splitLayer', { static: false }) splitLayerRef?: ElementRef<HTMLDivElement>;
  @ViewChild('pdfViewer', { static: false }) pdfViewerRef?: ElementRef<HTMLDivElement>;
  @ViewChild('previewEditor', { static: false }) private previewEditor?: AnnotationEditorComponent;
  @ViewChild('editEditor', { static: false }) private editEditor?: AnnotationEditorComponent;

  get previewEditorRef(): ElementRef<HTMLDivElement> | undefined {
    return this.previewEditor?.editorRef;
  }

  get editEditorRef(): ElementRef<HTMLDivElement> | undefined {
    return this.editEditor?.editorRef;
  }

  get previewFontDropdownRef(): ElementRef<HTMLDivElement> | undefined {
    return this.previewEditor?.fontDropdownRef;
  }

  get editFontDropdownRef(): ElementRef<HTMLDivElement> | undefined {
    return this.editEditor?.fontDropdownRef;
  }

  get previewFontSearchRef(): ElementRef<HTMLInputElement> | undefined {
    return this.previewEditor?.fontSearchRef;
  }

  get editFontSearchRef(): ElementRef<HTMLInputElement> | undefined {
    return this.editEditor?.fontSearchRef;
  }
}
