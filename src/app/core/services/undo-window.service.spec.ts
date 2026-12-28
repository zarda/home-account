import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { User, UserPreferences } from '../../models';
import { AuthService } from './auth.service';
import { UndoWindowService } from './undo-window.service';

describe('UndoWindowService', () => {
  let currentUser: ReturnType<typeof signal<User | null>>;
  let service: UndoWindowService;

  const userWith = (id: string, preferences: Partial<UserPreferences>): User => ({ id, preferences }) as User;

  beforeEach(() => {
    currentUser = signal<User | null>(userWith('user-1', { undoWindowSeconds: 30 }));
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { currentUser } }],
    });
    service = TestBed.inject(UndoWindowService);
  });

  it("answers the account's length while nothing is picked, the default for an account that chose none, and 0 for a window turned off", () => {
    expect(service.windowMs()).withContext('thirty seconds chosen').toBe(30_000);

    currentUser.set(userWith('user-1', {}));
    expect(service.windowMs()).withContext('none chosen').toBe(10_000);

    currentUser.set(userWith('user-1', { undoWindowSeconds: 0 }));
    expect(service.windowMs()).withContext('turned off').toBe(0);

    currentUser.set(null);
    expect(service.windowMs()).withContext('no profile').toBe(10_000);
  });

  it('answers a length from the moment it is picked, before the profile has taken it, and leaves the profile as it was', () => {
    service.hold(120);

    expect(service.windowMs()).toBe(120_000);
    expect(currentUser()?.preferences.undoWindowSeconds).withContext("the profile's own length").toBe(30);
  });

  it('answers a window picked off from the moment it is picked', () => {
    service.hold(0);

    expect(service.windowMs()).toBe(0);
  });

  it("goes back to the account's length once a refused save has answered", () => {
    const answered = service.hold(120);

    answered();

    expect(service.windowMs()).toBe(30_000);
  });

  it('answers what the profile holds once a save that landed has answered, and follows the profile to a length changed after it', () => {
    const answered = service.hold(120);
    currentUser.set(userWith('user-1', { undoWindowSeconds: 120 }));

    answered();

    expect(service.windowMs()).toBe(120_000);

    currentUser.set(userWith('user-1', { undoWindowSeconds: 0 }));

    expect(service.windowMs()).withContext('a third length, the window turned off, which a pick still held would hide').toBe(0);
  });

  it('keeps the newer of two picks when the older one\'s save answers first, and drops it when its own answers', () => {
    const first = service.hold(120);
    const second = service.hold(0);

    first();
    expect(service.windowMs()).withContext('after the older save answered').toBe(0);

    second();
    expect(service.windowMs()).withContext('after the newer save was refused').toBe(30_000);
  });

  it('keeps the newer pick when the older answers after it has been dropped', () => {
    const first = service.hold(120);
    const second = service.hold(0);

    second();
    first();

    expect(service.windowMs()).toBe(30_000);
  });

  it('gives a pick made on one account to no other: the next account signed in reads its own length', () => {
    service.hold(120);

    currentUser.set(userWith('user-2', { undoWindowSeconds: 10 }));

    expect(service.windowMs()).toBe(10_000);
  });

  it('answers the default for a length this build does not offer, picked or stored', () => {
    service.hold(45);

    expect(service.windowMs()).toBe(10_000);
  });
});
