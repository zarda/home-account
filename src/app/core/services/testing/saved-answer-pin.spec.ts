import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { describeSavedAnswerPin, firstFace } from './saved-answer-pin';

interface StoredAnswer {
  id: string;
  pinned: boolean;
}

/** Two saved answers drawn as the app's lists draw them: a row, its question and a pin that turns the stored answer. */
@Component({
  imports: [MatButtonModule, MatIconModule],
  template: `
    @for (answer of answers(); track answer.id) {
      <div class="history-row">
        <span>question {{ answer.id }}</span>
        <button
          mat-icon-button
          class="history-pin"
          [attr.aria-pressed]="answer.pinned"
          [attr.aria-label]="'Pin question ' + answer.id"
          (click)="toggle(answer.id, !answer.pinned)"
        >
          <mat-icon [fontSet]="answer.pinned ? '' : 'material-icons-outlined'">push_pin</mat-icon>
        </button>
      </div>
    }
  `,
})
class PinRowsHost {
  readonly answers = signal<StoredAnswer[]>([]);
  toggle: (id: string, pinned: boolean) => void = () => undefined;
}

describe('describeSavedAnswerPin', () => {
  let fixture: ComponentFixture<PinRowsHost>;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [PinRowsHost] });
    fixture = TestBed.createComponent(PinRowsHost);
    document.body.append(fixture.nativeElement);
  });

  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  describeSavedAnswerPin(() => {
    const host = fixture.componentInstance;
    const togglePin = jasmine.createSpy('togglePin').and.callFake((id: string, pinned: boolean) => {
      host.answers.update(list => list.map(each => (each.id === id ? { ...each, pinned } : each)));
    });
    host.toggle = togglePin;
    host.answers.set([
      { id: 'a-1', pinned: true },
      { id: 'a-2', pinned: false },
    ]);
    fixture.detectChanges();
    return { root: () => fixture.nativeElement, render: () => fixture.detectChanges(), togglePin };
  });

  it('reads the first face of a family list, without its quotes', () => {
    const probe = document.createElement('span');
    probe.style.fontFamily = '"Material Icons Outlined", sans-serif';
    document.body.append(probe);
    try {
      expect(firstFace(probe)).toBe('Material Icons Outlined');
    } finally {
      probe.remove();
    }
  });
});
