/**
 * The pure half of rendering model-written markdown.
 *
 * Extracted from AiSummaryComponent so the insights narrative does not carry a
 * second copy of the XSS pre-check. Two copies of a security check is how one of
 * them rots — the one nobody remembers to update.
 *
 * Deliberately string-in, string-out: the DomSanitizer call stays in each
 * component, because trusting HTML is a decision that belongs where the value is
 * rendered, not in a shared helper that could be called from anywhere.
 */

/**
 * Patterns that mean the text should be sanitised rather than trusted.
 *
 * A model should never emit any of these, so a hit means either a prompt
 * injection carried through from transaction text or a provider behaving
 * unexpectedly. Either way the output stops being trusted markdown.
 */
const XSS_PATTERNS: readonly RegExp[] = [
  /<script/i,
  /on\w+\s*=/i,
  /javascript:/i,
  /<iframe/i,
  /<embed/i,
  /<object/i,
];

export function containsPotentialXSS(text: string): boolean {
  return XSS_PATTERNS.some(pattern => pattern.test(text));
}

/**
 * A line markdownToHtml's heading replacements have made a block of its own.
 * Wrapped in a <p>, it would be split by the HTML parser into an empty
 * paragraph on either side of the heading.
 */
const HEADING_LINE = /^<h[1-3][\s>]/;

/**
 * The mark that opens a code fence: three or more backticks or tildes at
 * the start of a line, after spaces and after a list marker when the fence
 * is written on the item's own line, with any language after them. The
 * marker is any CommonMark has, `-`, `*`, `+`, or up to nine digits and a
 * `.` or `)`, with whatever white space parts it from the fence. A run
 * of backticks with another backtick later on its line opens none, as
 * CommonMark has it: that line is prose holding inline code, and reading it
 * as a fence would turn every line after it into code.
 */
const FENCE_OPEN = /^\s*(?:(?:[-*+]|\d{1,9}[.)])\s+)?(`{3,}(?!.*`)|~{3,})/;

/** A line that closes the fence `mark` opened: the same character, as many or more, and nothing after. */
function closesFence(line: string, mark: string): boolean {
  const trimmed = line.trim();
  return trimmed.length >= mark.length && trimmed === mark[0].repeat(trimmed.length);
}

