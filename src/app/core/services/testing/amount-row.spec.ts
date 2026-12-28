import { amountRow, expectFieldLabelWhole, fieldOfControl, readAmountRow, readLabel } from './index';

describe('amountRow', () => {
  let host: HTMLElement;

  /** A row of two stand-in fields, each a `mat-form-field` with a control and a floating label. */
  function build(rowCss: string, fieldCss: [string, string], words: [string, string] = ['Target amount', 'Currency']): void {
    host.innerHTML = `
      <div class="row" style="${rowCss}">
        <mat-form-field style="display: block; block-size: 56px; ${fieldCss[0]}">
          <label class="mdc-floating-label" style="display: block; overflow: hidden; white-space: nowrap;">${words[0]}</label>
          <input formcontrolname="targetAmount">
        </mat-form-field>
        <mat-form-field style="display: block; block-size: 56px; ${fieldCss[1]}">
          <label class="mdc-floating-label" style="display: block; overflow: hidden; white-space: nowrap;">${words[1]}</label>
          <input formcontrolname="currency">
        </mat-form-field>
      </div>`;
  }

  const first = () => fieldOfControl(() => host, 'targetAmount');
  const second = () => fieldOfControl(() => host, 'currency');
  const reading = () =>
    amountRow({ field: first(), key: 'goal.targetAmount' }, { field: second(), key: 'settings.currency' });

  beforeEach(() => {
    host = document.createElement('div');
    host.style.cssText = 'inline-size: 320px; font: 16px Verdana, sans-serif;';
    document.body.append(host);
  });

  afterEach(() => host.remove());

  it('finds a field by its control, each time it is asked, and answers null where there is none', () => {
    const find = first();
    expect(find()).withContext('before the row is drawn').toBeNull();
    build('display: block;', ['', '']);
    expect(find()?.tagName).toBe('MAT-FORM-FIELD');
    expect(fieldOfControl(() => host, 'nothing')()).toBeNull();
  });

  it('reads two fields one under the other as stacked, the first as wide as the row', () => {
    build('display: block;', ['', '']);
    const boxes = readAmountRow(first()(), second()());
    expect(boxes?.secondBelowFirstPx).toBe(0);
    expect(boxes?.topsApartPx).toBe(56);
    expect(boxes?.firstWidthPx).toBe(boxes?.rowWidthPx);
    reading().expectStacked('en', 'stacked');
  });

  it('reads two fields on one line as side by side, their tops together and the second not below the first', () => {
    build('display: flex; gap: 8px;', ['flex: 1;', 'flex: 1;']);
    const boxes = readAmountRow(first()(), second()());
    expect(boxes?.topsApartPx).toBe(0);
    expect(boxes?.secondBelowFirstPx).withContext('the reading a stacked row would fail on').toBe(-56);
    expect(boxes?.firstWidthPx).toBeLessThan(boxes!.rowWidthPx);
    reading().expectSideBySide('en', 'side by side');
  });

  it('reads a stacked row whose first field does not fill it by the two widths', () => {
    build('display: block;', ['inline-size: 200px;', '']);
    const boxes = readAmountRow(first()(), second()());
    expect(boxes?.firstWidthPx).toBe(200);
    expect(boxes?.rowWidthPx).toBe(320);
  });

  it('answers no boxes where a field is missing', () => {
    expect(readAmountRow(null, null)).toBeNull();
    build('display: block;', ['', '']);
    expect(readAmountRow(first()(), null)).toBeNull();
  });

  it("reads a label's words against its box, so a cut label is wider than the box it stands in", () => {
    build('display: flex;', ['inline-size: 40px;', 'flex: 1;']);
    const cut = readLabel(first()());
    const whole = readLabel(second()());
    expect(cut?.words).toBe('Target amount');
    expect(cut!.wordsPx).withContext('the cut label').toBeGreaterThan(cut!.boxPx);
    expect(whole!.wordsPx).withContext('the whole label').toBeLessThanOrEqual(whole!.boxPx);
    expect(readLabel(null)).toBeNull();
    expectFieldLabelWhole(second()(), 'settings.currency', 'en', 'the whole label');
  });

  it("holds a label to its own catalog's words: ja's label under ja, each label whole", () => {
    build('display: block;', ['', ''], ['目標金額', '通貨']);
    expect(readLabel(first()())?.words).toBe('目標金額');
    reading().expectLabelsWhole('ja', 'ja');
  });
});
