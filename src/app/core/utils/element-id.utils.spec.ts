import { uniqueElementId } from './element-id.utils';

describe('uniqueElementId', () => {
  it('gives each call an id of its own, for one prefix or for several', () => {
    const made = [
      uniqueElementId('chart-title'),
      uniqueElementId('chart-title'),
      uniqueElementId('table-caption'),
      uniqueElementId('table-caption'),
    ];

    expect(new Set(made).size).toBe(4);
  });

  it('starts with the prefix it was given and a hyphen, and ends in a number', () => {
    expect(uniqueElementId('chart-title')).toMatch(/^chart-title-\d+$/);
  });

  it('makes an id a selector and an idref can name: no space in it', () => {
    const id = uniqueElementId('export-hint');
    const element = document.createElement('p');
    element.id = id;
    document.body.appendChild(element);
    try {
      expect(document.querySelector(`#${id}`)).toBe(element);
      expect(id).not.toMatch(/\s/);
    } finally {
      element.remove();
    }
  });
});
