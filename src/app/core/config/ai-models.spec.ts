import {
  TEXT_MODELS,
  VISION_MODELS,
  OPENAI_MODELS,
  CLAUDE_MODELS,
  DEFAULT_TEXT_MODEL,
  DEFAULT_VISION_MODEL,
  DEFAULT_OPENAI_MODEL,
  DEFAULT_CLAUDE_MODEL,
  AIModelOption,
  acceptsSampling,
} from './ai-models';
import { modelIdReplacements } from './ai-model-migrations';

describe('AI model catalog', () => {
  const lists: { name: string; models: AIModelOption[]; fallback: string }[] = [
    { name: 'TEXT_MODELS', models: TEXT_MODELS, fallback: DEFAULT_TEXT_MODEL },
    { name: 'VISION_MODELS', models: VISION_MODELS, fallback: DEFAULT_VISION_MODEL },
    { name: 'OPENAI_MODELS', models: OPENAI_MODELS, fallback: DEFAULT_OPENAI_MODEL },
    { name: 'CLAUDE_MODELS', models: CLAUDE_MODELS, fallback: DEFAULT_CLAUDE_MODEL },
  ];

  const everyCatalogId = lists.flatMap(list => list.models.map(model => model.id));

  for (const { name, models, fallback } of lists) {
    describe(name, () => {
      it('offers the model it falls back to', () => {
        expect(models.map(model => model.id)).toContain(fallback);
      });

      it('names each model once', () => {
        const ids = models.map(model => model.id);
        expect(new Set(ids).size).toBe(ids.length);
      });

      it('recommends exactly one model', () => {
        const recommended = models.filter(model => model.name.includes('(Recommended)'));
        expect(recommended.length).toBe(1);
      });
    });
  }

  describe('against the replacement map', () => {
    it('never defaults to a model the migration moves away from', () => {
      const replacements = modelIdReplacements();
      for (const { fallback } of lists) {
        expect(replacements[fallback]).toBeUndefined();
      }
    });

    it('only replaces a model with one the catalog offers', () => {
      for (const replacement of Object.values(modelIdReplacements())) {
        expect(everyCatalogId).toContain(replacement);
      }
    });
  });

  describe('acceptsSampling', () => {
    it('answers false for an id the catalog does not carry', () => {
      expect(acceptsSampling('claude-opus-9')).toBeFalse();
      expect(acceptsSampling('')).toBeFalse();
    });

    it('answers true for every Gemini and Gemma model', () => {
      for (const { id } of [...TEXT_MODELS, ...VISION_MODELS]) {
        expect(acceptsSampling(id)).withContext(id).toBeTrue();
      }
    });

    it('answers false for every OpenAI model, none of them proven to accept sampling', () => {
      for (const { id } of OPENAI_MODELS) {
        expect(acceptsSampling(id)).withContext(id).toBeFalse();
      }
    });

    it('answers false for every Claude model not flagged as accepting sampling', () => {
      const unflagged = CLAUDE_MODELS.filter(model => !model.acceptsSampling);

      expect(unflagged).not.toEqual([]);
      for (const { id } of unflagged) {
        expect(acceptsSampling(id)).withContext(id).toBeFalse();
      }
    });

    it('offers the current Sonnet without a sampling flag', () => {
      const sonnet = CLAUDE_MODELS.find(model => model.id === 'claude-sonnet-5-5');

      expect(sonnet).toBeDefined();
      expect(sonnet?.name).toBe('Claude Sonnet 5.5');
      expect(sonnet?.acceptsSampling).toBeUndefined();
      expect(acceptsSampling('claude-sonnet-5-5')).toBeFalse();
    });

    it('flags only claude-haiku-4-5 as accepting sampling in CLAUDE_MODELS', () => {
      const flagged = CLAUDE_MODELS.filter(model => model.acceptsSampling).map(model => model.id);

      expect(flagged).toEqual(['claude-haiku-4-5']);
    });

    it('leaves the Claude default on the rejecting side, which the transport must handle', () => {
      expect(acceptsSampling(DEFAULT_CLAUDE_MODEL)).toBeFalse();
    });
  });

  it('never defaults to a Gemma model', () => {
    for (const { fallback } of lists) {
      expect(fallback).not.toContain('gemma');
    }
  });
});
