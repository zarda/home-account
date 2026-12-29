import { rulesUnder } from './style-rules';

describe('the page a spec starts on', () => {
  it('holds no HTML reporter, which would grow the page by a node a spec', () => {
    expect(document.querySelector('.jasmine_html-reporter')).toBeNull();
  });

  it("scrolls its body, as the page did under jasmine's stylesheet", () => {
    expect(getComputedStyle(document.body).overflowY).toBe('scroll');
  });

  it('ends a transition at once on a machine that asks for reduced motion, after the 0.01ms the app gives every element there', () => {
    const durations = rulesUnder('prefers-reduced-motion: reduce', /^\*,/).map(rule => [
      rule.style.getPropertyValue('transition-duration'),
      rule.style.getPropertyPriority('transition-duration'),
    ]);
    expect(durations)
      .withContext("each rule for every element under the query, in sheet order: the app's, then the test page's, which wins their tie by coming last")
      .toEqual([
        ['0.01ms', 'important'],
        ['0s', 'important'],
      ]);

    const probe = document.body.appendChild(document.createElement('div'));
    try {
      probe.style.width = '10px';
      expect(getComputedStyle(probe).width).withContext('the width the probe starts at').toBe('10px');
      probe.style.width = '90px';
      expect(getComputedStyle(probe).width)
        .withContext('a width read in the task that set it, on this page whichever way it answers the query')
        .toBe('90px');
    } finally {
      probe.remove();
    }
  });

  it("carries the one theme class ThemeService resolves to on this host, before any component renders", () => {
    const resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark-theme' : 'light-theme';
    expect(['light-theme', 'dark-theme'].filter(name => document.documentElement.classList.contains(name))).toEqual([
      resolved,
    ]);
  });
});
