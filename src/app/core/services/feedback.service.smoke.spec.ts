import { TestBed } from '@angular/core/testing';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  collection,
  deleteDoc,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  Firestore
} from '@angular/fire/firestore';
import { FeedbackService } from './feedback.service';
import { FirestoreService } from './firestore.service';
import { AuthService } from './auth.service';
import { TranslationService } from './translation.service';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
silenceFirebaseWarnings();

describe('FeedbackService delete (emulator smoke test)', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let uid: string;
  let service: FeedbackService;

  let strangerApp: FirebaseApp;
  let strangerFirestore: Firestore;

  beforeAll(async () => {
    app = initializeApp(
      { apiKey: 'fake-api-key', projectId: 'demo-home-account' },
      `feedback-smoke-${Date.now()}`
    );
    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;

    strangerApp = initializeApp(
      { apiKey: 'fake-api-key', projectId: 'demo-home-account' },
      `feedback-smoke-stranger-${Date.now()}`
    );
    const strangerAuth = getAuth(strangerApp);
    connectAuthEmulator(strangerAuth, AUTH_URL, { disableWarnings: true });
    strangerFirestore = getFirestore(strangerApp);
    connectFirestoreEmulator(strangerFirestore, FIRESTORE_HOST, FIRESTORE_PORT);
    await signInAnonymously(strangerAuth);
  });

  afterAll(async () => {
    await deleteApp(app).catch(() => undefined);
    await deleteApp(strangerApp).catch(() => undefined);
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        FeedbackService,
        FirestoreService,
        { provide: Firestore, useValue: firestore },
        { provide: AuthService, useValue: { userId: () => uid } },
        { provide: TranslationService, useValue: { currentLocale: () => 'en' } }
      ]
    });
    service = TestBed.inject(FeedbackService);
  });

  async function storedIds(): Promise<string[]> {
    const snapshot = await getDocs(collection(firestore, `users/${uid}/feedback`));
    return snapshot.docs.map(entry => entry.id);
  }

  it('lets the owner delete one entry and leaves the rest', async () => {
    const keep = await service.add('idea', 'a widget would be nice');
    const remove = await service.add('bug', 'the chart is upside down');

    expect(await storedIds()).toContain(remove);

    await service.delete(remove);

    const remaining = await storedIds();
    expect(remaining).not.toContain(remove);
    expect(remaining).toContain(keep);
  });

  it('refuses a delete from another signed-in account', async () => {
    const id = await service.add('other', 'mine, not yours');

    await expectAsync(
      deleteDoc(doc(strangerFirestore, `users/${uid}/feedback/${id}`))
    ).toBeRejected();

    expect(await storedIds()).toContain(id);
  });

  it('still refuses an update from the owner', async () => {
    const id = await service.add('bug', 'the original wording');

    await expectAsync(
      updateDoc(doc(firestore, `users/${uid}/feedback/${id}`), { message: 'rewritten' })
    ).toBeRejected();
  });

  it('refuses a create that a stranger addresses to this account', async () => {
    await expectAsync(
      setDoc(doc(strangerFirestore, `users/${uid}/feedback/planted`), {
        userId: uid,
        category: 'bug',
        message: 'planted',
        appVersion: '0.0.0',
        platform: 'web',
        locale: 'en'
      })
    ).toBeRejected();
  });
});
