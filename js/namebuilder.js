// Chinese name builder.
// 1) Short Chinese-style names (2–3 characters): a real Chinese surname that sounds like your last name,
//    plus one or two given-name characters that sound like your first name and have good meanings.
// 2) The full sound-by-sound transliteration, the way foreign names are written in Chinese news and documents.

// ---------- Spelling → sound tokens ----------
const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'k', ғ: 'g', ҳ: 'h', і: 'i', ї: 'yi', є: 'ye' };
const VOWELS = 'aeiou';

function normalize(name) {
  let s = name.toLowerCase().trim();
  s = [...s].map(c => (CYR[c] !== undefined ? CYR[c] : c)).join('');
  s = s.normalize('NFD').replace(/[̀-ͯ]/g, '');           // é → e, ü → u
  s = s.replace(/o['ʻ’`]/g, 'o').replace(/g['ʻ’`]/g, 'g');           // Uzbek o', g'
  s = s.replace(/[^a-z]/g, '');
  s = s.replace(/ow(?![aeiou])/g, 'o');                               // Brown, Bowman
  s = s.replace(/ph/g, 'f').replace(/th/g, 't').replace(/ck/g, 'k').replace(/x/g, 'ks').replace(/q/g, 'k').replace(/w/g, 'v')
    .replace(/c(?=[eiy])/g, 's').replace(/c(?!h)/g, 'k').replace(/dj|dzh/g, 'j').replace(/gh/g, 'g');
  s = s.replace(/(.)\1+/g, '$1');                                     // double letters
  s = s.replace(/([aeiou])h(?![aeiou])/g, '$1');                      // silent h: John, Sarah
  s = s.replace(/i(?=[aeou])/g, 'iy');                                // Maria → mariya, Garcia → garsiya
  s = s.replace(/yy/g, 'y');
  return s;
}

function tokenize(s) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    const two = s.slice(i, i + 2);
    if (['sh', 'ch', 'zh', 'kh', 'ts'].includes(two)) { out.push({ c: two === 'kh' ? 'h' : two === 'zh' ? 'j' : two }); i += 2; continue; }
    const ch = s[i];
    if (ch === 'y') {
      // y before a vowel is a consonant, otherwise it sounds like i
      if (VOWELS.includes(s[i + 1] || '')) out.push({ c: 'y' }); else out.push({ v: 'i' });
      i++; continue;
    }
    if (VOWELS.includes(ch)) out.push({ v: ch }); else out.push({ c: ch });
    i++;
  }
  return out;
}

/** Split into syllables: {on: onset consonant, v: vowel, n: nasal ending} or {lone: consonant}. */
function syllabify(name) {
  const t = tokenize(normalize(name));
  const syl = [];
  for (let i = 0; i < t.length; i++) {
    const tok = t[i];
    if (tok.v) {
      const s = { on: '', v: tok.v, n: false };
      const nx = t[i + 1], nx2 = t[i + 2];
      if (nx && nx.c && (nx.c === 'n' || nx.c === 'm') && !(nx2 && nx2.v)) { s.n = true; i++; }
      syl.push(s);
      continue;
    }
    const nx = t[i + 1];
    if (nx && nx.v) {
      const s = { on: tok.c, v: nx.v, n: false };
      const a = t[i + 2], b = t[i + 3];
      if (a && a.c && (a.c === 'n' || a.c === 'm') && !(b && b.v)) { s.n = true; i++; }
      syl.push(s);
      i++;
    } else {
      syl.push({ lone: tok.c });
    }
  }
  return syl;
}

// ---------- Full transliteration (sound by sound) ----------
// Each cell: character|pinyin. Rows are vowels (with -n endings), columns are onsets.
const ONSETS = ['', 'b', 'p', 'm', 'f', 'v', 'd', 't', 'n', 'l', 'r', 'g', 'k', 'h', 's', 'sh', 'z', 'ts', 'ch', 'j', 'y'];
const T = {
  a: '阿|ā 巴|bā 帕|pà 马|mǎ 法|fǎ 瓦|wǎ 达|dá 塔|tǎ 纳|nà 拉|lā 拉|lā 加|jiā 卡|kǎ 哈|hā 萨|sà 沙|shā 扎|zā 察|chá 恰|qià 贾|jiǎ 亚|yà',
  e: '埃|āi 贝|bèi 佩|pèi 梅|méi 费|fèi 韦|wéi 德|dé 特|tè 内|nèi 莱|lái 雷|léi 格|gé 凯|kǎi 赫|hè 塞|sài 舍|shě 泽|zé 采|cǎi 切|qiē 杰|jié 耶|yē',
  i: '伊|yī 比|bǐ 皮|pí 米|mǐ 菲|fēi 维|wéi 迪|dí 蒂|dì 尼|ní 利|lì 里|lǐ 吉|jí 基|jī 希|xī 西|xī 希|xī 齐|qí 齐|qí 奇|qí 吉|jí 伊|yī',
  o: '奥|ào 博|bó 波|bō 莫|mò 福|fú 沃|wò 多|duō 托|tuō 诺|nuò 洛|luò 罗|luó 戈|gē 科|kē 霍|huò 索|suǒ 肖|xiāo 佐|zuǒ 措|cuò 乔|qiáo 乔|qiáo 约|yuē',
  u: '乌|wū 布|bù 普|pǔ 穆|mù 富|fù 武|wǔ 杜|dù 图|tú 努|nǔ 卢|lú 鲁|lǔ 古|gǔ 库|kù 胡|hú 苏|sū 舒|shū 祖|zǔ 楚|chǔ 丘|qiū 朱|zhū 尤|yóu',
  an: '安|ān 班|bān 潘|pān 曼|màn 凡|fán 万|wàn 丹|dān 坦|tǎn 南|nán 兰|lán 兰|lán 甘|gān 坎|kǎn 汉|hàn 桑|sāng 尚|shàng 赞|zàn 灿|càn 钱|qián 詹|zhān 扬|yáng',
  en: '恩|ēn 本|běn 彭|péng 门|mén 芬|fēn 文|wén 登|dēng 滕|téng 嫩|nèn 伦|lún 伦|lún 根|gēn 肯|kěn 亨|hēng 森|sēn 申|shēn 曾|zēng 岑|cén 琴|qín 金|jīn 延|yán',
  in: '因|yīn 宾|bīn 平|píng 明|míng 芬|fēn 温|wēn 丁|dīng 廷|tíng 宁|níng 林|lín 林|lín 金|jīn 金|jīn 欣|xīn 辛|xīn 欣|xīn 津|jīn 津|jīn 钦|qīn 金|jīn 因|yīn',
  on: '翁|wēng 邦|bāng 蓬|péng 蒙|méng 丰|fēng 翁|wēng 东|dōng 通|tōng 农|nóng 隆|lóng 龙|lóng 贡|gòng 孔|kǒng 洪|hóng 松|sōng 雄|xióng 宗|zōng 聪|cōng 琼|qióng 琼|qióng 永|yǒng',
  un: '温|wēn 本|běn 蓬|péng 蒙|méng 丰|fēng 文|wén 敦|dūn 通|tōng 农|nóng 伦|lún 伦|lún 贡|gòng 昆|kūn 洪|hóng 孙|sūn 顺|shùn 尊|zūn 春|chūn 春|chūn 军|jūn 云|yún',
};
const LONE = { b: '布|bù', p: '普|pǔ', m: '姆|mǔ', f: '夫|fū', v: '夫|fū', d: '德|dé', t: '特|tè', n: '恩|ēn', l: '尔|ěr', r: '尔|ěr', g: '格|gé', k: '克|kè', h: '赫|hè', s: '斯|sī', sh: '什|shí', z: '兹|zī', ts: '茨|cí', ch: '奇|qí', j: '日|rì', y: '伊|yī' };
const TABLE = Object.fromEntries(Object.entries(T).map(([v, row]) => [v, row.split(' ').map(c => c.split('|'))]));

// Names that already have an established Chinese spelling
const KNOWN = {
  john: '约翰|yuē hàn', michael: '迈克尔|mài kè ěr', maria: '玛丽亚|mǎ lì yà', mary: '玛丽|mǎ lì', anna: '安娜|ān nà',
  alexander: '亚历山大|yà lì shān dà', aleksandr: '亚历山大|yà lì shān dà', alexandr: '亚历山大|yà lì shān dà',
  muhammad: '穆罕默德|mù hǎn mò dé', mohammed: '穆罕默德|mù hǎn mò dé', david: '大卫|dà wèi', kate: '凯特|kǎi tè',
  sarah: '莎拉|shā lā', james: '詹姆斯|zhān mǔ sī', elena: '叶莲娜|yè lián nà', olga: '奥尔加|ào ěr jiā',
  ivan: '伊万|yī wàn', natalia: '娜塔莉亚|nà tǎ lì yà', natalya: '娜塔莉亚|nà tǎ lì yà', ali: '阿里|ā lǐ',
  timur: '帖木儿|tiè mù ér', iskander: '伊斯坎德尔|yī sī kǎn dé ěr',
};

function translit(name) {
  const known = KNOWN[name.toLowerCase().trim()] || KNOWN[normalize(name)];
  if (known) { const [hz, py] = known.split('|'); return { hz, py }; }
  const out = [];
  for (const s of syllabify(name)) {
    if (s.lone) { const x = LONE[s.lone]; if (x) out.push(x.split('|')); continue; }
    const key = s.n ? (s.v === 'a' ? 'an' : s.v === 'e' ? 'en' : s.v === 'i' ? 'in' : s.v === 'o' ? 'on' : 'un') : s.v;
    const col = Math.max(0, ONSETS.indexOf(s.on));
    out.push(TABLE[key][col]);
  }
  return { hz: out.map(x => x[0]).join(''), py: out.map(x => x[1]).join(' ') };
}

// ---------- Short Chinese-style names ----------
// Sounds are grouped so that similar consonants share good characters.
const GROUP = { '': '', b: 'b', p: 'b', m: 'm', f: 'f', v: 'f', d: 'd', t: 'd', n: 'n', l: 'l', r: 'l', g: 'g', k: 'g', h: 'g', s: 's', sh: 's', z: 'j', ts: 'j', ch: 'j', j: 'j', y: 'y' };

// key = group + vowel (+ 'n' for a nasal ending): [character, pinyin, meaning]
const GIVEN = {
  a: [['安', 'ān', 'peace'], ['雅', 'yǎ', 'elegant']], an: [['安', 'ān', 'peace'], ['岸', 'àn', 'shore']],
  ba: [['宝', 'bǎo', 'treasure'], ['柏', 'bǎi', 'cypress']], ban: [['斌', 'bīn', 'refined'], ['彬', 'bīn', 'cultured']],
  ma: [['曼', 'màn', 'graceful'], ['玛', 'mǎ', 'agate']], man: [['曼', 'màn', 'graceful'], ['漫', 'màn', 'free-flowing']],
  fa: [['帆', 'fān', 'sail'], ['华', 'huá', 'splendid']], fan: [['帆', 'fān', 'sail'], ['万', 'wàn', 'ten thousand']],
  da: [['达', 'dá', 'success'], ['大', 'dà', 'great']], dan: [['丹', 'dān', 'sincere'], ['旦', 'dàn', 'dawn']],
  na: [['娜', 'nà', 'graceful'], ['纳', 'nà', 'welcoming']], nan: [['楠', 'nán', 'cedar'], ['南', 'nán', 'south']],
  la: [['澜', 'lán', 'great waves'], ['岚', 'lán', 'mountain mist']], lan: [['兰', 'lán', 'orchid'], ['岚', 'lán', 'mountain mist']],
  ga: [['凯', 'kǎi', 'triumph'], ['嘉', 'jiā', 'excellent']], gan: [['康', 'kāng', 'healthy'], ['刚', 'gāng', 'strong']],
  ja: [['佳', 'jiā', 'fine'], ['嘉', 'jiā', 'excellent']], jan: [['江', 'jiāng', 'river'], ['建', 'jiàn', 'to build']],
  sa: [['飒', 'sà', 'valiant'], ['莎', 'shā', 'graceful (in names)']], san: [['山', 'shān', 'mountain'], ['珊', 'shān', 'coral']],
  ya: [['雅', 'yǎ', 'elegant'], ['亚', 'yà', 'Asia']], yan: [['彦', 'yàn', 'talented'], ['燕', 'yàn', 'swallow (bird)']],
  e: [['恩', 'ēn', 'grace'], ['艾', 'ài', 'mugwort; youthful']], en: [['恩', 'ēn', 'grace'], ['安', 'ān', 'peace']],
  be: [['贝', 'bèi', 'treasure'], ['蓓', 'bèi', 'flower bud']], ben: [['本', 'běn', 'root, origin'], ['彬', 'bīn', 'cultured']],
  me: [['美', 'měi', 'beautiful'], ['梅', 'méi', 'plum blossom']], men: [['萌', 'méng', 'sprout'], ['明', 'míng', 'bright']],
  fe: [['菲', 'fēi', 'fragrant'], ['斐', 'fěi', 'brilliant']], fen: [['峰', 'fēng', 'peak'], ['丰', 'fēng', 'abundant']],
  de: [['德', 'dé', 'virtue'], ['得', 'dé', 'to gain']], den: [['登', 'dēng', 'to climb'], ['丹', 'dān', 'sincere']],
  ne: [['妮', 'nī', 'girl (in names)'], ['宁', 'níng', 'peaceful']], nen: [['宁', 'níng', 'peaceful'], ['能', 'néng', 'able']],
  le: [['乐', 'lè', 'joy'], ['蕾', 'lěi', 'flower bud']], len: [['伦', 'lún', 'order'], ['林', 'lín', 'forest']],
  ge: [['格', 'gé', 'style'], ['可', 'kě', 'able']], gen: [['恒', 'héng', 'lasting'], ['根', 'gēn', 'root']],
  je: [['杰', 'jié', 'outstanding'], ['洁', 'jié', 'pure']], jen: [['晋', 'jìn', 'to advance'], ['金', 'jīn', 'gold']],
  se: [['森', 'sēn', 'forest'], ['盛', 'shèng', 'flourishing']], sen: [['森', 'sēn', 'forest'], ['申', 'shēn', 'to extend']],
  ye: [['叶', 'yè', 'leaf'], ['业', 'yè', 'achievement']], yen: [['彦', 'yàn', 'talented'], ['延', 'yán', 'to extend']],
  i: [['毅', 'yì', 'resolute'], ['依', 'yī', 'to rely on']], in: [['音', 'yīn', 'sound, music'], ['银', 'yín', 'silver']],
  bi: [['碧', 'bì', 'jade green'], ['必', 'bì', 'certain']], bin: [['斌', 'bīn', 'refined'], ['彬', 'bīn', 'cultured']],
  mi: [['敏', 'mǐn', 'quick-witted'], ['蜜', 'mì', 'honey']], min: [['明', 'míng', 'bright'], ['敏', 'mǐn', 'quick-witted']],
  fi: [['菲', 'fēi', 'fragrant'], ['飞', 'fēi', 'to fly']], fin: [['峰', 'fēng', 'peak'], ['芬', 'fēn', 'fragrance']],
  di: [['迪', 'dí', 'to enlighten'], ['笛', 'dí', 'flute']], din: [['鼎', 'dǐng', 'great, solid'], ['定', 'dìng', 'calm, steady']],
  ni: [['妮', 'nī', 'girl (in names)'], ['霓', 'ní', 'rainbow']], nin: [['宁', 'níng', 'peaceful'], ['凝', 'níng', 'focused']],
  li: [['立', 'lì', 'upright'], ['丽', 'lì', 'beautiful']], lin: [['林', 'lín', 'forest'], ['琳', 'lín', 'beautiful jade']],
  gi: [['吉', 'jí', 'lucky'], ['琪', 'qí', 'fine jade']], gin: [['金', 'jīn', 'gold'], ['锦', 'jǐn', 'brocade']],
  ji: [['吉', 'jí', 'lucky'], ['济', 'jì', 'to help']], jin: [['晋', 'jìn', 'to advance'], ['锦', 'jǐn', 'brocade']],
  si: [['思', 'sī', 'thought'], ['希', 'xī', 'hope']], sin: [['欣', 'xīn', 'joy'], ['馨', 'xīn', 'fragrance']],
  yi: [['毅', 'yì', 'resolute'], ['依', 'yī', 'to rely on']], yin: [['音', 'yīn', 'sound, music'], ['银', 'yín', 'silver']],
  o: [['欧', 'ōu', 'Europe'], ['傲', 'ào', 'proud']], on: [['鸿', 'hóng', 'swan goose; grand'], ['翁', 'wēng', 'elder']],
  bo: [['博', 'bó', 'learned'], ['波', 'bō', 'wave']], bon: [['邦', 'bāng', 'nation'], ['鹏', 'péng', 'roc (great bird)']],
  mo: [['墨', 'mò', 'ink'], ['默', 'mò', 'quiet']], mon: [['蒙', 'méng', 'to receive'], ['孟', 'mèng', 'eldest']],
  fo: [['福', 'fú', 'good fortune'], ['沃', 'wò', 'fertile']], fon: [['峰', 'fēng', 'peak'], ['风', 'fēng', 'wind']],
  do: [['朵', 'duǒ', 'blossom'], ['多', 'duō', 'abundant']], don: [['东', 'dōng', 'east'], ['栋', 'dòng', 'pillar']],
  no: [['诺', 'nuò', 'promise'], ['宁', 'níng', 'peaceful']], non: [['浓', 'nóng', 'rich, deep'], ['诺', 'nuò', 'promise']],
  lo: [['洛', 'luò', 'Luo River'], ['乐', 'lè', 'joy']], lon: [['龙', 'lóng', 'dragon'], ['隆', 'lóng', 'prosperous']],
  go: [['高', 'gāo', 'tall, high'], ['国', 'guó', 'country']], gon: [['宏', 'hóng', 'grand'], ['功', 'gōng', 'achievement']],
  jo: [['卓', 'zhuó', 'outstanding'], ['乔', 'qiáo', 'tall']], jon: [['中', 'zhōng', 'middle; loyal'], ['钟', 'zhōng', 'bell']],
  so: [['硕', 'shuò', 'great'], ['朔', 'shuò', 'new moon']], son: [['松', 'sōng', 'pine'], ['嵩', 'sōng', 'lofty']],
  yo: [['优', 'yōu', 'excellent'], ['悠', 'yōu', 'calm, far-reaching']], yon: [['永', 'yǒng', 'eternal'], ['勇', 'yǒng', 'brave']],
  u: [['宇', 'yǔ', 'universe'], ['武', 'wǔ', 'martial']], un: [['文', 'wén', 'culture'], ['温', 'wēn', 'warm']],
  bu: [['步', 'bù', 'step'], ['博', 'bó', 'learned']], bun: [['本', 'běn', 'root, origin'], ['鹏', 'péng', 'roc (great bird)']],
  mu: [['慕', 'mù', 'to admire'], ['牧', 'mù', 'shepherd']], mun: [['文', 'wén', 'culture'], ['明', 'míng', 'bright']],
  fu: [['福', 'fú', 'good fortune'], ['富', 'fù', 'rich']], fun: [['丰', 'fēng', 'abundant'], ['峰', 'fēng', 'peak']],
  du: [['笃', 'dǔ', 'sincere'], ['督', 'dū', 'to lead']], dun: [['敦', 'dūn', 'honest'], ['盾', 'dùn', 'shield']],
  nu: [['努', 'nǔ', 'to strive'], ['诺', 'nuò', 'promise']], nun: [['宁', 'níng', 'peaceful'], ['农', 'nóng', 'farming']],
  lu: [['路', 'lù', 'road'], ['露', 'lù', 'dew']], lun: [['伦', 'lún', 'order'], ['仑', 'lún', 'Kunlun (mountains)']],
  gu: [['谷', 'gǔ', 'valley'], ['古', 'gǔ', 'ancient']], gun: [['坤', 'kūn', 'earth'], ['昆', 'kūn', 'elder brother']],
  ju: [['竹', 'zhú', 'bamboo'], ['菊', 'jú', 'chrysanthemum']], jun: [['俊', 'jùn', 'handsome, talented'], ['君', 'jūn', 'noble person']],
  su: [['苏', 'sū', 'to revive'], ['书', 'shū', 'book']], sun: [['顺', 'shùn', 'smooth'], ['舜', 'shùn', 'a wise ancient ruler']],
  yu: [['玉', 'yù', 'jade'], ['宇', 'yǔ', 'universe']], yun: [['云', 'yún', 'cloud'], ['韵', 'yùn', 'charm']],
};

// Common Chinese surnames by sound group and vowel: [character, pinyin]
const SURNAME = {
  '': { a: ['安', 'Ān'], e: ['艾', 'Ài'], i: ['伊', 'Yī'], o: ['欧', 'Ōu'], u: ['吴', 'Wú'] },
  b: { a: ['白', 'Bái'], e: ['贝', 'Bèi'], i: ['毕', 'Bì'], o: ['包', 'Bāo'], u: ['卜', 'Bǔ'] },
  p: { a: ['潘', 'Pān'], e: ['彭', 'Péng'], i: ['皮', 'Pí'], o: ['蒲', 'Pú'], u: ['蒲', 'Pú'] },
  m: { a: ['马', 'Mǎ'], e: ['梅', 'Méi'], i: ['米', 'Mǐ'], o: ['莫', 'Mò'], u: ['穆', 'Mù'] },
  f: { a: ['范', 'Fàn'], e: ['费', 'Fèi'], i: ['费', 'Fèi'], o: ['傅', 'Fù'], u: ['符', 'Fú'] },
  v: { a: ['万', 'Wàn'], e: ['魏', 'Wèi'], i: ['卫', 'Wèi'], o: ['沃', 'Wò'], u: ['吴', 'Wú'] },
  d: { a: ['戴', 'Dài'], e: ['邓', 'Dèng'], i: ['丁', 'Dīng'], o: ['董', 'Dǒng'], u: ['杜', 'Dù'] },
  t: { a: ['唐', 'Táng'], e: ['滕', 'Téng'], i: ['田', 'Tián'], o: ['陶', 'Táo'], u: ['涂', 'Tú'] },
  n: { a: ['那', 'Nā'], e: ['聂', 'Niè'], i: ['倪', 'Ní'], o: ['牛', 'Niú'], u: ['牛', 'Niú'] },
  l: { a: ['蓝', 'Lán'], e: ['雷', 'Léi'], i: ['李', 'Lǐ'], o: ['罗', 'Luó'], u: ['卢', 'Lú'] },
  r: { a: ['冉', 'Rǎn'], e: ['任', 'Rèn'], i: ['任', 'Rèn'], o: ['容', 'Róng'], u: ['茹', 'Rú'] },
  g: { a: ['高', 'Gāo'], e: ['葛', 'Gě'], i: ['纪', 'Jì'], o: ['郭', 'Guō'], u: ['古', 'Gǔ'] },
  k: { a: ['康', 'Kāng'], e: ['柯', 'Kē'], i: ['祁', 'Qí'], o: ['孔', 'Kǒng'], u: ['匡', 'Kuāng'] },
  h: { a: ['韩', 'Hán'], e: ['何', 'Hé'], i: ['夏', 'Xià'], o: ['侯', 'Hóu'], u: ['胡', 'Hú'] },
  s: { a: ['萨', 'Sà'], e: ['沈', 'Shěn'], i: ['司', 'Sī'], o: ['宋', 'Sòng'], u: ['苏', 'Sū'] },
  sh: { a: ['尚', 'Shàng'], e: ['沈', 'Shěn'], i: ['石', 'Shí'], o: ['邵', 'Shào'], u: ['舒', 'Shū'] },
  j: { a: ['贾', 'Jiǎ'], e: ['蒋', 'Jiǎng'], i: ['金', 'Jīn'], o: ['乔', 'Qiáo'], u: ['朱', 'Zhū'] },
  z: { a: ['赵', 'Zhào'], e: ['郑', 'Zhèng'], i: ['齐', 'Qí'], o: ['周', 'Zhōu'], u: ['朱', 'Zhū'] },
  ts: { a: ['曹', 'Cáo'], e: ['岑', 'Cén'], i: ['齐', 'Qí'], o: ['崔', 'Cuī'], u: ['崔', 'Cuī'] },
  ch: { a: ['陈', 'Chén'], e: ['程', 'Chéng'], i: ['齐', 'Qí'], o: ['乔', 'Qiáo'], u: ['楚', 'Chǔ'] },
  y: { a: ['杨', 'Yáng'], e: ['叶', 'Yè'], i: ['易', 'Yì'], o: ['尤', 'Yóu'], u: ['于', 'Yú'] },
};

function givenOptions(s) {
  const g = GROUP[s.on] ?? '';
  const key = g + s.v + (s.n ? 'n' : '');
  return GIVEN[key] || GIVEN[g + s.v] || GIVEN[s.v + (s.n ? 'n' : '')] || GIVEN[s.v];
}

/** Build short names. Returns { variants: [{hz, py, parts:[{hz, py, meaning}]}], full: {hz, py}, surnameFrom } */
export function buildNames(first, last = '') {
  const firstSyl = syllabify(first).filter(s => !s.lone);
  if (!firstSyl.length) return null;
  // Given name: 1 character for short names, 2 for longer ones (first syllable + the strongest later one)
  const picks = [firstSyl[0]];
  if (firstSyl.length > 1) {
    const rest = firstSyl.slice(1);
    picks.push(rest.find(s => s.n) || rest[0]);
  }
  let surname = null;
  const lastSyl = syllabify(last).filter(s => !s.lone);
  if (lastSyl.length) {
    const s = lastSyl[0];
    const row = SURNAME[s.on] || SURNAME[GROUP[s.on]] || SURNAME[''];
    const [hz, py] = row[s.v] || row.a;
    surname = { hz, py, meaning: 'surname' };
  }
  const variants = [];
  for (let v = 0; v < 3; v++) {
    const parts = picks.map((s, i) => {
      const opts = givenOptions(s);
      const [hz, py, meaning] = opts[(v + (v === 2 ? i : 0)) % opts.length];
      return { hz, py, meaning };
    });
    // never repeat a character (including the surname)
    const used = new Set(surname ? [surname.hz] : []);
    parts.forEach((p, i) => {
      if (used.has(p.hz)) {
        const alt = givenOptions(picks[i]).find(o => !used.has(o[0]));
        if (alt) parts[i] = { hz: alt[0], py: alt[1], meaning: alt[2] };
      }
      used.add(parts[i].hz);
    });
    const all = surname ? [surname, ...parts] : parts;
    const hz = all.map(p => p.hz).join('');
    if (!variants.some(x => x.hz === hz)) variants.push({ hz, py: all.map(p => p.py).join(' '), parts: all });
  }
  const full = translit(first);
  const fullLast = last ? translit(last) : null;
  return { variants, full, fullLast };
}
