/** Pure rule for the «Siguiente paso» strip of the batch panel (P-234): one sentence and one action out of the funnel counts. */
import type { BatchFunnel } from './batch-summary.utils';

export type NextStepId = 'templates' | 'versions' | 'ai' | 'review' | 'done';
export type NextStepAction = 'updateTemplates' | 'addVersions' | 'reviewNext' | 'downloadReady' | null;

export interface NextStep {
  id: NextStepId;
  /** The number the sentence is about (PDFs without template, without B, to translate, to review or all). */
  count: number;
  action: NextStepAction;
}

/** The first thing that blocks the batch, in the order the work goes: fields → new versions → translate → review → deliver. */
export function nextStepOf(funnel: BatchFunnel, aiAvailable: boolean): NextStep | null {
  if (funnel.total === 0) {
    return null;
  }
  if (funnel.none > 0 && funnel.onlyB === 0 && funnel.withA === 0) {
    return { id: 'templates', count: funnel.none, action: 'updateTemplates' };
  }
  if (funnel.onlyAOpen > 0) {
    return { id: 'versions', count: funnel.onlyAOpen, action: 'addVersions' };
  }
  if (aiAvailable && funnel.ai > 0) {
    return { id: 'ai', count: funnel.ai, action: null };
  }
  if (funnel.pending > 0) {
    return { id: 'review', count: funnel.pending, action: 'reviewNext' };
  }
  if (funnel.ready === funnel.total) {
    return { id: 'done', count: funnel.ready, action: 'downloadReady' };
  }
  return null;
}
