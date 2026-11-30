import { normalizeFieldType } from '../../utils/annotation-fields.utils';
import {
  mapSideOn,
  markColor,
  placeLabels,
  shortenMapField,
  splitMapField,
  wantsMapLabel,
  type Rect,
} from '../../utils/map-label.utils';
import type { WorkspacePageComponent } from './workspace.page';

/** Annotations of B and the boxes of A (read only) that carry a field to identify. */
const LABELLED = '.annotation, .reference-field[data-field-type]';

interface MapInfo {
  readonly type: string;
  readonly mapField: string;
  readonly hasValue: boolean;
  readonly x: number;
  readonly y: number;
  readonly page: number | null;
  readonly fromA: boolean;
}

const HOVER_DELAY_MS = 250;
const LEAVE_DELAY_MS = 120;
const TIP_MAX_HEIGHT = 130;

/**
 * Rótulo mini y cuadro con el mapField de cada anotación (mesas P-184 a P-186). Métodos de `WorkspacePageComponent`
 * (se copian a su prototipo con `WORKSPACE_PARTS`; `this` es la página). Solo es ayuda de pantalla: nada de esto llega
 * al JSON ni al PDF.
 */
export class WorkspaceMapLabel {
  /** Draws the labels of the current page and wires the tooltip. Called after the annotations are drawn. */
  drawMapLabels(this: WorkspacePageComponent, layer: HTMLElement): void {
    for (const old of Array.from(
      layer.querySelectorAll('.map-label, .map-label-tick, .coord-mark'),
    )) {
      old.remove();
    }
    const cfg = this.previewSettings.mapLabel();
    const aidsOn = cfg.show || cfg.marks;
    const sideOn = (el: HTMLElement) =>
      aidsOn && mapSideOn(cfg.where, el.classList.contains('reference-field'));
    const annotations = Array.from(layer.querySelectorAll<HTMLElement>(LABELLED));
    for (const el of annotations) {
      if (sideOn(el)) {
        const info = this.mapInfoOf(el);
        el.tabIndex = 0;
        el.setAttribute('aria-label', this.mapFieldAria(el, info?.mapField));
      } else {
        el.removeAttribute('tabindex');
        el.removeAttribute('aria-label');
        delete el.dataset['markNum'];
      }
    }
    layer.dataset['mapLabelsHidden'] = '0';
    this.updateMapLabelsHidden();
    if (!aidsOn) {
      this.hideMapTip();
      return;
    }
    this.wireMapTip(layer);
    if (cfg.marks) this.drawCoordMarks(layer, annotations.filter(sideOn));
    if (!cfg.show) return;

    const origin = layer.getBoundingClientRect();
    const rectOf = (el: HTMLElement): Rect => {
      const r = el.getBoundingClientRect();
      return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
    };
    const ctx = this.previewSettings.context();
    const wanted: { el: HTMLElement; text: string; box: Rect; missing: boolean; fromA: boolean }[] =
      [];
    for (const el of annotations) {
      if (el.dataset['hidden'] === 'true' || !sideOn(el)) continue;
      const info = this.mapInfoOf(el);
      if (!info) continue;
      if (!wantsMapLabel(normalizeFieldType(info.type), cfg.scope, ctx.mode, info.hasValue)) {
        continue;
      }
      const name = info.mapField;
      wanted.push({
        el,
        text: name
          ? shortenMapField(name, cfg.max)
          : this.translationService.translate('mapLabel.none'),
        box: rectOf(el),
        missing: !name,
        fromA: info.fromA,
      });
    }
    if (!wanted.length) return;

    const labels = wanted.map((w) => {
      const label = document.createElement('div');
      label.className = 'map-label';
      label.classList.toggle('map-label--none', w.missing);
      label.classList.toggle('map-label--ref', w.fromA);
      label.textContent = w.text;
      label.setAttribute('aria-hidden', 'true');
      label.style.visibility = 'hidden';
      layer.appendChild(label);
      return label;
    });
    const sizes = labels.map((l) => ({ w: l.offsetWidth, h: l.offsetHeight }));
    const obstacles = annotations.filter((el) => el.dataset['hidden'] !== 'true').map(rectOf);
    const placements = placeLabels(
      wanted.map((w, i) => ({ box: w.box, label: sizes[i] })),
      obstacles,
      cfg.position,
    );
    let hidden = 0;
    placements.forEach((p, i) => {
      const label = labels[i];
      if (p.slot === 'hidden') {
        label.remove();
        hidden += 1;
        return;
      }
      label.style.left = `${p.x}px`;
      label.style.top = `${p.y}px`;
      label.style.visibility = '';
      if (p.slot === 'lane2' || p.slot === 'above2') {
        label.classList.add('map-label--lane2');
        const box = wanted[i].box;
        const tick = document.createElement('i');
        tick.className = 'map-label-tick';
        tick.setAttribute('aria-hidden', 'true');
        const top = p.slot === 'lane2' ? box.y + box.h : p.y + sizes[i].h;
        const height = p.slot === 'lane2' ? p.y - top : box.y - top;
        tick.style.left = `${box.x + box.w / 2}px`;
        tick.style.top = `${top}px`;
        tick.style.height = `${Math.max(0, height)}px`;
        layer.appendChild(tick);
      }
    });
    layer.dataset['mapLabelsHidden'] = `${hidden}`;
    this.updateMapLabelsHidden();
  }

