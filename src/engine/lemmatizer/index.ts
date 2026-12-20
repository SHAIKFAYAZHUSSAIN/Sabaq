import { stripPossessive } from '../tokenizer/index';

export const IRREGULAR_LEMMAS: Record<string, string[]> = {
  // Verbs
  am: ['be'], is: ['be'], are: ['be'], was: ['be'], were: ['be'], been: ['be'], being: ['be'],
  went: ['go'], gone: ['go'], goes: ['go'], going: ['go'],
  ran: ['run'], running: ['run'], runs: ['run'],
  saw: ['see'], seen: ['see'], seeing: ['see'],
  took: ['take'], taken: ['take'], taking: ['take'],
  gave: ['give'], given: ['give'], giving: ['give'],
  made: ['make'], making: ['make'],
  came: ['come'], coming: ['come'],
  knew: ['know'], known: ['know'],
  thought: ['think'],
  bought: ['buy'],
  brought: ['bring'],
  caught: ['catch'],
  taught: ['teach'],
  fought: ['fight'],
  sought: ['seek'],
  found: ['find'],
  told: ['tell'],
  sold: ['sell'],
  held: ['hold'],
  kept: ['keep'],
  left: ['leave'],
  lost: ['lose'],
  meant: ['mean'],
  met: ['meet'],
  paid: ['pay'],
  read: ['read'],
  said: ['say'],
  sent: ['send'],
  set: ['set'],
  sat: ['sit'],
  slept: ['sleep'],
  spent: ['spend'],
  stood: ['stand'],
  understood: ['understand'],
  won: ['win'],
  wrote: ['write'], written: ['write'],
  broke: ['break'], broken: ['break'],
  chose: ['choose'], chosen: ['choose'],
  drove: ['drive'], driven: ['drive'],
  ate: ['eat'], eaten: ['eat'],
  fell: ['fall'], fallen: ['fall'],
  flew: ['fly'], flown: ['fly'],
  forgot: ['forget'], forgotten: ['forget'],
  got: ['get'], gotten: ['get'],
  grew: ['grow'], grown: ['grow'],
  hid: ['hide'], hidden: ['hide'],
  spoke: ['speak'], spoken: ['speak'],
  stole: ['steal'], stolen: ['steal'],
  swam: ['swim'], swum: ['swim'],
  threw: ['throw'], thrown: ['throw'],
  wore: ['wear'], worn: ['wear'],
  began: ['begin'], begun: ['begin'],
  drank: ['drink'], drunk: ['drink'],
  sang: ['sing'], sung: ['sing'],
  rang: ['ring'], rung: ['ring'],
  sank: ['sink'], sunk: ['sink'],
  shook: ['shake'], shaken: ['shake'],
  struck: ['strike'], stricken: ['strike'],
  tore: ['tear'], torn: ['tear'],
  woke: ['wake'], woken: ['wake'],
  drew: ['draw'], drawn: ['draw'],
  led: ['lead'],
  fed: ['feed'],
  fled: ['flee'],
  bent: ['bend'],
  lent: ['lend'],
  dealt: ['deal'],
  felt: ['feel'],
  built: ['build'],
  burnt: ['burn'], burned: ['burn'],
  learnt: ['learn'], learned: ['learn'],
  spilt: ['spill'], spilled: ['spill'],
  spelt: ['spell'], spelled: ['spell'],
  dreamt: ['dream'], dreamed: ['dream'],
  bore: ['bear'], borne: ['bear'], born: ['bear'],
  swore: ['swear'], sworn: ['swear'],
  cut: ['cut'], put: ['put'], hit: ['hit'], hurt: ['hurt'], let: ['let'],
  shut: ['shut'], quit: ['quit'], split: ['split'], cost: ['cost'], cast: ['cast'],
  broadcast: ['broadcast'], shed: ['shed'], spread: ['spread'],
  hung: ['hang'], dug: ['dig'], clung: ['cling'], flung: ['fling'], stung: ['sting'],
  // Nouns
  children: ['child'],
  men: ['man'],
  women: ['woman'],
  people: ['person'],
  mice: ['mouse'],
  lice: ['louse'],
  teeth: ['tooth'],
  feet: ['foot'],
  geese: ['goose'],
  oxen: ['ox'],
  lives: ['life'],
  wives: ['wife'],
  knives: ['knife'],
  leaves: ['leaf', 'leave'],
  wolves: ['wolf'],
  halves: ['half'],
  selves: ['self'],
  calves: ['calf'],
  loaves: ['loaf'],
  thieves: ['thief'],
  criteria: ['criterion'],
  phenomena: ['phenomenon'],
  analyses: ['analysis'],
  crises: ['crisis'],
  theses: ['thesis'],
  hypotheses: ['hypothesis'],
  diagnoses: ['diagnosis'],
  indices: ['index'],
  appendices: ['appendix'],
  matrices: ['matrix'],
  data: ['datum', 'data'],
  media: ['medium', 'media'],
  foci: ['focus'],
  radii: ['radius'],
  // Adjectives / Adverbs
  better: ['good', 'well'],
  best: ['good', 'well'],
  worse: ['bad', 'badly'],
  worst: ['bad', 'badly'],
  farther: ['far'],
  further: ['far'],
  farthest: ['far'],
  furthest: ['far'],
  less: ['little'],
  least: ['little'],
  more: ['much', 'many'],
  most: ['much', 'many'],
};

/**
 * Return ordered candidate lemmas for an English surface word.
 * The caller should check which candidates exist in the dictionary.
 */
