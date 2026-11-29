import { CHART_REGISTERABLES } from './chart.config';

describe('CHART_REGISTERABLES', () => {
  /**
   * Read off the list, not Chart's registry: the registry is global and
   * written by whichever chart spec ran first, so a check against it would
   * pass or fail on suite ordering. The specs that render a real chart and
   * the route smoke are what prove the list is wired up.
   */
  const ids = CHART_REGISTERABLES.map(piece => (piece as { id: string }).id);

  it('names every controller, scale and element the app charts use', () => {
    expect(ids).toEqual(
      jasmine.arrayContaining([
        'doughnut',
        'line',
        'bar',
        'arc',
        'point',
        'category',
        'linear',
      ])
    );
  });

  it('keeps the filler plugin so area charts shade', () => {
    expect(ids).toContain('filler');
  });

  it('keeps the legend and tooltip plugins the charts configure', () => {
    expect(ids).toEqual(jasmine.arrayContaining(['legend', 'tooltip']));
  });

  it('leaves out the chart types the app never draws', () => {
    for (const unused of ['polarArea', 'radar', 'bubble', 'scatter', 'radialLinear']) {
      expect(ids).not.toContain(unused);
    }
  });
});
