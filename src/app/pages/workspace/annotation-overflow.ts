import { insidePagePx, overflowsPage } from '../../utils/page-overflow.utils';

/**
 * Marca una anotación cuyo texto sobresale por el borde derecho (P-216): `--inside` es lo que cae dentro
 * de la página y el CSS atenúa el resto. `cue`: texto del aviso (se muestra) o
 * `undefined` (no se toca; ocultarlo es cosa de `hideOverflowCue`). Solo es ayuda de pantalla: nunca va al JSON ni al PDF.
 */
export function markOverflow(el: HTMLElement, canvasWidthPx: number, cue?: string | null): boolean {
  const left = parseFloat(el.style.left || '0');
  const over = overflowsPage(left, el.offsetWidth, canvasWidthPx);
  if (over) {
    el.dataset['overflow'] = 'true';
    el.style.setProperty('--inside', `${insidePagePx(left, canvasWidthPx)}px`);
  } else {
    delete el.dataset['overflow'];
    el.style.removeProperty('--inside');
  }
  const layer = el.parentElement;
  if (layer && cue !== undefined) {
    let box = layer.querySelector<HTMLElement>(':scope > .annotation-overflow-cue');
    if (over && cue) {
      if (!box) {
        box = document.createElement('div');
        box.className = 'annotation-overflow-cue';
        box.setAttribute('role', 'status');
        const tag = document.createElement('span');
        tag.className = 'annotation-overflow-cue__tag';
        box.appendChild(tag);
        layer.appendChild(box);
      }
      const tag = box.firstElementChild as HTMLElement;
      tag.textContent = cue;
      tag.style.top = `${Math.max(0, parseFloat(el.style.top || '0') - 26)}px`;
      box.hidden = false;
    }
  }
  return over;
}

/** Oculta el aviso compartido; se llama antes de recorrer los miembros (basta que uno sobresalga). */
export function hideOverflowCue(layer: HTMLElement | null | undefined): void {
  const box = layer?.querySelector<HTMLElement>(':scope > .annotation-overflow-cue');
  if (box) box.hidden = true;
}
