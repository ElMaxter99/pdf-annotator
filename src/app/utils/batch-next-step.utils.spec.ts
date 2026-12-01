import type { BatchFunnel } from './batch-summary.utils';
import { nextStepOf } from './batch-next-step.utils';

const f = (patch: Partial<BatchFunnel>): BatchFunnel => ({
  total: 12,
  none: 0,
  onlyA: 0,
  aPlusB: 0,
  onlyB: 0,
  withA: 12,
  withB: 12,
  ai: 0,
  ready: 0,
  pending: 0,
  onlyAOpen: 0,
  ...patch,
});

describe('nextStepOf', () => {
  it('ignores ready PDFs that never had a version B', () => {
    expect(nextStepOf(f({ onlyA: 12, onlyAOpen: 0, ready: 12 }), false)?.id).toBe('done');
  });

  it('says nothing for an empty batch', () => {
    expect(nextStepOf(f({ total: 0 }), true)).toBeNull();
  });

  it('asks for the fields while nothing has a template', () => {
    expect(nextStepOf(f({ none: 12, withA: 0, withB: 0 }), true)).toEqual({ id: 'templates', count: 12, action: 'updateTemplates' });
  });

  it('asks for the new versions of the PDFs that only have A', () => {
    expect(nextStepOf(f({ onlyA: 5, onlyAOpen: 5, aPlusB: 7, pending: 12 }), true)).toEqual({ id: 'versions', count: 5, action: 'addVersions' });
  });

  it('points to the AI only when it is available', () => {
    const funnel = f({ aPlusB: 12, ai: 7, pending: 12 });
    expect(nextStepOf(funnel, true)?.id).toBe('ai');
    expect(nextStepOf(funnel, false)?.id).toBe('review');
  });

  it('counts the PDFs that wait for review and then the delivery', () => {
    expect(nextStepOf(f({ aPlusB: 12, pending: 4, ready: 8 }), false)).toEqual({ id: 'review', count: 4, action: 'reviewNext' });
    expect(nextStepOf(f({ aPlusB: 12, ready: 12 }), false)).toEqual({ id: 'done', count: 12, action: 'downloadReady' });
  });
});
