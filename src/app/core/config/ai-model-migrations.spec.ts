import {
  AI_PREFERENCES_SCHEMA_VERSION,
  migrateModelPreferences,
  VersionedModelPreferences,
} from './ai-model-migrations';
import { DEFAULT_TEXT_MODEL } from './ai-models';

/** The id that was the default for both text and vision until it was shut
 * down upstream, so it is the value most stored blobs actually hold. */
const RETIRED_DEFAULT = 'gemini-3.1-flash-lite-preview';

describe('migrateModelPreferences', () => {
  describe('a blob from before the stamp existed', () => {
    it('moves the retired default forward in both Gemini fields', () => {
      const { prefs, changed } = migrateModelPreferences({
        textModel: RETIRED_DEFAULT,
        visionModel: RETIRED_DEFAULT,
      });

      expect(prefs.textModel).toBe(DEFAULT_TEXT_MODEL);
      expect(prefs.visionModel).toBe(DEFAULT_TEXT_MODEL);
      expect(prefs.schemaVersion).toBe(AI_PREFERENCES_SCHEMA_VERSION);
      expect(changed).toBeTrue();
    });

    it('moves a model dropped from the catalog onto its successor', () => {
      const { prefs } = migrateModelPreferences({ textModel: 'gemini-3.1-pro-preview' });

      expect(prefs.textModel).toBe('gemini-3.7-flash');
    });

    it('reports a change for the stamp alone when no id moved', () => {
      const { prefs, changed } = migrateModelPreferences({
        textModel: DEFAULT_TEXT_MODEL,
        visionModel: DEFAULT_TEXT_MODEL,
      });

      expect(prefs.textModel).toBe(DEFAULT_TEXT_MODEL);
      expect(prefs.schemaVersion).toBe(AI_PREFERENCES_SCHEMA_VERSION);
      expect(changed).toBeTrue();
    });

    it('leaves the OpenAI and Claude ids alone', () => {
      const { prefs } = migrateModelPreferences({
        textModel: RETIRED_DEFAULT,
        openaiModel: 'gpt-5.4-mini',
        claudeModel: 'claude-sonnet-5',
      });

      expect(prefs.openaiModel).toBe('gpt-5.4-mini');
      expect(prefs.claudeModel).toBe('claude-sonnet-5');
    });

    it('walks the OpenRouter field with the others, so a fifth model field is never half-migrated', () => {
      const { prefs, changed } = migrateModelPreferences({
        openrouterModel: 'gemini-3.1-flash-lite-preview',
      });

      expect(changed).toBeTrue();
      expect(prefs.openrouterModel).toBe(DEFAULT_TEXT_MODEL);
    });

    it('does not invent the fields the blob left out', () => {
      const { prefs } = migrateModelPreferences({ textModel: RETIRED_DEFAULT });

      expect('visionModel' in prefs).toBeFalse();
      expect('openaiModel' in prefs).toBeFalse();
      expect('claudeModel' in prefs).toBeFalse();
    });

    it('carries unrelated settings through untouched', () => {
      const { prefs } = migrateModelPreferences({
        autoSync: false,
        textModel: RETIRED_DEFAULT,
      } as VersionedModelPreferences & { autoSync: boolean });

      expect(prefs.autoSync).toBeFalse();
    });
  });

  describe('a blob already at the current version', () => {
    it('keeps a superseded model the user picked back', () => {
      const stored = {
        schemaVersion: AI_PREFERENCES_SCHEMA_VERSION,
        textModel: RETIRED_DEFAULT,
        visionModel: DEFAULT_TEXT_MODEL,
      };

      const { prefs, changed } = migrateModelPreferences(stored);

      expect(prefs.textModel).toBe(RETIRED_DEFAULT);
      expect(changed).toBeFalse();
    });

    it('returns the blob it was given rather than a copy', () => {
      const stored = { schemaVersion: AI_PREFERENCES_SCHEMA_VERSION, textModel: DEFAULT_TEXT_MODEL };

      expect(migrateModelPreferences(stored).prefs).toBe(stored);
    });
  });

  it('stamps an empty blob rather than throwing', () => {
    const { prefs, changed } = migrateModelPreferences({});

    expect(prefs.schemaVersion)
      .withContext('an empty blob, which a write that failed halfway or a hand edit leaves, stamped like any other unstamped blob')
      .toBe(AI_PREFERENCES_SCHEMA_VERSION);
    expect(changed).toBeTrue();
  });
});