export function getCandidateLemmas(word: string): string[] {
  const clean = stripPossessive(word.toLowerCase().trim());
  if (!clean) return [];

  const candidates: string[] = [clean];
  const push = (w: string) => {
    if (w && w.length >= 2 && !candidates.includes(w)) {
      candidates.push(w);
    }
  };

  if (IRREGULAR_LEMMAS[clean]) {
    for (const l of IRREGULAR_LEMMAS[clean]) push(l);
  }

  // -ies -> -y (cities -> city, tries -> try)
  if (clean.endsWith('ies') && clean.length > 4) {
    push(clean.slice(0, -3) + 'y');
  }
  // -ied -> -y (studied -> study)
  if (clean.endsWith('ied') && clean.length > 4) {
    push(clean.slice(0, -3) + 'y');
  }
  // -ier -> -y (easier -> easy)
  if (clean.endsWith('ier') && clean.length > 4) {
    push(clean.slice(0, -3) + 'y');
  }
  // -iest -> -y (easiest -> easy)
  if (clean.endsWith('iest') && clean.length > 5) {
    push(clean.slice(0, -4) + 'y');
  }
  // -ves -> -f / -fe
  if (clean.endsWith('ves') && clean.length > 4) {
    push(clean.slice(0, -3) + 'f');
    push(clean.slice(0, -3) + 'fe');
  }
  // -es -> '' (boxes -> box, watches -> watch, goes -> go)
  if (clean.endsWith('es') && clean.length > 3) {
    if (/(s|x|z|ch|sh|o)es$/.test(clean)) {
      push(clean.slice(0, -2));
    }
    push(clean.slice(0, -1));
  }
  // -s -> '' (runs -> run, banks -> bank)
  if (clean.endsWith('s') && !clean.endsWith('ss') && clean.length > 2) {
    push(clean.slice(0, -1));
  }
  // -ing -> '', 'e', undouble consonant (running -> run, making -> make, depositing -> deposit)
  if (clean.endsWith('ing') && clean.length > 4) {
    const stem = clean.slice(0, -3);
    push(stem);
    push(stem + 'e');
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      push(stem.slice(0, -1));
    }
    if (stem.endsWith('y') && stem.length === 2) {
      push(stem.slice(0, -1) + 'ie'); // lying -> lie, dying -> die
    }
  }
  // -ed -> '', 'd', undouble consonant (deposited -> deposit, moved -> move, stopped -> stop)
  if (clean.endsWith('ed') && clean.length > 3) {
    const stem = clean.slice(0, -2);
    push(clean.slice(0, -1)); // baked -> bake
    push(stem); // walked -> walk
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      push(stem.slice(0, -1)); // stopped -> stop
    }
  }
  // -er / -est comparative & superlative
  if (clean.endsWith('er') && clean.length > 4) {
    const stem = clean.slice(0, -2);
    push(stem);
    push(stem + 'e');
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      push(stem.slice(0, -1));
    }
  }
  if (clean.endsWith('est') && clean.length > 5) {
    const stem = clean.slice(0, -3);
    push(stem);
    push(stem + 'e');
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      push(stem.slice(0, -1));
    }
  }
  // -ly -> '' (reluctantly -> reluctant)
  if (clean.endsWith('ly') && clean.length > 4) {
    const stem = clean.slice(0, -2);
    push(stem);
    if (clean.endsWith('ily')) {
      push(clean.slice(0, -3) + 'y'); // happily -> happy
    }
    if (clean.endsWith('ally')) {
      push(clean.slice(0, -4) + 'al'); // basically -> basic
      push(clean.slice(0, -4));
    }
  }

  return candidates;
}

/** Match the capitalization style of the original surface word. */
export function matchCapitalization(source: string, target: string): string {
  if (!source || !target) return target;
  if (source === source.toUpperCase() && source.length > 1) {
    return target.toUpperCase();
  }
  if (source[0] === source[0].toUpperCase() && source[0] !== source[0].toLowerCase()) {
    return target[0].toUpperCase() + target.slice(1);
  }
  return target;
}

/** Inflect a base replacement word to roughly match the original surface word form. */
export function alignInflection(original: string, replacement: string): string {
  if (!original || !replacement || replacement.includes(' ')) {
    return matchCapitalization(original, replacement);
  }
  const orig = original.toLowerCase();
  let rep = replacement.toLowerCase();

  // Plural/3rd-person -s
  if (orig.endsWith('s') && !orig.endsWith('ss') && !rep.endsWith('s') && orig.length > 3) {
    if (/(s|x|z|ch|sh)$/.test(rep)) rep += 'es';
    else if (/[^aeiou]y$/.test(rep)) rep = rep.slice(0, -1) + 'ies';
    else rep += 's';
  }
  // Past tense -ed
  else if (orig.endsWith('ed') && !rep.endsWith('ed') && orig.length > 3) {
    if (rep.endsWith('e')) rep += 'd';
    else if (/[^aeiou]y$/.test(rep)) rep = rep.slice(0, -1) + 'ied';
    else rep += 'ed';
  }
  // Progressive -ing
  else if (orig.endsWith('ing') && !rep.endsWith('ing') && orig.length > 4) {
    if (rep.endsWith('e') && !rep.endsWith('ee')) rep = rep.slice(0, -1) + 'ing';
    else rep += 'ing';
  }
  // Adverb -ly
  else if (orig.endsWith('ly') && !rep.endsWith('ly') && orig.length > 4) {
    if (rep.endsWith('y')) rep = rep.slice(0, -1) + 'ily';
    else rep += 'ly';
  }

  return matchCapitalization(original, rep);
}
