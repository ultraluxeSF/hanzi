// Builds src/words.json for the push Worker from the app's course and dictionary.
// Each entry: [id, hanzi, pinyin, English]. Ids match the app (learned words use the same ids).
import { writeFileSync } from 'fs';
import { courseWords } from '../js/course.js';
import { buildDictionary } from '../js/dictionary.js';

const words = buildDictionary(courseWords())
  .filter(w => !/伊斯坎德尔/.test(w.hz))
  .map(w => [w.id, w.hz, w.py, w.en]);
writeFileSync(new URL('./src/words.json', import.meta.url), JSON.stringify(words));
console.log(`words.json: ${words.length} words`);