  /**
   * X, vertical rule and number on the exact x, y of each annotation (P-215). Those of B are children of the
   * annotation, so they follow it while it is dragged; A is read only and gets them in the layer.
   */
  drawCoordMarks(this: WorkspacePageComponent, layer: HTMLElement, items: HTMLElement[]): void {
    const origin = layer.getBoundingClientRect();
    let n = 0;
    for (const el of items) {
      if (el.dataset['hidden'] === 'true') {
        delete el.dataset['markNum'];
        continue;
      }
      n += 1;
      el.dataset['markNum'] = `${n}`;
      const fromA = el.classList.contains('reference-field');
      const mark = document.createElement('span');
      mark.className = `coord-mark${fromA ? ' coord-mark--ref' : ''}`;
      mark.setAttribute('aria-hidden', 'true');
      mark.style.setProperty('--mark', fromA ? '#64748b' : markColor(n - 1));
      for (const part of ['rule', 'x', 'num']) {
        const child = document.createElement('i');
        child.className = `coord-mark__${part}`;
        if (part === 'num') child.textContent = `${n}`;
        mark.appendChild(child);
      }
      if (fromA) {
        const r = el.getBoundingClientRect();
        mark.style.left = `${r.left - origin.left}px`;
        // La caja de A mide 1,2 × el cuerpo y empieza una línea sobre y: el ancla (y) está a 1/1,2 de su alto.
        mark.style.top = `${r.top - origin.top + r.height / 1.2}px`;
        layer.appendChild(mark);
      } else {
        el.appendChild(mark);
      }
    }
  }

  /** The legend counts the labels hidden in every layer (B, A on top, A in «Dividida»). */
  updateMapLabelsHidden(this: WorkspacePageComponent): void {
    const layers = [
      this.annotationsLayerRef?.nativeElement,
      this.referenceLayerRef?.nativeElement,
      this.splitLayerRef?.nativeElement,
    ];
    this.mapLabelsHidden.set(
      layers.reduce(
        (sum, layer) =>
          sum + (layer?.isConnected ? Number(layer.dataset['mapLabelsHidden'] ?? 0) : 0),
        0,
      ),
    );
  }

  onMapLabelMax(this: WorkspacePageComponent, value: unknown): void {
    this.mapLabelMaxError.set(!this.previewSettings.setMapLabelMax(value));
  }

  resetMapLabel(this: WorkspacePageComponent): void {
    this.mapLabelMaxError.set(false);
    this.previewSettings.resetMapLabel();
  }

