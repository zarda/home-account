import { sectionFromParam, tabIndexFromParam } from './tab-query-param.utils';

describe('tabIndexFromParam', () => {
  const TABS = ['budgets', 'recurring', 'goals'];

  it('resolves a named section to its position', () => {
    expect(tabIndexFromParam('recurring', TABS)).toBe(1);
    expect(tabIndexFromParam('goals', TABS)).toBe(2);
  });

  it('opens the first section when no value was given', () => {
    expect(tabIndexFromParam(null, TABS)).toBe(0);
    expect(tabIndexFromParam(undefined, TABS)).toBe(0);
    expect(tabIndexFromParam('', TABS)).toBe(0);
  });

  it('opens the first section when the value names no section', () => {
    expect(tabIndexFromParam('nope', TABS)).toBe(0);
  });

  it('matches exactly rather than loosely', () => {
    expect(tabIndexFromParam('Recurring', TABS)).toBe(0);
    expect(tabIndexFromParam('recur', TABS)).toBe(0);
  });
});

describe('sectionFromParam', () => {
  const SECTIONS = ['category-memory', 'tag-memory'] as const;

  it('answers a section the page has', () => {
    expect(sectionFromParam('tag-memory', SECTIONS)).toBe('tag-memory');
  });

  it('answers null when no value was given', () => {
    expect(sectionFromParam(null, SECTIONS)).toBeNull();
    expect(sectionFromParam(undefined, SECTIONS)).toBeNull();
    expect(sectionFromParam('', SECTIONS)).toBeNull();
  });

  it('answers null for a value that names no section, matching exactly', () => {
    expect(sectionFromParam('nope', SECTIONS)).toBeNull();
    expect(sectionFromParam('Tag-Memory', SECTIONS)).toBeNull();
    expect(sectionFromParam('tag', SECTIONS)).toBeNull();
  });
});
