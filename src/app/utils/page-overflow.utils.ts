/** Px de una anotación que caen dentro de la página (el resto sobresale por la derecha). */
export function insidePagePx(left: number, canvasWidthPx: number): number {
  return Math.max(0, canvasWidthPx - left);
}

/** Si la caja, anclada en `left`, sobresale por el borde derecho de la página. */
export function overflowsPage(left: number, widthPx: number, canvasWidthPx: number): boolean {
  return widthPx > insidePagePx(left, canvasWidthPx) + 0.5;
}