/** Text as HTML that the parser reads back as that text, so a tag written in it makes no element. */
function asText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** A line of prose with the subset's inline and heading marks made HTML. */
function markedLine(line: string): string {
  return line
    .replace(/^### (.*?)$/gm, '<h3 class="markdown-h3">$1</h3>')
    .replace(/^## (.*?)$/gm, '<h2 class="markdown-h2">$1</h2>')
    .replace(/^# (.*?)$/gm, '<h1 class="markdown-h1">$1</h1>')
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>');
}

/**
 * The small markdown subset the models are asked for: headings, bold, italic,
 * bullet lists and paragraphs.
 *
 * The lines between two code fences are kept as written, in one
 * `<pre class="markdown-code"><code>`: a `## ` line there is a line of code
 * and no heading in the card's outline, and a `- ` or a `**` is no list and
 * no bold. They are written as text, the one escaping this function does,
 * since a tag between fences is code to show and never markup to build. A
 * fence nothing closes runs to the end of the text, as CommonMark has it.
 * Inline code, a single backtick pair, is not read: its words stay in the
 * prose with their backticks.
 *
 * The caller must check `containsPotentialXSS` first and sanitise instead of
 * trusting the result: outside a fence this function does no escaping of
 * its own.
 */
export function markdownToHtml(markdown: string): string {
  const processed: string[] = [];
  let inList = false;
  let fence: { mark: string; lines: string[] } | null = null;

  const closeList = () => {
    if (inList) {
      processed.push('</ul>');
      inList = false;
    }
  };
  const closeFence = () => {
    if (fence) {
      processed.push(`<pre class="markdown-code"><code>${asText(fence.lines.join('\n'))}</code></pre>`);
      fence = null;
    }
  };

  for (const written of markdown.split('\n')) {
    if (fence) {
      if (closesFence(written, fence.mark)) {
        closeFence();
      } else {
        fence.lines.push(written);
      }
      continue;
    }
    const opened = FENCE_OPEN.exec(written);
    if (opened) {
      closeList();
      fence = { mark: opened[1], lines: [] };
      continue;
    }
    const line = markedLine(written);
    if (line.trim().startsWith('- ')) {
      if (!inList) {
        processed.push('<ul class="markdown-list">');
        inList = true;
      }
      processed.push(`<li>${line.trim().substring(2)}</li>`);
    } else {
      closeList();
      if (HEADING_LINE.test(line)) {
        processed.push(line);
      } else if (line.trim()) {
        processed.push(`<p>${line}</p>`);
      }
    }
  }

  closeList();
  closeFence();

  return processed.join('');
}

/**
 * A tag's attributes as the HTML tokenizer reads them: a quote opens a value only after `=`, and a
 * value quoted but never closed runs to the end of the input.
 */
const TAG_ATTRIBUTES = String.raw`(?:[\t\n\f\r /]|[^\t\n\f\r />][^\t\n\f\r />=]*(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:"[^"]*(?:"|$)|'[^']*(?:'|$)|[^\t\n\f\r >]*))?)*`;

/**
 * One piece of markup, split the way the HTML tokenizer splits the body of a page.
 *
 * In order: a comment, ended where the tokenizer ends one (`-->`, `--!>`, or at once by `<!-->` and
 * `<!--->`); a bogus comment (`<!`, `<?`, or `</` before anything but a letter), ended at its first
 * `>`; a raw-text or RCDATA element (script, style, xmp, iframe, noembed, noframes, noscript,
 * textarea, title) with all its words up to its own end tag, in any case; `<plaintext>` with the rest
 * of the input; or a tag, named in `closing` and `name`, with its `attributes` whole and `end` holding
 * its closing `>`. A tag the input ends inside has an empty `end`, as the tokenizer drops it.
 * Anything else, text among it, is left between tokens. SVG, MathML and a select's own insertion
 * rules are not followed.
 */
const MARKUP_TOKEN = new RegExp(
  [
    String.raw`<!--(?:-?>|[\s\S]*?(?:--!?>|$))`,
    String.raw`<(?:[!?]|\/(?![a-z>]))[^>]*>?`,
    String.raw`<(?<rawText>script|style|xmp|iframe|noembed|noframes|noscript|textarea|title)(?=[\t\n\f\r />]|$)${TAG_ATTRIBUTES}>?[\s\S]*?(?=<\/\k<rawText>[\t\n\f\r />]|$)`,
    String.raw`<plaintext(?=[\t\n\f\r />]|$)[\s\S]*`,
    String.raw`<(?<closing>\/?)(?<name>[a-z][^\t\n\f\r />]*)(?<attributes>${TAG_ATTRIBUTES})(?<end>>?)`,
  ].join('|'),
  'gi'
);

/** The groups MARKUP_TOKEN names; a group the token did not reach is undefined. */
type MarkupGroups = Partial<Record<'closing' | 'name' | 'attributes' | 'end', string>>;

/** A heading's start or end tag: the letter of its name as written, its level and its attributes. */
interface HeadingTag {
  readonly closing: boolean;
  readonly letter: string;
  readonly level: number;
  readonly attributes: string;
}

/** The heading tag a token of MARKUP_TOKEN is, from its groups, or null for any other token. */
function headingTag(groups: MarkupGroups | undefined): HeadingTag | null {
  const name = groups?.name;
  if (name === undefined || groups?.end !== '>' || !/^h[1-6]$/i.test(name)) {
    return null;
  }
  return { closing: groups.closing === '/', letter: name[0], level: Number(name[1]), attributes: groups.attributes ?? '' };
}

/**
 * Moves the headings in model-written HTML under a heading of level `parent`, so they sit inside
 * the outline of the card that shows them instead of beside its title.
 *
 * The first heading becomes h(parent + 1). Each later one keeps its step down from the shallowest
 * level the text uses, but lands no more than one level under the heading before it, and none goes
 * past h6. A closing tag takes the level of the heading it closes. Only the tag's name changes: its
 * attributes stay, the `markdown-hN` class among them, so a markdown heading keeps the class of the
 * level it was written at.
 *
 * Runs on the final string of either render path, markdownToHtml's or the sanitiser's, which keeps
 * h1 to h6 from raw markup. It reads the markup token by token (MARKUP_TOKEN), so only a tag the
 * parser makes a heading is held. A heading written as text, a markdown `#` in inline code, a tag
 * escaped inside a code block, and one inside a comment, a quoted attribute value or the words of a
 * textarea or title, stay as written.
 */
export function holdHeadingsUnder(html: string, parent: number): string {
  const written = Array.from(html.matchAll(MARKUP_TOKEN), ({ groups }) => headingTag(groups))
    .flatMap(tag => (tag && !tag.closing ? [tag.level] : []));
  if (written.length === 0) {
    return html;
  }
  const shallowest = Math.min(...written);
  const open: number[] = [];
  let previous: number | null = null;
  return html.replace(MARKUP_TOKEN, (token: string, ...parts: unknown[]) => {
    const tag = headingTag(parts.at(-1) as MarkupGroups);
    if (tag === null) {
      return token;
    }
    if (tag.closing) {
      const closed = open.pop();
      return closed === undefined ? token : `</${tag.letter}${closed}${tag.attributes}>`;
    }
    const step = parent + 1 + tag.level - shallowest;
    const held = Math.min(previous === null ? parent + 1 : Math.min(step, previous + 1), 6);
    previous = held;
    open.push(held);
    return `<${tag.letter}${held}${tag.attributes}>`;
  });
}