  /** What the label and the box need to know about an annotation of B or a box of A. */
  mapInfoOf(this: WorkspacePageComponent, el: HTMLElement): MapInfo | null {
    if (el.classList.contains('reference-field')) {
      return {
        type: el.dataset['fieldType'] ?? 'text',
        mapField: el.dataset['mapField'] ?? '',
        hasValue: el.dataset['hasValue'] === '1',
        x: Number(el.dataset['fieldX']),
        y: Number(el.dataset['fieldY']),
        page: Number(el.dataset['fieldPage']) || null,
        fromA: true,
      };
    }
    const pageIndex = Number(el.dataset['pageIndex']);
    const field = this.coords()[pageIndex]?.fields[Number(el.dataset['fieldIndex'])];
    if (!field) return null;
    return {
      type: field.type ?? 'text',
      mapField: (field.mapField ?? '').trim(),
      hasValue: typeof field.value === 'string' && field.value.trim() !== '',
      x: field.x,
      y: field.y,
      page: this.coords()[pageIndex]?.num ?? null,
      fromA: false,
    };
  }

  mapFieldAria(
    this: WorkspacePageComponent,
    el: HTMLElement,
    mapField: string | undefined,
  ): string {
    const info = this.mapInfoOf(el);
    const type = this.translationService.translate(
      `annotation.fields.type.options.${normalizeFieldType(info?.type)}`,
    );
    const label = `${type}, ${mapField?.trim() || this.translationService.translate('mapLabel.none')}`;
    return info?.fromA ? `${this.translationService.translate('mapLabel.fromA')}, ${label}` : label;
  }

  /** Hover (after 250 ms) and focus (at once) open the tooltip; Esc, leaving and any press close it. */
  wireMapTip(this: WorkspacePageComponent, layer: HTMLElement): void {
    if (layer.dataset['mapTip'] === '1') return;
    layer.dataset['mapTip'] = '1';
    const annotationOf = (target: EventTarget | null) =>
      target instanceof Element ? (target.closest(LABELLED) as HTMLElement | null) : null;
    layer.addEventListener('pointerover', (evt) => {
      const el = annotationOf(evt.target);
      if (!el) return;
      this.markHot(layer, el);
      if ((evt.buttons ?? 0) !== 0) return;
      this.scheduleMapTip(el, HOVER_DELAY_MS);
    });
    layer.addEventListener('pointerout', (evt) => {
      const el = annotationOf(evt.target);
      if (!el || el.contains(evt.relatedTarget as Node | null)) return;
      this.markHot(layer, null);
      this.scheduleMapTipHide(LEAVE_DELAY_MS);
    });
    // En captura: las anotaciones paran la propagación al empezar un arrastre.
    layer.addEventListener('pointerdown', () => this.hideMapTip(), true);
    layer.addEventListener('focusin', (evt) => {
      const el = annotationOf(evt.target);
      if (el) {
        this.markHot(layer, el);
        this.scheduleMapTip(el, 0);
      }
    });
    layer.addEventListener('focusout', () => {
      this.markHot(layer, null);
      this.hideMapTip();
    });
    // Teclado: Enter selecciona la anotación enfocada; Mayús+Enter la suma o la quita de la selección.
    layer.addEventListener('keydown', (evt) => {
      const el = annotationOf(evt.target);
      if (
        !el ||
        evt.key !== 'Enter' ||
        evt.target !== el ||
        el.classList.contains('reference-field')
      ) {
        return;
      }
      evt.preventDefault();
      this.selectFocusedAnnotation(el, evt.shiftKey);
    });
    // Esc cierra el cuadro aunque solo se haya abierto con el cursor (el foco no está en la capa).
    this.mapTipAbort?.abort();
    this.mapTipAbort = new AbortController();
    document.addEventListener(
      'keydown',
      (evt) => {
        if (evt.key === 'Escape' && this.mapTip()) {
          evt.stopPropagation();
          this.hideMapTip();
        }
      },
      { capture: true, signal: this.mapTipAbort.signal },
    );
  }

