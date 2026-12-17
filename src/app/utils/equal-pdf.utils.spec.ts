import {
  buildFamilies,
  cloneForCopy,
  equalKey,
  planEqualCopy,
  workPages,
  workSide,
} from './equal-pdf.utils';
import { sha256Hex } from './pdf-hash.utils';

describe('equal-pdf.utils', () => {
  const entries = [
    { id: 'a', key: 'b:1', fields: 4 },
    { id: 'b', key: 'b:1', fields: 0 },
    { id: 'c', key: 'b:1', fields: 0 },
    { id: 'd', key: 'a:2', fields: 0 },
    { id: 'e', key: 'a:2', fields: 0 },
    { id: 'f', key: 'b:3', fields: 2 },
    { id: 'g', key: null, fields: 0 },
  ];

  it('groups only identical PDFs of two or more, in order of appearance', () => {
    const families = buildFamilies(entries);
    expect(families.map((f) => f.ids)).toEqual([
      ['a', 'b', 'c'],
      ['d', 'e'],
    ]);
    expect(families.map((f) => f.index)).toEqual([0, 1]);
  });

  it('picks the member with most fields as donor and lists those without fields', () => {
    const [first, second] = buildFamilies(entries);
    expect(first.donorId).toBe('a');
    expect(first.missingIds).toEqual(['b', 'c']);
    expect(second.donorId).toBeNull();
    expect(second.missingIds).toEqual([]);
  });

  it('keeps A and B apart even with the same hash', () => {
    expect(equalKey('a', 'x')).not.toBe(equalKey('b', 'x'));
    expect(equalKey('a', null)).toBeNull();
    expect(workSide({ bPdf: null })).toBe('a');
    expect(workSide({ bPdf: new Blob(['x']) })).toBe('b');
  });

  it('plans copies only for chosen PDFs without fields and never overwrites', () => {
    const families = buildFamilies(entries);
    const plan = planEqualCopy(families, ['a', 'b', 'd', 'f']);
    expect(plan.copies).toEqual([{ targetId: 'b', donorId: 'a' }]);
    expect(plan.skipped).toBe(3);
  });

  it('clones annotations without the internal AI mark', () => {
    const source = [
      {
        num: 1,
        fields: [
          {
            x: 1,
            y: 2,
            mapField: 'a',
            color: '#000',
            fontSize: 12,
            type: 'text' as const,
            aiId: 't:1',
          },
        ],
      },
    ];
    const copy = cloneForCopy(source);
    expect(copy[0].fields[0]).toEqual({
      x: 1,
      y: 2,
      mapField: 'a',
      color: '#000',
      fontSize: 12,
      type: 'text',
    });
    copy[0].fields[0].x = 9;
    expect(source[0].fields[0].x).toBe(1);
  });

  it('hashes the content, not the name', async () => {
    const one = await sha256Hex(new Blob(['%PDF-1 contenido'], { type: 'application/pdf' }));
    const two = await sha256Hex(new Blob(['%PDF-1 contenido']));
    const other = await sha256Hex(new Blob(['%PDF-1 otro']));
    expect(one).toBe(two);
    expect(one).not.toBe(other);
    expect(one).toMatch(/^[0-9a-f]{64}$/);
  });

  it('works on what the editor saved when there is no B', () => {
    const saved = [{ num: 1, fields: [] }];
    const template = [{ num: 2, fields: [] }];
    expect(workPages({ bPdf: null, bPages: saved, aPages: template })).toBe(saved);
    expect(workPages({ bPdf: null, bPages: null, aPages: template })).toBe(template);
    expect(workPages({ bPdf: new Blob(), bPages: null, aPages: template })).toEqual([]);
  });
});
