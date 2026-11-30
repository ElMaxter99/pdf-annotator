import { insidePagePx, overflowsPage } from './page-overflow.utils';

describe('page-overflow', () => {
  it('calcula lo que queda dentro de la página', () => {
    expect(insidePagePx(500, 600)).toBe(100);
    expect(insidePagePx(700, 600)).toBe(0);
  });

  it('detecta que la caja sobresale', () => {
    expect(overflowsPage(500, 300, 600)).toBeTrue();
    expect(overflowsPage(100, 300, 600)).toBeFalse();
    expect(overflowsPage(300, 300.4, 600)).toBeFalse();
  });
});
