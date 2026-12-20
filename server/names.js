// What a person may call themselves. The filter knows English swear words and slurs, also spelled with digits or gaps.
import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from 'obscenity';

const { blacklistedTerms, whitelistedTerms } = englishDataset.build(), SURNAMES = ['dickson', 'dickinson', 'dickens', 'dickerson', 'cummings', 'cumming', 'hitchcock', 'babcock', 'lipschitz', 'cockburn'];
const rude = new RegExpMatcher({ blacklistedTerms, whitelistedTerms: [...whitelistedTerms, ...SURNAMES], ...englishRecommendedTransformers });
export const NOBODY = 'Player';

export function cleanName(v) {
  const s = (typeof v === 'string' ? v : '').slice(0, 200).replace(/[^\p{L}\p{N} _.\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16).trim();
  return !s || rude.hasMatch(s) || rude.hasMatch(s.replace(/[ _.\-]/g, '')) ? NOBODY : s;
}
