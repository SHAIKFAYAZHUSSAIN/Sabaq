import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SabaqEngine } from '../../src/engine/index';

const ROOT = process.cwd();
const nodeLoader = async (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

interface EvalCase {
  category: 'wsd' | 'phrase' | 'literal_counter' | 'edge';
  word: string;
  sentence: string;
  expectedPos?: string;
  expectedKeywords?: string[];
  expectedPhrase?: string;
  expectLiteral?: boolean;
  expectUnknown?: boolean;
}

const EVAL_CASES: EvalCase[] = [
  // --- Ambiguous words: 30 words x 2-4 senses each ---
  // bank
  { category: 'wsd', word: 'bank', sentence: 'He went to the bank to deposit money.', expectedPos: 'noun', expectedKeywords: ['financial', 'money', 'institution', 'deposit', 'fund'] },
  { category: 'wsd', word: 'bank', sentence: 'He sat on the bank of the river.', expectedPos: 'noun', expectedKeywords: ['sloping', 'land', 'water', 'river', 'stream', 'shore'] },
  { category: 'phrase', word: 'bank', sentence: 'You can bank on me to help finish this.', expectedPhrase: 'bank on' },
  // run
  { category: 'wsd', word: 'run', sentence: 'He runs every morning in the park for exercise.', expectedPos: 'verb', expectedKeywords: ['fast', 'foot', 'move', 'legs', 'speed', 'sport'] },
  { category: 'wsd', word: 'run', sentence: 'He runs a large software company in Berlin.', expectedPos: 'verb', expectedKeywords: ['manage', 'direct', 'operate', 'business', 'charge', 'lead'] },
  { category: 'wsd', word: 'run', sentence: 'The river runs through the center of the city.', expectedPos: 'verb', expectedKeywords: ['flow', 'extend', 'stretch', 'move', 'water', 'lead'] },
  { category: 'wsd', word: 'run', sentence: 'The computer program runs successfully on Linux.', expectedPos: 'verb', expectedKeywords: ['operate', 'execute', 'function', 'work', 'perform', 'carry out'] },
  // light
  { category: 'wsd', word: 'light', sentence: 'She wore a light jacket for the cool breeze.', expectedPos: 'adjective', expectedKeywords: ['weight', 'heavy', 'thin', 'little', 'warm', 'not'] },
  { category: 'wsd', word: 'light', sentence: 'Please turn off the light before going to sleep.', expectedPos: 'noun', expectedKeywords: ['illumination', 'electromagnetic', 'lamp', 'bright', 'visible', 'radiation', 'source', 'device'] },
  { category: 'wsd', word: 'light', sentence: 'The cardboard box is light enough to carry easily.', expectedPos: 'adjective', expectedKeywords: ['weight', 'little', 'heavy', 'small', 'lift'] },
  // charge
  { category: 'wsd', word: 'charge', sentence: 'The phone battery lost its charge overnight.', expectedPos: 'noun', expectedKeywords: ['electric', 'electricity', 'power', 'energy', 'quantity', 'stored'] },
  { category: 'wsd', word: 'charge', sentence: 'The lawyer will charge a fee for the consultation.', expectedPos: 'verb', expectedKeywords: ['price', 'fee', 'demand', 'payment', 'ask', 'pay', 'bill'] },
  { category: 'wsd', word: 'charge', sentence: 'The police filed a formal criminal charge against him.', expectedPos: 'noun', expectedKeywords: ['accusation', 'assertion', 'wrong', 'blame', 'crime', 'indictment', 'offense'] },
  // match
  { category: 'wsd', word: 'match', sentence: 'He struck a match to light the candle.', expectedPos: 'noun', expectedKeywords: ['lighter', 'wood', 'ignite', 'fire', 'stick', 'flame'] },
  { category: 'wsd', word: 'match', sentence: 'The football match ended in a thrilling draw.', expectedPos: 'noun', expectedKeywords: ['contest', 'game', 'sport', 'competing', 'team'] },
  // bat
  { category: 'wsd', word: 'bat', sentence: 'A bat flew out of the dark cave at dusk.', expectedPos: 'noun', expectedKeywords: ['mammal', 'nocturnal', 'wing', 'fly', 'animal'] },
  { category: 'wsd', word: 'bat', sentence: 'The baseball player swung the wooden bat.', expectedPos: 'noun', expectedKeywords: ['club', 'baseball', 'cricket', 'hit', 'ball', 'stick'] },
  // right
  { category: 'wsd', word: 'right', sentence: 'Turn right at the next traffic light.', expectedPos: 'adverb', expectedKeywords: ['direction', 'hand', 'side', 'opposite', 'left'] },
  { category: 'wsd', word: 'right', sentence: 'Your answer on the math exam was right.', expectedPos: 'adjective', expectedKeywords: ['correct', 'true', 'accurate', 'error', 'fact'] },
  { category: 'wsd', word: 'right', sentence: 'Every citizen has the right to free speech.', expectedPos: 'noun', expectedKeywords: ['abstract', 'entitle', 'freedom', 'moral', 'legal', 'claim', 'privilege'] },
  // interest
  { category: 'wsd', word: 'interest', sentence: 'She has a deep interest in medieval history.', expectedPos: 'noun', expectedKeywords: ['sense', 'concern', 'curiosity', 'attention', 'learn'] },
  { category: 'wsd', word: 'interest', sentence: 'The savings account pays four percent interest yearly.', expectedPos: 'noun', expectedKeywords: ['charge', 'money', 'borrowed', 'paid', 'loan', 'rate', 'fixed'] },
  // issue
  { category: 'wsd', word: 'issue', sentence: 'Climate change is the most urgent issue today.', expectedPos: 'noun', expectedKeywords: ['problem', 'question', 'matter', 'concern', 'debate', 'important', 'situation'] },
  { category: 'wsd', word: 'issue', sentence: 'I bought the latest monthly issue of the magazine.', expectedPos: 'noun', expectedKeywords: ['publication', 'number', 'edition', 'series', 'printed', 'magazine'] },
  // bear
  { category: 'wsd', word: 'bear', sentence: 'He could not bear the sharp pain any longer.', expectedPos: 'verb', expectedKeywords: ['endure', 'tolerate', 'stand', 'put up', 'suffer', 'accept', 'have'] },
  { category: 'wsd', word: 'bear', sentence: 'A huge brown bear entered the quiet forest.', expectedPos: 'noun', expectedKeywords: ['mammal', 'animal', 'carnivore', 'fur', 'large', 'omnivorous'] },
  { category: 'wsd', word: 'bear', sentence: 'The company must bear the full cost of the repair.', expectedPos: 'verb', expectedKeywords: ['pay', 'take', 'accept', 'assume', 'responsibility', 'have', 'carry', 'support'] },
  // current
  { category: 'wsd', word: 'current', sentence: 'The river current is very strong after heavy rain.', expectedPos: 'noun', expectedKeywords: ['flow', 'water', 'air', 'stream', 'steady', 'direction'] },
  { category: 'wsd', word: 'current', sentence: 'The current president addressed the nation on television.', expectedPos: 'adjective', expectedKeywords: ['present', 'time', 'now', 'occurring', 'existing', 'belonging'] },
  { category: 'wsd', word: 'current', sentence: 'An electric current flows steadily through the copper circuit.', expectedPos: 'noun', expectedKeywords: ['flow', 'electricity', 'electric', 'charge', 'conductor'] },
  // spring
  { category: 'wsd', word: 'spring', sentence: 'Flowers bloom beautifully every spring after winter.', expectedPos: 'noun', expectedKeywords: ['season', 'winter', 'summer', 'year', 'growth'] },
  { category: 'wsd', word: 'spring', sentence: 'We drank fresh cold water from a mountain spring.', expectedPos: 'noun', expectedKeywords: ['water', 'natural', 'flow', 'ground', 'earth', 'fountain'] },
  { category: 'wsd', word: 'spring', sentence: 'The metal spring inside the old watch broke.', expectedPos: 'noun', expectedKeywords: ['metal', 'elastic', 'device', 'coil', 'shape', 'recover'] },
  // capital
  { category: 'wsd', word: 'capital', sentence: 'Paris is the capital of France.', expectedPos: 'noun', expectedKeywords: ['city', 'government', 'seat', 'state', 'country'] },
  { category: 'wsd', word: 'capital', sentence: 'The startup raised enough capital to expand globally.', expectedPos: 'noun', expectedKeywords: ['assets', 'wealth', 'money', 'invest', 'business', 'financial'] },
  // fine
  { category: 'wsd', word: 'fine', sentence: 'He had to pay a parking fine of fifty dollars.', expectedPos: 'noun', expectedKeywords: ['money', 'penalty', 'punishment', 'paid', 'offense'] },
  { category: 'wsd', word: 'fine', sentence: 'She drew the sketch with a very fine pen.', expectedPos: 'adjective', expectedKeywords: ['thin', 'small', 'slender', 'delicate', 'minute'] },
  // address
  { category: 'wsd', word: 'address', sentence: 'Please write your home address on the envelope.', expectedPos: 'noun', expectedKeywords: ['place', 'location', 'mail', 'live', 'person', 'organization'] },
  { category: 'wsd', word: 'address', sentence: 'The manager will address the team about the new policy.', expectedPos: 'verb', expectedKeywords: ['speak', 'talk', 'audience', 'speech', 'direct', 'deal'] },
  // present
  { category: 'wsd', word: 'present', sentence: 'She wrapped a birthday present for her sister.', expectedPos: 'noun', expectedKeywords: ['gift', 'given', 'something', 'without'] },
  { category: 'wsd', word: 'present', sentence: 'All students were present in the classroom today.', expectedPos: 'adjective', expectedKeywords: ['place', 'here', 'existing', 'being', 'current', 'now'] },
  // scale
  { category: 'wsd', word: 'scale', sentence: 'The bathroom scale showed seventy kilograms.', expectedPos: 'noun', expectedKeywords: ['weigh', 'instrument', 'device', 'weight', 'measure'] },
  { category: 'wsd', word: 'scale', sentence: 'A shiny silver scale fell from the fish.', expectedPos: 'noun', expectedKeywords: ['plate', 'fish', 'skin', 'reptile', 'thin', 'covering'] },
  // strike
  { category: 'wsd', word: 'strike', sentence: 'The factory workers went on strike for higher wages.', expectedPos: 'noun', expectedKeywords: ['work', 'stop', 'refusal', 'workers', 'protest', 'job'] },
  { category: 'wsd', word: 'strike', sentence: 'Lightning can strike the tallest tree in a field.', expectedPos: 'verb', expectedKeywords: ['hit', 'deliver', 'blow', 'impact', 'force', 'contact'] },
  // draft
  { category: 'wsd', word: 'draft', sentence: 'I finished writing the first draft of the essay.', expectedPos: 'noun', expectedKeywords: ['version', 'preliminary', 'text', 'document', 'writing', 'sketch'] },
  { category: 'wsd', word: 'draft', sentence: 'Close the window to stop the cold draft.', expectedPos: 'noun', expectedKeywords: ['air', 'current', 'wind', 'room', 'cool'] },
  // cell
  { category: 'wsd', word: 'cell', sentence: 'Every living organism is made of microscopic cells.', expectedPos: 'noun', expectedKeywords: ['biology', 'unit', 'living', 'organism', 'structural', 'functional', 'basic'] },
  { category: 'wsd', word: 'cell', sentence: 'The prisoner waited alone in a small stone cell.', expectedPos: 'noun', expectedKeywords: ['room', 'prison', 'jail', 'confined', 'small'] },
  // class
  { category: 'wsd', word: 'class', sentence: 'Our biology class starts at nine in the morning.', expectedPos: 'noun', expectedKeywords: ['students', 'group', 'course', 'taught', 'school', 'meeting'] },
  { category: 'wsd', word: 'class', sentence: 'He booked a seat in business class for the flight.', expectedPos: 'noun', expectedKeywords: ['grade', 'category', 'division', 'quality', 'group', 'rank'] },
  // object
  { category: 'wsd', word: 'object', sentence: 'A strange metal object sat on the wooden table.', expectedPos: 'noun', expectedKeywords: ['physical', 'thing', 'entity', 'tangible', 'visible'] },
  { category: 'wsd', word: 'object', sentence: 'Several neighbors strongly object to the new highway.', expectedPos: 'verb', expectedKeywords: ['protest', 'oppose', 'express', 'disapproval', 'raise', 'against'] },
  // pitch
  { category: 'wsd', word: 'pitch', sentence: 'The singer adjusted the musical pitch of her voice.', expectedPos: 'noun', expectedKeywords: ['sound', 'frequency', 'musical', 'tone', 'note', 'property'] },
  { category: 'wsd', word: 'pitch', sentence: 'The players ran onto the wet green football pitch.', expectedPos: 'noun', expectedKeywords: ['field', 'playing', 'sports', 'area', 'cricket', 'soccer'] },
  // field
  { category: 'wsd', word: 'field', sentence: 'Cows grazed peacefully in the green grassy field.', expectedPos: 'noun', expectedKeywords: ['land', 'open', 'grass', 'cleared', 'farm', 'area'] },
  { category: 'wsd', word: 'field', sentence: 'She chose neuroscience as her academic field of study.', expectedPos: 'noun', expectedKeywords: ['branch', 'knowledge', 'discipline', 'subject', 'area', 'study'] },
  // mean
  { category: 'wsd', word: 'mean', sentence: 'What does this difficult French word mean?', expectedPos: 'verb', expectedKeywords: ['signify', 'denote', 'sense', 'indicate', 'intend', 'stand'] },
  { category: 'wsd', word: 'mean', sentence: 'The arithmetic mean of the numbers is twelve.', expectedPos: 'noun', expectedKeywords: ['average', 'sum', 'divided', 'middle', 'value'] },
  // watch
  { category: 'wsd', word: 'watch', sentence: 'He glanced at his silver wrist watch to check the time.', expectedPos: 'noun', expectedKeywords: ['timepiece', 'portable', 'worn', 'wrist', 'pocket', 'clock'] },
  { category: 'wsd', word: 'watch', sentence: 'We stayed up late to watch the movie together.', expectedPos: 'verb', expectedKeywords: ['look', 'observe', 'view', 'attentively', 'see'] },
  // plant
  { category: 'wsd', word: 'plant', sentence: 'Remember to water the green plant near the window.', expectedPos: 'noun', expectedKeywords: ['living', 'organism', 'green', 'grow', 'leaves', 'photosynthesis', 'botany'] },
  { category: 'wsd', word: 'plant', sentence: 'The automotive assembly plant employs two thousand workers.', expectedPos: 'noun', expectedKeywords: ['factory', 'industrial', 'buildings', 'machinery', 'manufacturing'] },
  // book
  { category: 'wsd', word: 'book', sentence: 'He booked a railway ticket for Friday evening.', expectedPos: 'verb', expectedKeywords: ['reserve', 'arrange', 'engage', 'ticket', 'advance'] },
  { category: 'wsd', word: 'book', sentence: 'She opened a thick leather book on her desk.', expectedPos: 'noun', expectedKeywords: ['written', 'printed', 'pages', 'work', 'bound', 'reading'] },
  // case
  { category: 'wsd', word: 'case', sentence: 'The detective solved the difficult murder case.', expectedPos: 'noun', expectedKeywords: ['investigation', 'law', 'crime', 'matter', 'instance', 'example', 'problem'] },
  { category: 'wsd', word: 'case', sentence: 'She packed her violin inside a protective case.', expectedPos: 'noun', expectedKeywords: ['container', 'box', 'hold', 'carry', 'covering', 'bag'] },
  // point
  { category: 'wsd', word: 'point', sentence: 'The sharp point of the pencil snapped in half.', expectedPos: 'noun', expectedKeywords: ['tip', 'sharp', 'end', 'tapered', 'needle'] },
  { category: 'wsd', word: 'point', sentence: 'She made a very strong point during the debate.', expectedPos: 'noun', expectedKeywords: ['idea', 'argument', 'fact', 'detail', 'important', 'item'] },

  // --- Multiword expressions, phrasal verbs, and idioms ---
  { category: 'phrase', word: 'gave', sentence: 'He finally gave up smoking last year.', expectedPhrase: 'give up' },
  { category: 'phrase', word: 'down', sentence: 'She turned the offer down politely.', expectedPhrase: 'turn down' },
  { category: 'phrase', word: 'broke', sentence: 'Our old car broke down on the highway.', expectedPhrase: 'break down' },
  { category: 'phrase', word: 'took', sentence: 'The business finally took off after two years.', expectedPhrase: 'take off' },
  { category: 'phrase', word: 'look', sentence: 'He stayed home to look after his younger sister.', expectedPhrase: 'look after' },
  { category: 'phrase', word: 'ran', sentence: 'We ran out of milk before breakfast.', expectedPhrase: 'run out of' },
  { category: 'phrase', word: 'put', sentence: 'I cannot put up with this constant noise.', expectedPhrase: 'put up with' },
  { category: 'phrase', word: 'terms', sentence: 'It took months to come to terms with the loss.', expectedPhrase: 'come to terms with' },
  { category: 'phrase', word: 'granted', sentence: 'He took her kindness for granted.', expectedPhrase: 'take for granted' },
  { category: 'phrase', word: 'ice', sentence: 'She told a funny story to break the ice at the meeting.', expectedPhrase: 'break the ice' },
  { category: 'phrase', word: 'beans', sentence: 'He accidentally spilled the beans about the surprise party.', expectedPhrase: 'spill the beans' },
  { category: 'phrase', word: 'plug', sentence: 'Investors decided to pull the plug on the project.', expectedPhrase: 'pull the plug' },
  { category: 'phrase', word: 'cake', sentence: 'The final math exam was a piece of cake for her.', expectedPhrase: 'piece of cake' },
  { category: 'phrase', word: 'books', sentence: 'I need to hit the books before Friday exams.', expectedPhrase: 'hit the books' },
  { category: 'phrase', word: 'weather', sentence: 'She is feeling a bit under the weather today.', expectedPhrase: 'under the weather' },
  { category: 'phrase', word: 'moon', sentence: 'He only visits his hometown once in a blue moon.', expectedPhrase: 'once in a blue moon' },
  { category: 'phrase', word: 'bucket', sentence: 'The old fisherman kicked the bucket peacefully.', expectedPhrase: 'kick the bucket' },
  { category: 'phrase', word: 'off', sentence: 'They had to call off the match due to rain.', expectedPhrase: 'call off' },
  { category: 'phrase', word: 'out', sentence: 'She finally figured out the solution to the puzzle.', expectedPhrase: 'figure out' },
  { category: 'phrase', word: 'across', sentence: 'I came across an old letter while cleaning the desk.', expectedPhrase: 'come across' },
  { category: 'phrase', word: 'out', sentence: 'Scientists carried out a careful experiment.', expectedPhrase: 'carry out' },
  { category: 'phrase', word: 'off', sentence: 'Do not put off your homework until tomorrow.', expectedPhrase: 'put off' },
  { category: 'phrase', word: 'up', sentence: 'She brought up an important issue at the meeting.', expectedPhrase: 'bring up' },
  { category: 'phrase', word: 'over', sentence: 'It took two weeks to get over the flu.', expectedPhrase: 'get over' },
  { category: 'phrase', word: 'forward', sentence: 'We look forward to seeing you next week.', expectedPhrase: 'look forward to' },
  { category: 'phrase', word: 'corners', sentence: 'The builder cut corners to save money on safety.', expectedPhrase: 'cut corners' },
  { category: 'phrase', word: 'nail', sentence: 'Your analysis really hit the nail on the head.', expectedPhrase: 'hit the nail on the head' },
  { category: 'phrase', word: 'bullet', sentence: 'He decided to bite the bullet and pay for the repair.', expectedPhrase: 'bite the bullet' },
  { category: 'phrase', word: 'leg', sentence: 'Fixing the roof cost an arm and a leg.', expectedPhrase: 'cost an arm and a leg' },
  { category: 'phrase', word: 'oil', sentence: 'The team burned the midnight oil to meet the deadline.', expectedPhrase: 'burn the midnight oil' },

  // --- Literal counterexamples (must NOT blindly substitute idiom!) ---
  { category: 'literal_counter', word: 'bucket', sentence: 'He kicked the bucket across the yard.', expectLiteral: true },
  { category: 'literal_counter', word: 'beans', sentence: 'She spilled the beans onto the kitchen floor.', expectLiteral: true },
  { category: 'literal_counter', word: 'ice', sentence: 'He used a hammer to break the ice on the frozen pond.', expectLiteral: true },
  { category: 'literal_counter', word: 'plug', sentence: 'She pulled the plug out of the bathtub drain.', expectLiteral: true },
  { category: 'literal_counter', word: 'cake', sentence: 'He ate a delicious chocolate piece of cake with a fork.', expectLiteral: true },

  // --- Linguistic edge cases ---
  { category: 'edge', word: 'apprehension', sentence: 'Despite his apprehension, he stepped onto the stage.', expectedPos: 'noun', expectedKeywords: ['fear', 'anxiety', 'anxious', 'nervous', 'worry', 'dread', 'uneasiness'] },
  { category: 'edge', word: 'oblivious', sentence: 'She was oblivious to the danger surrounding her.', expectedPos: 'adjective', expectedKeywords: ['unaware', 'not', 'notice', 'mindful', 'ignore', 'unconscious', 'lacking'] },
  { category: 'edge', word: 'inevitable', sentence: 'The consequences of the delay were inevitable.', expectedPos: 'adjective', expectedKeywords: ['avoid', 'certain', 'happen', 'incapable', 'bound', 'escape'] },
  { category: 'edge', word: 'reluctantly', sentence: 'He reluctantly accepted the difficult offer.', expectedPos: 'adverb', expectedKeywords: ['unwilling', 'hesitant', 'disinclined', 'wish'] },
  { category: 'edge', word: 'liquidity', sentence: 'The company is facing a severe liquidity crisis.', expectedPos: 'noun', expectedKeywords: ['cash', 'money', 'assets', 'available', 'convert', 'liquid'] },
  { category: 'edge', word: 'resistance', sentence: 'The proposal was met with considerable resistance.', expectedPos: 'noun', expectedKeywords: ['oppose', 'against', 'action', 'refusal', 'fight', 'opposition'] },
  { category: 'edge', word: 'children', sentence: 'The children played happily in the sunny garden.', expectedPos: 'noun', expectedKeywords: ['young', 'person', 'kid', 'human', 'offspring'] },
  { category: 'edge', word: 'qxzkjnv', sentence: 'The strange code qxzkjnv appeared in the log.', expectUnknown: true },
];

describe('Contextual Evaluation Suite & Latency Benchmark', () => {
  it('evaluates WSD, phrase detection, literal counterexamples, edge cases, and latency', async () => {
    const engine = new SabaqEngine(nodeLoader);
    const coldStart = performance.now();
    await engine.init();
    const coldInitMs = performance.now() - coldStart;

    let wsdTotal = 0;
    let wsdHit = 0;
    let posHit = 0;
    let phraseTotal = 0;
    let phraseHit = 0;
    let litTotal = 0;
    let litHit = 0;
    let edgeTotal = 0;
    let edgeHit = 0;
    const latencies: number[] = [];
    const misses: string[] = [];

    for (const tc of EVAL_CASES) {
      const startIdx = tc.sentence.toLowerCase().indexOf(tc.word.toLowerCase());
      const t0 = performance.now();
      const res = await engine.lookup({
        selectedText: tc.word,
        sentence: tc.sentence,
        selectionStart: Math.max(0, startIdx),
        selectionEnd: Math.max(0, startIdx) + tc.word.length,
      });
      latencies.push(performance.now() - t0);

      if (tc.category === 'wsd') {
        wsdTotal++;
        const posOk = !tc.expectedPos || res.partOfSpeech === tc.expectedPos;
        if (posOk) posHit++;
        const hay = `${res.contextualMeaning} ${res.synonyms.join(' ')} ${res.relatedConcepts.join(' ')}`.toLowerCase();
        const kwOk = !tc.expectedKeywords || tc.expectedKeywords.some((kw) => hay.includes(kw));
        if (posOk && kwOk) wsdHit++;
        else misses.push(`[WSD] "${tc.word}" in "${tc.sentence}" -> got (${res.partOfSpeech}) "${res.contextualMeaning}"`);
      } else if (tc.category === 'phrase') {
        phraseTotal++;
        if (res.isPhrase && res.lemma === tc.expectedPhrase) phraseHit++;
        else misses.push(`[PHRASE] "${tc.word}" in "${tc.sentence}" -> got "${res.lemma}" (isPhrase=${res.isPhrase})`);
      } else if (tc.category === 'literal_counter') {
        litTotal++;
        if (!res.isIdiom) litHit++;
        else misses.push(`[LITERAL] "${tc.word}" in "${tc.sentence}" -> falsely tagged as idiom "${res.lemma}"`);
      } else if (tc.category === 'edge') {
        edgeTotal++;
        if (tc.expectUnknown) {
          if (res.isUnknown) edgeHit++;
          else misses.push(`[EDGE] Expected unknown for "${tc.word}"`);
        } else {
          const hay = `${res.contextualMeaning} ${res.synonyms.join(' ')} ${res.relatedConcepts.join(' ')}`.toLowerCase();
          if (!res.isUnknown && (!tc.expectedKeywords || tc.expectedKeywords.some((kw) => hay.includes(kw)))) edgeHit++;
          else misses.push(`[EDGE] "${tc.word}" -> "${res.contextualMeaning}"`);
        }
      }
    }

    latencies.sort((a, b) => a - b);
    const medianMs = latencies[Math.floor(latencies.length / 2)];
    const p95Ms = latencies[Math.floor(latencies.length * 0.95)];

    const report = {
      timestamp: new Date().toISOString(),
      totalCases: EVAL_CASES.length,
      coldInitMs: Number(coldInitMs.toFixed(2)),
      warmMedianMs: Number(medianMs.toFixed(2)),
      warmP95Ms: Number(p95Ms.toFixed(2)),
      wsd: { hit: wsdHit, total: wsdTotal, accuracy: Number((wsdHit / wsdTotal).toFixed(4)), posAccuracy: Number((posHit / wsdTotal).toFixed(4)) },
      phrases: { hit: phraseHit, total: phraseTotal, accuracy: Number((phraseHit / phraseTotal).toFixed(4)) },
      literalCounterexamples: { hit: litHit, total: litTotal, accuracy: Number((litHit / litTotal).toFixed(4)) },
      edgeCases: { hit: edgeHit, total: edgeTotal, accuracy: Number((edgeHit / edgeTotal).toFixed(4)) },
      overall: {
        hit: wsdHit + phraseHit + litHit + edgeHit,
        total: EVAL_CASES.length,
        accuracy: Number(((wsdHit + phraseHit + litHit + edgeHit) / EVAL_CASES.length).toFixed(4)),
      },
      misses,
    };

    fs.mkdirSync(path.join(ROOT, 'ml/evaluation'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'ml/evaluation/contextual_suite_report.json'), JSON.stringify(report, null, 2));

    console.log('\n=== SABAQ CONTEXTUAL EVALUATION REPORT ===');
    console.log(`Cold init: ${report.coldInitMs} ms | Warm median: ${report.warmMedianMs} ms | Warm p95: ${report.warmP95Ms} ms`);
    console.log(`WSD Accuracy     : ${wsdHit}/${wsdTotal} (${(report.wsd.accuracy * 100).toFixed(1)}%) | POS: ${(report.wsd.posAccuracy * 100).toFixed(1)}%`);
    console.log(`Phrase Detection : ${phraseHit}/${phraseTotal} (${(report.phrases.accuracy * 100).toFixed(1)}%)`);
    console.log(`Literal Counters : ${litHit}/${litTotal} (${(report.literalCounterexamples.accuracy * 100).toFixed(1)}%)`);
    console.log(`Edge Cases       : ${edgeHit}/${edgeTotal} (${(report.edgeCases.accuracy * 100).toFixed(1)}%)`);
    console.log(`OVERALL          : ${report.overall.hit}/${report.overall.total} (${(report.overall.accuracy * 100).toFixed(1)}%)`);
    if (misses.length > 0) {
      console.log(`Misses (${misses.length}):`);
      for (const m of misses.slice(0, 12)) console.log('  ' + m);
    }

    expect(report.phrases.accuracy).toBeGreaterThanOrEqual(0.9);
    expect(report.literalCounterexamples.accuracy).toBeGreaterThanOrEqual(0.8);
    expect(report.warmMedianMs).toBeLessThan(100);
  });
});
