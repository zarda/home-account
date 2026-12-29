import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { expectGlyphInIconSlot, glyphToWordsGap } from './button-glyph';
import { provideNoMotion } from './no-motion';

@Component({
  imports: [MatButtonModule, MatIconModule],
  template: `
    <div [attr.dir]="dir()" style="inline-size: 320px">
      <button mat-flat-button class="lead"><mat-icon>send</mat-icon>Send it</button>
      <button mat-flat-button class="trail"><mat-icon iconPositionEnd>send</mat-icon>Send it</button>
      <button mat-flat-button class="bare">Send it</button>
    </div>
  `,
})
class GlyphHost {
  readonly dir = signal<'ltr' | 'rtl'>('ltr');
}

describe('expectGlyphInIconSlot', () => {
  let fixture: ComponentFixture<GlyphHost>;
  let host: HTMLElement;
  const button = (name: string) => host.querySelector(`button.${name}`) as HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [GlyphHost], providers: [provideNoMotion()] });
    fixture = TestBed.createComponent(GlyphHost);
    host = fixture.nativeElement;
    document.body.append(host);
    fixture.detectChanges();
  });

  afterEach(() => host.remove());

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`holds a leading glyph in its slot read ${dir}, before the words by Material's 8px on the side the reading starts from`, () => {
      fixture.componentInstance.dir.set(dir);
      fixture.detectChanges();

      expect(getComputedStyle(button('lead')).direction).toBe(dir);
      expectGlyphInIconSlot(host, button('lead'), `the leading glyph, ${dir}`);
      expect(glyphToWordsGap(button('lead'))).withContext('from the glyph to the words, px').toBeCloseTo(8, 0);
    });

    it(`reads a trailing glyph as standing after the words read ${dir}, which the slot's check would fail`, () => {
      fixture.componentInstance.dir.set(dir);
      fixture.detectChanges();

      expect(glyphToWordsGap(button('trail'))).toBeLessThan(0);
    });
  }

  it('puts the glyph on opposite sides of the words in the two directions', () => {
    const side = () => {
      const glyph = button('lead').querySelector('mat-icon')!.getBoundingClientRect();
      const label = button('lead').querySelector('.mdc-button__label')!.getBoundingClientRect();
      return glyph.left < label.left ? 'left' : 'right';
    };
    expect(side()).withContext('left to right').toBe('left');
    fixture.componentInstance.dir.set('rtl');
    fixture.detectChanges();
    expect(side()).withContext('right to left').toBe('right');
  });

  it('answers no gap for a button with no glyph', () => {
    expect(glyphToWordsGap(button('bare'))).toBeNull();
  });
});
