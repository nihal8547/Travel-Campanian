import { describe, expect, it } from 'vitest';
import { splitSuggestions } from './suggestions.ts';

describe('splitSuggestions', () => {
  it('pulls options out of the reply', () => {
    const r = splitSuggestions('Great! What kind of weekend? 😊\n[[options: Culture | Outdoor | Food & cafes | culture]]');
    expect(r.text).toBe('Great! What kind of weekend? 😊');
    expect(r.suggestions).toEqual(['Culture', 'Outdoor', 'Food & cafes']);
  });
  it('leaves normal text alone', () => {
    expect(splitSuggestions('Souq Waqif opens at 4 PM.')).toEqual({ text: 'Souq Waqif opens at 4 PM.', suggestions: [] });
  });
});
