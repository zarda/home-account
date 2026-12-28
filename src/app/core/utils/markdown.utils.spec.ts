import { containsPotentialXSS, holdHeadingsUnder, markdownToHtml } from './markdown.utils';
import { headingOutline } from '../services/testing';

describe('markdown.utils', () => {
  describe('containsPotentialXSS', () => {
    it('flags a script tag', () => {
      expect(containsPotentialXSS('<script>alert(1)</script>')).toBeTrue();
    });

    it('flags an inline event handler', () => {
      expect(containsPotentialXSS('<img src=x onerror=alert(1)>')).toBeTrue();
      expect(containsPotentialXSS('<div onclick = "x()">')).toBeTrue();
    });

    it('flags a javascript: URL', () => {
      expect(containsPotentialXSS('<a href="javascript:alert(1)">x</a>')).toBeTrue();
    });

    it('flags embedding tags', () => {
      for (const markup of ['<iframe src=x>', '<embed src=x>', '<object data=x>']) {
        expect(containsPotentialXSS(markup)).toBeTrue();
      }
    });

    it('is case-insensitive', () => {
      expect(containsPotentialXSS('<SCRIPT>')).toBeTrue();
      expect(containsPotentialXSS('JavaScript:void(0)')).toBeTrue();
    });

    it('passes ordinary prose and the markdown subset', () => {
      expect(containsPotentialXSS('Your **grocery** spending rose 18%.')).toBeFalse();
      expect(containsPotentialXSS('## Heading\n- one\n- two')).toBeFalse();
    });

    it('passes text that merely mentions the words', () => {
      expect(containsPotentialXSS('You spent more on objects this month')).toBeFalse();
    });
  });

  describe('markdownToHtml', () => {
    it('converts the three heading levels', () => {
      expect(markdownToHtml('# One')).toContain('<h1 class="markdown-h1">One</h1>');
      expect(markdownToHtml('## Two')).toContain('<h2 class="markdown-h2">Two</h2>');
      expect(markdownToHtml('### Three')).toContain('<h3 class="markdown-h3">Three</h3>');
    });

    it('leaves a heading line out of any paragraph, and still wraps the prose around it', () => {
      expect(markdownToHtml('# One')).toBe('<h1 class="markdown-h1">One</h1>');
      expect(markdownToHtml('## Two')).toBe('<h2 class="markdown-h2">Two</h2>');
      expect(markdownToHtml('### Three')).toBe('<h3 class="markdown-h3">Three</h3>');
      expect(markdownToHtml('## Spending\nGroceries are **up** 18%.\n## Next')).toBe(
        '<h2 class="markdown-h2">Spending</h2><p>Groceries are <strong>up</strong> 18%.</p>' +
          '<h2 class="markdown-h2">Next</h2>'
      );
    });

    it('converts bold and italic', () => {
      expect(markdownToHtml('**bold**')).toContain('<strong>bold</strong>');
      expect(markdownToHtml('*italic*')).toContain('<em>italic</em>');
    });

    it('wraps a bullet run in a single list', () => {
      const html = markdownToHtml('- one\n- two');
      expect(html).toContain('<ul class="markdown-list">');
      expect(html).toContain('<li>one</li>');
      expect(html).toContain('<li>two</li>');
      expect((html.match(/<ul/g) ?? []).length).toBe(1);
    });

    it('closes a list that runs to the end of the input', () => {
      expect(markdownToHtml('- one').endsWith('</ul>')).toBeTrue();
    });

    it('closes a list before following prose', () => {
      const html = markdownToHtml('- one\nafter');
      expect(html.indexOf('</ul>')).toBeLessThan(html.indexOf('<p>after</p>'));
    });

    it('wraps plain lines in paragraphs and drops blank ones', () => {
      const html = markdownToHtml('first\n\nsecond');
      expect(html).toBe('<p>first</p><p>second</p>');
    });

    it('returns an empty string for empty input', () => {
      expect(markdownToHtml('')).toBe('');
    });

    it('keeps the lines between code fences as written: a `## ` line there is no heading, a `- ` no bullet, a `**` no bold', () => {
      const html = markdownToHtml('## Plan\n```\n## not a heading\n- not a bullet\n**not bold**\n```\nAfter');

      expect(html).toBe(
        '<h2 class="markdown-h2">Plan</h2>'
        + '<pre class="markdown-code"><code>## not a heading\n- not a bullet\n**not bold**</code></pre>'
        + '<p>After</p>');
      expect(holdHeadingsUnder(html, 2).match(/<h[1-6]/g)).withContext('one heading in the outline').toEqual(['<h3']);
    });

    it('reads a fence written with tildes or with a language after it, and one that is indented', () => {
      expect(markdownToHtml('~~~\n# a\n~~~')).toBe('<pre class="markdown-code"><code># a</code></pre>');
      expect(markdownToHtml('```ts\n# a\n```')).toBe('<pre class="markdown-code"><code># a</code></pre>');
      expect(markdownToHtml('  ```\n# a\n  ```')).toBe('<pre class="markdown-code"><code># a</code></pre>');
    });

    it('closes a fence only by its own mark, so a tilde line inside a backtick fence is code', () => {
      expect(markdownToHtml('```\n~~~\n# a\n```')).toBe('<pre class="markdown-code"><code>~~~\n# a</code></pre>');
    });

    it('writes a tag between fences as text, so the parser makes no element of it', () => {
      const html = markdownToHtml('```\n<h2>a & b</h2>\n```');

      expect(html).toBe('<pre class="markdown-code"><code>&lt;h2&gt;a &amp; b&lt;/h2&gt;</code></pre>');
      const probe = document.createElement('div');
      probe.innerHTML = html;
      expect(probe.querySelector('h2')).toBeNull();
      expect(probe.textContent).toBe('<h2>a & b</h2>');
    });

    it('keeps a blank line inside a fence, and runs a fence nothing closes to the end of the text', () => {
      expect(markdownToHtml('```\na\n\nb\n```')).toBe('<pre class="markdown-code"><code>a\n\nb</code></pre>');
      expect(markdownToHtml('Before\n```\n## a')).toBe('<p>Before</p><pre class="markdown-code"><code>## a</code></pre>');
    });

    it('closes a list a fence follows, and keeps inline backticks in prose as they were', () => {
      expect(markdownToHtml('- one\n```\nx\n```')).toBe('<ul class="markdown-list"><li>one</li></ul><pre class="markdown-code"><code>x</code></pre>');
      expect(markdownToHtml('Use `## x` here')).toBe('<p>Use `## x` here</p>');
    });

    it('opens no fence on a line that starts with inline triple backticks, so the lines after it stay prose', () => {
      expect(markdownToHtml('```total``` is up\n## Next\n- one'))
        .toBe('<p>```total``` is up</p><h2 class="markdown-h2">Next</h2><ul class="markdown-list"><li>one</li></ul>');
      expect(markdownToHtml('```` a ` b\nafter')).withContext('a backtick after a longer run').toBe('<p>```` a ` b</p><p>after</p>');
      expect(markdownToHtml('~~~a`b\n# x\n~~~')).withContext('a tilde fence may hold a backtick after it')
        .toBe('<pre class="markdown-code"><code># x</code></pre>');
    });

    it('opens a fence written on a bullet\'s own line, and closes it by the mark alone', () => {
      expect(markdownToHtml('- one\n- ```\n## not a heading\n```\nAfter'))
        .toBe('<ul class="markdown-list"><li>one</li></ul><pre class="markdown-code"><code>## not a heading</code></pre><p>After</p>');
      expect(markdownToHtml('  - ~~~ts\n- x\n  ~~~')).toBe('<pre class="markdown-code"><code>- x</code></pre>');
    });

    it('opens a fence after any list marker, a star, a plus or a number, whatever the space after it', () => {
      const code = '<pre class="markdown-code"><code>## not a heading</code></pre><p>After</p>';
      expect(markdownToHtml('* ```\n## not a heading\n```\nAfter')).withContext('a star').toBe(code);
      expect(markdownToHtml('+ ~~~\n## not a heading\n~~~\nAfter')).withContext('a plus').toBe(code);
      expect(markdownToHtml('1. ```ts\n## not a heading\n```\nAfter')).withContext('a number and a dot').toBe(code);
      expect(markdownToHtml('2) ```\n## not a heading\n```\nAfter')).withContext('a number and a bracket').toBe(code);
      expect(markdownToHtml('-   ```\n## not a heading\n```\nAfter')).withContext('three spaces after the dash').toBe(code);
      expect(markdownToHtml('-\t```\n## not a heading\n```\nAfter')).withContext('a tab after the dash').toBe(code);
    });

    it('opens no fence where no space parts the marker from the backticks, or the marker is no list marker', () => {
      expect(markdownToHtml('-```\n## Next')).toBe('<p>-```</p><h2 class="markdown-h2">Next</h2>');
      expect(markdownToHtml('a. ```\n## Next')).toBe('<p>a. ```</p><h2 class="markdown-h2">Next</h2>');
    });

    it('handles a realistic narrative', () => {
      const html = markdownToHtml(
        'Your **groceries** rose 18% over six months.\n- Netflix, monthly\n- Gym, weekly');
      expect(html).toContain('<strong>groceries</strong>');
      expect(html).toContain('<li>Netflix, monthly</li>');
    });
  });

  describe('holdHeadingsUnder', () => {
    /** The outline a reader moving by heading hears once `html` is parsed. */
    function outlineOf(html: string): string[] {
      const host = document.createElement('div');
      host.innerHTML = html;
      return headingOutline(host);
    }

    const heldMarkdown = (markdown: string) => outlineOf(holdHeadingsUnder(markdownToHtml(markdown), 2));

    it('holds headings under a parent level', () => {
      expect(heldMarkdown('## A\n### B')).withContext('## A, ### B').toEqual(['h3 A', 'h4 B']);
      expect(heldMarkdown('### A\n# B')).withContext('### A, # B').toEqual(['h3 A', 'h3 B']);
      expect(outlineOf(holdHeadingsUnder('<h1>A</h1>', 2))).withContext('a raw h1').toEqual(['h3 A']);
    });

    it('keeps each step from the shallowest level, never more than one level under the heading before', () => {
      expect(heldMarkdown('# A\n### B\n## C')).toEqual(['h3 A', 'h4 B', 'h4 C']);
    });

    it('holds a raw h1 among markdown headings by the same rule', () => {
      expect(heldMarkdown('## A\n<h1>B</h1>\n### C')).toEqual(['h3 A', 'h3 B', 'h4 C']);
    });

    it('caps the deepest at h6, seven headings each a level under the last as far as HTML goes', () => {
      const html = '<h1>1</h1><h2>2</h2><h3>3</h3><h4>4</h4><h5>5</h5><h6>6</h6><h6>7</h6>';
      expect(outlineOf(holdHeadingsUnder(html, 2)))
        .toEqual(['h3 1', 'h4 2', 'h5 3', 'h6 4', 'h6 5', 'h6 6', 'h6 7']);
    });

    it('closes each heading at the level it opened, and keeps its attributes and the class of its written level', () => {
      expect(holdHeadingsUnder(markdownToHtml('## Spending\nUp **18%**.\n### Dining'), 2)).toBe(
        '<h3 class="markdown-h2">Spending</h3><p>Up <strong>18%</strong>.</p><h4 class="markdown-h3">Dining</h4>'
      );
      expect(holdHeadingsUnder('<H1 id="top">Report</H1 >', 2)).toBe('<H3 id="top">Report</H3 >');
    });

    it('leaves text with no heading as it was', () => {
      const html = markdownToHtml('Groceries are **up** 18%.\n- Cap dining out');
      expect(holdHeadingsUnder(html, 2)).toBe(html);
      expect(holdHeadingsUnder('', 2)).toBe('');
    });

    it('leaves a heading written as text, in inline code or escaped in a code block, as text', () => {
      const inline = markdownToHtml('`## Plan` opens a section');
      const block = '<p>Write <code>## Plan</code></p><pre><code>&lt;h1&gt;Raw&lt;/h1&gt;\n# Raw</code></pre>';
      expect(holdHeadingsUnder(inline, 2)).toBe(inline);
      expect(holdHeadingsUnder(block, 2)).toBe(block);
      expect(outlineOf(holdHeadingsUnder(inline + block, 2))).toEqual([]);
    });

    it('reads a tag name that only starts like a heading as no heading', () => {
      const html = '<h10>x</h10><p>Rose <h2>B</h2></p>';
      expect(holdHeadingsUnder(html, 2)).toBe('<h10>x</h10><p>Rose <h3>B</h3></p>');
    });

    it('passes over a comment, a quoted attribute value and the words of a textarea or title whole, and holds the headings around them', () => {
      const comment = holdHeadingsUnder(markdownToHtml('<!-- <h1>old</h1> -->\n## A\n### B'), 2);
      expect(outlineOf(comment)).withContext('after a comment').toEqual(['h3 A', 'h4 B']);
      expect(comment).withContext('the comment as written').toContain('<!-- <h1>old</h1> -->');

      const attribute = holdHeadingsUnder(markdownToHtml('<span title="<h1>">x</span>\n## A\n### B'), 2);
      expect(outlineOf(attribute)).withContext('after an attribute value').toEqual(['h3 A', 'h4 B']);
      expect(attribute).withContext('the attribute value as written').toContain('<span title="<h1>">x</span>');

      const textarea = holdHeadingsUnder(markdownToHtml('<textarea><h1>x</h1></textarea>\n## A'), 2);
      expect(outlineOf(textarea)).withContext('after a textarea').toEqual(['h3 A']);
      expect(textarea).withContext("the textarea's words as written").toContain('<textarea><h1>x</h1></textarea>');

      const title = holdHeadingsUnder("<TITLE a='>'><h1>x</h1></title ><h2>A</h2>", 2);
      expect(title).withContext("a title's words, its end tag found whatever its case").toBe(
        "<TITLE a='>'><h1>x</h1></title ><h3>A</h3>"
      );
    });

    it('ends a comment where the HTML parser ends one, and holds a heading after it', () => {
      expect(holdHeadingsUnder('<!--><h1>A</h1>', 2)).withContext('<!--> ends at once').toBe('<!--><h3>A</h3>');
      expect(holdHeadingsUnder('<!-- x --!><h1>A</h1>', 2)).withContext('--!> ends one').toBe('<!-- x --!><h3>A</h3>');
      expect(holdHeadingsUnder('<![CDATA[<h1>]]><h2>A</h2>', 2))
        .withContext('a bogus comment ends at its first >')
        .toBe('<![CDATA[<h1>]]><h3>A</h3>');
    });

    it('counts no heading inside a comment that markdown has split over its own lines, so the first shown heading is h3', () => {
      const held = holdHeadingsUnder(
        markdownToHtml('<!--\n# draft\n-->\n## Spending Pattern\nGroceries up.\n## Budget Status\nFine.'),
        2
      );
      expect(outlineOf(held))
        .withContext("the comment's # draft is no heading a reader meets, so the card's h2 is followed by an h3, not an h4")
        .toEqual(['h3 Spending Pattern', 'h3 Budget Status']);
      expect(held).withContext('the comment as markdown wrote it').toContain('<p><!--</p><h1 class="markdown-h1">draft</h1><p>--></p>');
      expect(held).withContext('the first shown heading').toContain('<h3 class="markdown-h2">Spending Pattern</h3>');
    });

    it('closes a heading at its own end tag, not at one quoted inside an attribute', () => {
      expect(holdHeadingsUnder(markdownToHtml('<h2 title="</h1>">A</h2>\n### B'), 2)).toBe(
        '<h3 title="</h1>">A</h3><h4 class="markdown-h3">B</h4>'
      );
    });
  });
});
