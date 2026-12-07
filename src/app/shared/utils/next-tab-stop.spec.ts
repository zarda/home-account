import { TAB_STOP, afterElement } from './next-tab-stop';

describe('afterElement', () => {
  let parent: HTMLElement;

  beforeEach(() => {
    parent = document.createElement('div');
    document.body.appendChild(parent);
  });

  afterEach(() => parent.remove());

  function found(): Element | null {
    return parent.querySelector(afterElement('app-card'));
  }

  it('finds a following sibling that is itself a Tab stop', () => {
    parent.innerHTML = '<button class="before">Before</button><app-card></app-card><p>Text</p><button class="next">Next</button>';

    expect(found()?.className).toBe('next');
  });

  it('finds a Tab stop inside a following sibling, the first in the page', () => {
    parent.innerHTML =
      '<app-card><button class="inside">Inside</button></app-card><section><p>Text</p><a href="/x" class="next">Next</a></section><button class="later">Later</button>';

    expect(found()?.className).toBe('next');
  });

  it('skips a tabindex below 0 and disabled controls', () => {
    parent.innerHTML =
      '<app-card></app-card><div tabindex="-1" class="heading">Heading</div><button disabled>Off</button><input type="hidden"><input disabled><div tabindex="0" class="next">Next</div>';

    expect(found()?.className).toBe('next');
  });

  it('finds nothing that comes before the element', () => {
    parent.innerHTML = '<button>Before</button><section><a href="/x">Before too</a></section><app-card></app-card>';

    expect(found()).toBeNull();
  });

  it('reads only children of the parent, not an element of that name further down', () => {
    parent.innerHTML = '<section><app-card></app-card><button>Nested</button></section>';

    expect(found()).toBeNull();
  });

  it('names what a Tab stops on', () => {
    parent.innerHTML = '<a>No href</a><span tabindex="-2"></span><textarea class="next"></textarea>';

    expect(parent.querySelector(TAB_STOP)?.className).toBe('next');
  });
});