  /** The annotation under the cursor (or focused) stands out; the other marks fade. */
  markHot(this: WorkspacePageComponent, layer: HTMLElement, el: HTMLElement | null): void {
    for (const old of Array.from(layer.querySelectorAll('.coord-hot'))) {
      old.classList.remove('coord-hot');
    }
    const hot = !!el && this.previewSettings.mapLabel().marks;
    layer.classList.toggle('marks-dim', hot);
    if (hot) el.classList.add('coord-hot');
  }

  selectFocusedAnnotation(this: WorkspacePageComponent, el: HTMLElement, extend: boolean): void {
    const pageIndex = Number(el.dataset['pageIndex']);
    const fieldIndex = Number(el.dataset['fieldIndex']);
    const field = this.coords()[pageIndex]?.fields[fieldIndex];
    if (!field || field.locked) return;
    this.hideMapTip();
    if (extend) {
      this.toggleSelection(pageIndex, fieldIndex);
    } else {
      this.dismissEditors();
      this.selection.set({ pageIndex, fields: [fieldIndex] });
      this.redrawAllForPage();
    }
    // La capa se redibuja entera: el foco vuelve a la misma anotación cuando están los elementos nuevos.
    this.runAfterRender(() =>
      this.runAfterRender(() => {
        const layer = this.annotationsLayerRef?.nativeElement;
        layer
          ?.querySelector<HTMLElement>(
            `.annotation[data-page-index="${pageIndex}"][data-field-index="${fieldIndex}"]`,
          )
          ?.focus({ preventScroll: true });
      }),
    );
  }

  scheduleMapTip(this: WorkspacePageComponent, el: HTMLElement, delay: number): void {
    clearTimeout(this.mapTipTimer);
    this.mapTipTimer = setTimeout(() => this.showMapTip(el), delay);
  }

  scheduleMapTipHide(this: WorkspacePageComponent, delay: number): void {
    clearTimeout(this.mapTipTimer);
    this.mapTipTimer = setTimeout(() => this.mapTip.set(null), delay);
  }

  hideMapTip(this: WorkspacePageComponent): void {
    clearTimeout(this.mapTipTimer);
    this.mapTip.set(null);
  }

  keepMapTip(this: WorkspacePageComponent): void {
    clearTimeout(this.mapTipTimer);
  }

  showMapTip(this: WorkspacePageComponent, el: HTMLElement): void {
    const cfg = this.previewSettings.mapLabel();
    const info = this.mapInfoOf(el);
    const side = mapSideOn(cfg.where, !!info?.fromA);
    if (!(cfg.show || cfg.marks) || !side || !cfg.tooltip || !info || !el.isConnected) {
      this.mapTip.set(null);
      return;
    }
    const name = info.mapField;
    const { prefix, tail } = splitMapField(name);
    const t = (key: string, params?: Record<string, string | number>) =>
      this.translationService.translate(key, params);
    const rect = el.getBoundingClientRect();
    this.mapTip.set({
      prefix,
      tail: name ? tail : t('mapLabel.none'),
      none: !name,
      meta:
        (el.dataset['markNum'] ? `${el.dataset['markNum']} · ` : '') +
        (info.fromA ? `${t('mapLabel.fromA')} · ` : '') +
        t('mapLabel.meta', {
          type: t(`annotation.fields.type.options.${normalizeFieldType(info.type)}`),
          page: info.page ?? this.pageIndex(),
          x: String(info.x).replace('.', ','),
          y: String(info.y).replace('.', ','),
        }),
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 348)),
      // Cerca del borde inferior el cuadro se abre hacia arriba para no salirse de la ventana.
      ...(rect.bottom + 8 + TIP_MAX_HEIGHT > window.innerHeight
        ? { bottom: Math.max(8, window.innerHeight - rect.top + 8) }
        : { top: rect.bottom + 8 }),
    });
  }
}
