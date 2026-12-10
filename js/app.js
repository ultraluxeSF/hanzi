import { MODULES, allLessons, lessonById, courseWords, toWord, SOUND_PY } from './course.js';
import { TOPICS, buildDictionary } from './dictionary.js';
import { PHRASE_GROUPS, allPhrases } from './phrases.js';
import { buildNames } from './namebuilder.js';
import { store, requestPersistentStorage } from './storage.js';
import { sync, startAutoSync, TOKEN_URL } from './sync.js';
import * as notify from './notify.js';
import { speak, chineseVoices, hasSpeech, speechInfo } from './audio.js';
import { Writer } from './writer.js';
import { humTone, tonePath, toneDuration } from './tonehum.js';
import { rubyHtml, pinyinHtml, colorizeText, toneContour, parseSentence, setMyName, getMyName, personalize, personalizeEn, SAMPLE_NAME, sentenceRuby, sentenceText, sentencePinyin, shuffle, sample, escapeHtml, stripTones } from './util.js';

const $ = (sel, root = document) => root.querySelector(sel);
const view = $('#view');
const tabs = $('#tabs');

export const APP_VERSION = 'v0.3.7'; // keep in sync with VERSION in sw.js

const COURSE_WORDS = courseWords();
const DICT = buildDictionary(COURSE_WORDS);
setMyName(store.state.settings.myName);
let PHRASES = [];
function refreshPhrases() {
  PHRASES = allPhrases().map(p => ({ ...p, ...personalize(p.hz, p.py), en: personalizeEn(p.en) }));
}
refreshPhrases();
const WORD_BY_ID = new Map([...DICT, ...COURSE_WORDS].map(w => [w.id, w]));
let STROKE_CHARS = new Set();
fetch('data/chars/index.json').then(r => r.json()).then(list => { STROKE_CHARS = new Set(list); }).catch(() => {});

const SPEAKER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const SLOW = '<span class="slow-ico">0.5×</span>';
const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>',
  pen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2.5" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

function applySettings() {
  document.body.classList.toggle('tone-colors', !!store.state.settings.toneColors);
}
applySettings();

// ---------- Router ----------
let cleanup = null;
// In-app history: lets "back" (button or swipe) return to the previous screen, at the same scroll position
const navStack = [location.hash || '#/'];
const scrollMemory = new Map();
let wentBack = false;
let replacing = false;
/** Change the address without adding a step to the back history. */
function replaceHash(h) { replacing = true; location.replace(h); }
window.addEventListener('hashchange', e => {
  const oldHash = new URL(e.oldURL).hash || '#/';
  scrollMemory.set(oldHash, window.scrollY);
  const now = location.hash || '#/';
  if (replacing) { replacing = false; navStack[navStack.length - 1] = now; wentBack = false; }
  else if (navStack.length > 1 && navStack[navStack.length - 2] === now) { navStack.pop(); wentBack = true; }
  else { navStack.push(now); wentBack = false; if (navStack.length > 60) navStack.shift(); }
  route();
  if (wentBack && scrollMemory.has(now)) {
    const y = scrollMemory.get(now);
    requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)));
  }
});

/** Where "back" goes when there is no earlier screen in this session. */
function parentOf(hash) {
  const [, page, a, b] = hash.replace(/^#/, '').split('/');
  const dec = x => (x ? decodeURIComponent(x) : '');
  if (page === 'word') { const w = WORD_BY_ID.get(dec(a)); return w ? `#/dictionary/topic/${encodeURIComponent(w.topic)}` : '#/dictionary'; }
  if (page === 'phrase') { const p = PHRASES.find(x => x.id === dec(a)); return p ? `#/dictionary/phrases/${p.group}` : '#/dictionary/phrases'; }
  if (page === 'dictionary') {
    if (a === 'topic' || a === 'all') return '#/dictionary';
    if (a === 'phrases' && b) return '#/dictionary/phrases';
    return null; // top of the dictionary
  }
  if (page === 'write') return '#/dictionary';
  return null;
}

function goBack(fallback) {
  if (navStack.length > 1) history.back();
  else if (fallback) location.hash = fallback;
}

function route() {
  if (cleanup) { cleanup(); cleanup = null; }
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  const hash = location.hash.slice(1) || '/';
  const [, page, arg, arg2] = hash.split('/');
  const inLesson = page === 'lesson' || page === 'session';
  tabs.hidden = inLesson;
  document.body.classList.toggle('in-lesson', inLesson);
  const tab = { word: 'dictionary', phrase: 'dictionary', write: 'none', session: 'review', lesson: 'learn' }[page] || page || 'learn';
  for (const a of tabs.querySelectorAll('a')) a.classList.toggle('active', a.dataset.tab === tab);
  window.scrollTo(0, 0);
  const a = arg ? decodeURIComponent(arg) : '';
  switch (page) {
    case 'lesson': return renderLesson(a);
    case 'review': return renderReviewHome();
    case 'session': return renderReviewSession(a);
    case 'dictionary': return renderDictionary(a, arg2 ? decodeURIComponent(arg2) : '');
    case 'word': return renderWord(a);
    case 'phrase': return renderPhrase(a);
    case 'write': return renderWritePractice(a, Number(arg2) || 0);
    case 'settings': return renderSettings();
    default: return renderHome();
  }
}

// ---------- Helpers ----------
function lessonUnlocked(id) {
  if (store.state.settings.unlockAll) return true;
  const list = allLessons();
  const i = list.findIndex(l => l.id === id);
  return i === 0 || (i > 0 && store.isDone(list[i - 1].id));
}

function nextLesson() {
  return allLessons().find(l => !store.isDone(l.id));
}

function playBtn(hz, { cls = '', label = '' } = {}) {
  return `<button class="play ${cls}" data-say="${escapeHtml(hz)}" aria-label="Play ${escapeHtml(hz)}">${SPEAKER}${label}</button>`;
}

function slowBtn(hz) {
  return `<button class="play slow" data-say="${escapeHtml(hz)}" data-slow="1" aria-label="Play slowly">${SLOW}</button>`;
}

view.addEventListener('click', e => {
  const gb = e.target.closest('[data-goback]');
  if (gb) { e.preventDefault(); goBack(gb.getAttribute('href')); return; }
  const h = e.target.closest('[data-hum]');
  if (h) { e.preventDefault(); e.stopPropagation(); playHum(Number(h.dataset.hum), h); return; }
  const b = e.target.closest('[data-say]');
  if (b) { e.preventDefault(); e.stopPropagation(); speak(b.dataset.say, b.dataset.slow ? { slow: true } : {}); return; }
  // Rows are not links (a play button inside a link doesn't receive taps on iPad), so they navigate here
  const row = e.target.closest('[data-href]');
  if (row) location.hash = row.dataset.href;
});
view.addEventListener('keydown', e => {
  const row = e.target.closest?.('[data-href]');
  if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); location.hash = row.dataset.href; }
});

/** Hum a tone melody and, if the element holds a tone line, draw it along with the sound. */
function playHum(tone, elm) {
  const line = elm?.querySelector('.hum-line') || elm?.closest('.meet-card')?.querySelector('.hum-line');
  if (line) {
    const len = line.getTotalLength() + 2;
    line.style.strokeDasharray = `${len} ${len}`;
    line.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: toneDuration(tone), easing: 'linear', fill: 'forwards' });
  }
  return humTone(tone);
}

const TONE_NAMES = { 1: '1st tone', 2: '2nd tone', 3: '3rd tone', 4: '4th tone', 5: 'neutral' };
/** Big tone line used on cards and options (viewBox 0 0 120 60). */
function humSvg(tone, cls = '') {
  return `<svg class="hum-svg t${tone} ${cls}" viewBox="0 0 120 60" aria-hidden="true">
    ${[1, 2, 3, 4, 5].map(l => `<line x1="6" x2="114" y1="${54 - (l - 1) * 11.5}" y2="${54 - (l - 1) * 11.5}" class="tc-grid"/>`).join('')}
    <path class="hum-line" d="${tonePath(tone)}" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function wordsUpTo(lessonId) {
  const out = [];
  for (const l of allLessons()) {
    for (const w of l.words || []) out.push(toWord(w, l.id));
    if (l.id === lessonId) break;
  }
  return out;
}

// ---------- Home / course map ----------
function renderHome() {
  const next = nextLesson();
  const done = allLessons().filter(l => store.isDone(l.id)).length;
  const total = allLessons().length;
  const due = store.dueWordIds().length;
  const streak = store.state.streak;
  const streakNow = streak.last === new Date().toDateString() || streak.last === new Date(Date.now() - 864e5).toDateString() ? streak.count : 0;

  let html = `
    <header class="top">
      <div>
        <h1 class="brand">${rubyHtml('中文', 'zhōng wén')} <span>Chinese from Zero</span></h1>
        <p class="muted">${done} of ${total} lessons done${streakNow ? ` · ${streakNow}-day streak` : ''}</p>
      </div>
    </header>`;

  if (next) {
    html += `<a class="hero" href="#/lesson/${next.id}">
      <span class="hero-k">${done ? 'Continue' : 'Start here'}</span>
      <span class="hero-t">Lesson ${next.id} · ${escapeHtml(next.title)}</span>
      <span class="hero-go">Go →</span></a>`;
  }
  if (due) html += `<a class="due-banner" href="#/review">${due} word${due > 1 ? 's' : ''} ready for review</a>`;

  for (const m of MODULES) {
    const mDone = m.lessons.length && m.lessons.every(l => store.isDone(l.id));
    html += `<section class="module ${m.soon ? 'soon' : ''}">
      <div class="module-head">
        <span class="module-n">${m.id.slice(1)}</span>
        <div><h2>${escapeHtml(m.title)} ${mDone ? `<span class="tick">${ICON.check}</span>` : ''}</h2><p class="muted">${escapeHtml(m.goal)}</p></div>
      </div>`;
    if (m.soon) {
      html += `<p class="soon-note">Coming soon</p>`;
    } else {
      html += '<ol class="lessons">';
      for (const l of m.lessons) {
        const isDone = store.isDone(l.id);
        const open = lessonUnlocked(l.id);
        const state = isDone ? 'done' : open ? 'open' : 'locked';
        const icon = isDone ? ICON.check : open ? ICON.play : ICON.lock;
        const inner = `<span class="l-ico">${icon}</span><span class="l-id">${l.id}</span><span class="l-t">${escapeHtml(l.title)}</span>`;
        html += `<li class="${state}">${open ? `<a href="#/lesson/${l.id}">${inner}</a>` : `<div>${inner}</div>`}</li>`;
      }
      html += '</ol>';
    }
    html += '</section>';
  }
  view.innerHTML = html;
}

// ---------- Lesson player ----------
function renderLesson(id) {
  const lesson = lessonById(id);
  if (!lesson) { location.hash = '#/'; return; }
  if (!lessonUnlocked(id)) {
    view.innerHTML = `<div class="center-msg"><p>Finish the previous lesson first.</p><a class="btn" href="#/">Back to lessons</a></div>`;
    return;
  }
  const steps = buildLessonSteps(lesson);
  runPlayer(steps, {
    title: `${lesson.id} · ${lesson.title}`,
    onFinish: ({ accuracy }) => {
      const ids = lesson.kind === 'sounds' || lesson.kind === 'tones' ? [] : (lesson.words || []).map(w => w[0]);
      store.completeLesson(lesson.id, accuracy, ids);
      const nxt = nextLesson();
      return { lesson, accuracy, next: nxt };
    },
  });
}

function buildLessonSteps(lesson) {
  if (lesson.kind === 'tones') return buildToneSteps(lesson);
  if (lesson.kind === 'sounds') return buildSoundSteps(lesson);
  if (lesson.kind === 'review') return buildReviewLessonSteps(lesson);

  const words = lesson.words.map(w => toWord(w, lesson.id));
  const pool = wordsUpTo(lesson.id);
  const steps = [];

  // 1. warm-up review of earlier words that are due
  const due = store.dueWordIds().map(i => WORD_BY_ID.get(i)).filter(w => w && w.lessonId !== lesson.id);
  for (const w of sample(due, 4)) steps.push(mcqStep(randomWordQuestion(w, pool), { review: w.id, warmup: true }));

  // 2. new words
  steps.push(infoStep(`<p class="kicker">New words</p><h2>${escapeHtml(lesson.title)}</h2><p class="muted">${words.length} new words. Tap any word to hear it again.</p>`));
  for (const w of words) steps.push(wordCardStep(w));

  // 3. pattern
  if (lesson.pattern) steps.push(patternStep(lesson.pattern));

  // 4. practice
  const ex = [];
  for (const w of words) ex.push(mcqStep(randomWordQuestion(w, pool)));
  ex.push(matchStep(sample(words, Math.min(4, words.length))));
  for (const [s, en] of sample(lesson.pattern?.examples || [], 2)) ex.push(buildStep(s, en, pool));
  steps.push(...shuffle(ex));

  // 5. write
  for (const ch of lesson.write || []) steps.push(writeStep(ch, lesson.writeNote?.includes(ch) ? lesson.writeNote : ''));

  // 6. dialogue
  if (lesson.dialogue) steps.push(dialogueStep(lesson.dialogue));
  return steps;
}

// ----- Lesson 0.1: tones, step by step -----
function buildToneSteps(lesson) {
  const steps = [];
  const tipRow = ([k, v, tone]) => `<dt class="tone-dt t${tone}">${toneContour(tone)}<span>${escapeHtml(k)}</span></dt><dd>${colorizeText(v)}</dd>`;
  steps.push(infoStep(`<p class="kicker">Sounds</p><h2>${escapeHtml(lesson.title)}</h2><p>${colorizeText(lesson.intro)}</p>
    <dl class="tips">${lesson.tips.map(tipRow).join('')}</dl>
    <p class="muted small color-note">${escapeHtml(lesson.colorNote)}</p>`));
  steps.push(meetTonesStep(lesson.meet));

  const toneOfChar = c => toneOfSyl(SOUND_PY[c]);
  for (const round of lesson.rounds) {
    steps.push(infoStep(`<p class="kicker">${escapeHtml(round.title)}</p><p>${escapeHtml(round.note)}</p>`));
    for (const [target, opts] of round.qs) {
      if (round.hum) {
        steps.push(mcqStep({
          kicker: round.title,
          prompt: `<p class="q">Which melody do you hear?</p><button class="play big prompt-hum" data-hum="${target}" aria-label="Play the melody">${SPEAKER}</button>`,
          autohum: target,
          options: opts.map(t => ({ html: `${humSvg(t, 'opt-hum')}<span class="opt-label t${t}">${TONE_NAMES[t]}</span>`, correct: t === target, sound: { hum: t } })),
          reveal: `<span class="t${target}">It was the ${TONE_NAMES[target]}</span> <button class="play" data-hum="${target}">${SPEAKER}</button>`,
        }));
      } else {
        const t = toneOfChar(target);
        steps.push(mcqStep({
          kicker: round.title,
          prompt: `<p class="q">Which tone do you hear?</p>${playBtn(target, { cls: 'big' })}<div class="row-c">${slowBtn(target)}</div>`,
          autoplay: target,
          options: opts.map(c => ({ html: `<span class="py-big">${pinyinHtml(SOUND_PY[c])}</span><span class="opt-label t${toneOfChar(c)}">${TONE_NAMES[toneOfChar(c)]}</span>`, correct: c === target, sound: { say: c } })),
          reveal: `It was ${rubyHtml(target, SOUND_PY[target])} <span class="t${t}">${TONE_NAMES[t]}</span> ${playBtn(target)}`,
        }));
      }
    }
  }
  return steps;
}

function toneOfSyl(py) {
  for (const [t, marks] of Object.entries({ 1: 'āēīōūǖ', 2: 'áéíóúǘ', 3: 'ǎěǐǒǔǚ', 4: 'àèìòùǜ' })) if ([...py].some(c => marks.includes(c))) return Number(t);
  return 5;
}

function meetTonesStep(meet) {
  return {
    kind: 'info',
    render(box, ctx) {
      box.innerHTML = `<div class="card"><p class="kicker">Meet the tones</p>
        <p class="muted">Tap each card to hear its melody, then the real syllables. Move your hand with the line: it really helps.</p>
        <button class="btn ghost play-all-tones">${ICON.play} Play all four melodies</button>
        <div class="meet-grid">${[1, 2, 3, 4].map(t => `<div class="meet-card t${t}">
          <button class="meet-hum" data-hum="${t}" aria-label="Play the ${TONE_NAMES[t]} melody">${humSvg(t)}</button>
          <div class="meet-name t${t}">${TONE_NAMES[t]}</div>
          <p class="meet-hint">${escapeHtml(meet[t].hint)}</p>
          <div class="meet-ex">${meet[t].examples.map(([py, hz, en]) => `<button class="chip meet-say" data-say="${hz}"><span class="t${t}">${escapeHtml(py)}</span> <span class="muted">${escapeHtml(en)}</span></button>`).join('')}</div>
        </div>`).join('')}</div></div>`;
      let stop = false;
      ctx.addCleanup(() => { stop = true; });
      box.querySelector('.play-all-tones').onclick = async () => {
        for (const t of [1, 2, 3, 4]) {
          if (stop) return;
          const card = box.querySelector(`.meet-card.t${t}`);
          card.classList.add('playing');
          await playHum(t, card);
          await new Promise(r => setTimeout(r, 450));
          card.classList.remove('playing');
        }
      };
      ctx.continueBtn("I've listened, let's practise");
    },
  };
}

function buildSoundSteps(lesson) {
  const steps = [];
  const tipRow = ([k, v, tone]) => tone
    ? `<dt class="tone-dt t${tone}">${toneContour(tone)}<span>${escapeHtml(k)}</span></dt><dd>${colorizeText(v)}</dd>`
    : `<dt>${colorizeText(k)}</dt><dd>${colorizeText(v)}</dd>`;
  steps.push(infoStep(`<p class="kicker">Sounds</p><h2>${escapeHtml(lesson.title)}</h2><p>${colorizeText(lesson.intro)}</p>
    <dl class="tips">${lesson.tips.map(tipRow).join('')}</dl>
    ${lesson.colorNote ? `<p class="muted small color-note">${escapeHtml(lesson.colorNote)}</p>` : ''}`));
  steps.push(soundGridStep(lesson.sounds));

  const ex = [];
  for (const set of lesson.toneSets || []) {
    for (const target of sample(set, 2)) {
      ex.push(mcqStep({
        prompt: `<p class="q">Which tone do you hear?</p>${playBtn(target, { cls: 'big' })}`,
        autoplay: target,
        options: set.map(c => ({ html: pinyinHtml(SOUND_PY[c]), correct: c === target, sound: { say: c } })),
        reveal: `${rubyHtml(target, SOUND_PY[target])}`,
      }));
    }
  }
  for (const pair of lesson.pairs || []) {
    const target = pair[Math.floor(Math.random() * 2)];
    ex.push(mcqStep({
      prompt: `<p class="q">Which one do you hear?</p>${playBtn(target, { cls: 'big' })}`,
      autoplay: target,
      options: pair.map(c => ({ html: pinyinHtml(SOUND_PY[c]), correct: c === target, sound: { say: c } })),
      reveal: rubyHtml(target, SOUND_PY[target]),
    }));
  }
  for (const [hz, right, wrong] of lesson.choices || []) {
    ex.push(mcqStep({
      prompt: `<p class="q">How is it actually pronounced?</p><div class="prompt-hz">${escapeHtml(hz)}</div>${playBtn(hz, { cls: 'big' })}`,
      autoplay: hz,
      options: shuffle([right, ...wrong]).map(p => ({ html: pinyinHtml(p), correct: p === right })),
      reveal: `<span class="py-big">${pinyinHtml(right)}</span>`,
    }));
  }
  // general "pick the sound you hear" from the lesson's samples
  const singles = lesson.sounds.filter(s => [...s[1]].length === 1);
  for (const target of sample(singles, Math.max(0, 10 - ex.length))) {
    const others = sample(singles.filter(s => s !== target), 3);
    ex.push(mcqStep({
      prompt: `<p class="q">Which sound is it?</p>${playBtn(target[1], { cls: 'big' })}`,
      autoplay: target[1],
      options: shuffle([target, ...others]).map(s => ({ html: pinyinHtml(s[0]), correct: s === target, sound: { say: s[1] } })),
      reveal: `${rubyHtml(target[1], target[0])} <span class="muted">${escapeHtml(target[2])}</span>`,
    }));
  }
  steps.push(...shuffle(ex));
  return steps;
}

function buildReviewLessonSteps(lesson) {
  const words = lesson.reviewOf.flatMap(id => (lessonById(id).words || []).map(w => toWord(w, id)));
  const steps = [infoStep(`<p class="kicker">Review</p><h2>${escapeHtml(lesson.title)}</h2><p>${colorizeText(lesson.intro)}</p>`)];
  const ex = sample(words, 10).map(w => mcqStep(randomWordQuestion(w, words)));
  ex.push(matchStep(sample(words, 4)));
  ex.push(matchStep(sample(words, 4)));
  const sentences = lesson.reviewOf.flatMap(id => lessonById(id).pattern?.examples || []);
  for (const [s, en] of sample(sentences, 3)) ex.push(buildStep(s, en, words));
  steps.push(...shuffle(ex));
  for (const ch of sample(lesson.write, 4)) steps.push(writeStep(ch, 'Write it from memory: try hiding the outline.'));
  steps.push(dialogueStep(lesson.dialogue));
  return steps;
}

/** Pick a question type for a word: listen→meaning, hanzi→meaning, meaning→hanzi. */
function randomWordQuestion(w, pool) {
  const others = sample(pool.filter(o => o.id !== w.id && o.hz !== w.hz && o.en !== w.en), 3);
  while (others.length < 3) {
    const extra = DICT[Math.floor(Math.random() * DICT.length)];
    if (extra.hz !== w.hz && !others.includes(extra)) others.push(extra);
  }
  const opts = shuffle([w, ...others]);
  const type = ['listen', 'read', 'recall'][Math.floor(Math.random() * 3)];
  const reveal = `${rubyHtml(w.hz, w.py)} <span class="muted">${escapeHtml(w.en)}</span>`;
  if (type === 'listen') {
    return { prompt: `<p class="q">What does this mean?</p>${playBtn(w.hz, { cls: 'big' })}`, autoplay: w.hz,
      options: opts.map(o => ({ html: escapeHtml(o.en), correct: o === w })), reveal };
  }
  if (type === 'read') {
    return { prompt: `<p class="q">What does this mean?</p><div class="prompt-hz">${rubyHtml(w.hz, w.py)}</div>${playBtn(w.hz)}`, autoplay: w.hz,
      options: opts.map(o => ({ html: escapeHtml(o.en), correct: o === w })), reveal };
  }
  return { prompt: `<p class="q">Choose the Chinese for</p><div class="prompt-en">“${escapeHtml(w.en)}”</div>`,
    options: opts.map(o => ({ html: `<span class="opt-hz">${rubyHtml(o.hz, o.py)}</span>`, correct: o === w, say: o.hz })), reveal, sayAfter: w.hz };
}

// ----- Step factories. Each step: { kind, scored, render(box, ctx) } ; ctx.done(correct) -----
function infoStep(html) {
  return { kind: 'info', render(box, ctx) { box.innerHTML = `<div class="card info">${html}</div>`; ctx.continueBtn(); } };
}

function wordCardStep(w) {
  return {
    kind: 'word',
    render(box, ctx) {
      box.innerHTML = `<div class="card word-card">
        <div class="wc-hz">${rubyHtml(w.hz, w.py)}</div>
        <div class="wc-py">${pinyinHtml(w.py)}</div>
        <div class="wc-en">${escapeHtml(w.en)}</div>
        <div class="row-c">${playBtn(w.hz, { cls: 'big' })}${slowBtn(w.hz)}</div>
      </div>`;
      setTimeout(() => speak(w.hz), 250);
      ctx.continueBtn();
    },
  };
}

function soundGridStep(sounds) {
  return {
    kind: 'info',
    render(box, ctx) {
      box.innerHTML = `<div class="card"><p class="kicker">Listen & repeat</p><p class="muted">Tap each sound and say it out loud.</p>
        <div class="sound-grid">${sounds.map(([py, hz, en]) => `<button class="sound" data-say="${hz}"><span class="s-py">${pinyinHtml(py)}</span><span class="s-hz">${hz}</span><span class="s-en">${escapeHtml(en)}</span></button>`).join('')}</div></div>`;
      ctx.continueBtn();
    },
  };
}

function patternStep(p) {
  return {
    kind: 'info',
    render(box, ctx) {
      box.innerHTML = `<div class="card"><p class="kicker">Pattern</p><h2 class="pattern-t">${escapeHtml(p.title)}</h2><p>${colorizeText(p.note)}</p>
        <ul class="examples">${p.examples.map(([s, en]) => {
          const t = parseSentence(s);
          return `<li><div class="ex-zh">${sentenceRuby(t)}</div><div class="ex-en">${escapeHtml(personalizeEn(en))}</div>${playBtn(sentenceText(t))}</li>`;
        }).join('')}</ul></div>`;
      ctx.continueBtn();
    },
  };
}

function mcqStep(q, { review = null, warmup = false } = {}) {
  return {
    kind: 'mcq', scored: true, review,
    render(box, ctx) {
      q = { ...q, options: shuffle(q.options) }; // new order on every attempt
      // Options never get their own play button: you answer by what you heard, not by matching sounds
      const optHtml = (o, i) => `<button class="opt" data-i="${i}">${o.html}</button>`;
      box.innerHTML = `<div class="card q-card">${warmup ? '<p class="kicker">Warm-up review</p>' : ''}${q.kicker ? `<p class="kicker">${escapeHtml(q.kicker)}</p>` : ''}${q.prompt}
        <div class="options ${q.options.length === 2 ? 'two' : ''} ${q.options.length === 3 ? 'three' : ''}">${q.options.map(optHtml).join('')}</div></div>`;
      if (q.autoplay) setTimeout(() => speak(q.autoplay), 300);
      if (q.autohum) setTimeout(() => playHum(q.autohum, box.querySelector('.prompt-hum')), 300);
      let answered = false;
      box.querySelector('.options').addEventListener('click', e => {
        const b = e.target.closest('.opt');
        if (!b || answered) return;
        const o = q.options[Number(b.dataset.i)];
        if (o.say && !q.autoplay) speak(o.say);
        answered = true;
        const ok = o.correct;
        b.classList.add(ok ? 'right' : 'wrong');
        if (!ok) box.querySelectorAll('.opt').forEach((x, i) => q.options[i].correct && x.classList.add('right'));
        if (q.sayAfter && ok) speak(q.sayAfter);
        ctx.feedback(ok, typeof q.reveal === 'function' ? q.reveal(o) : q.reveal);
      });
    },
  };
}

function matchStep(words) {
  return {
    kind: 'match', scored: true,
    render(box, ctx) {
      const left = shuffle(words), right = shuffle(words);
      box.innerHTML = `<div class="card q-card"><p class="q">Match the pairs</p><div class="match">
        <div class="col">${left.map(w => `<button class="m" data-id="${w.id}" data-side="l">${rubyHtml(w.hz, w.py)}</button>`).join('')}</div>
        <div class="col">${right.map(w => `<button class="m" data-id="${w.id}" data-side="r">${escapeHtml(w.en)}</button>`).join('')}</div>
      </div></div>`;
      let sel = null, errors = 0, matched = 0;
      box.querySelector('.match').addEventListener('click', e => {
        const b = e.target.closest('.m');
        if (!b || b.disabled) return;
        if (b.dataset.side === 'l') speak(WORD_BY_ID.get(b.dataset.id)?.hz || b.textContent);
        if (!sel || sel.dataset.side === b.dataset.side) {
          box.querySelectorAll('.m.sel').forEach(x => x.classList.remove('sel'));
          sel = b; b.classList.add('sel'); return;
        }
        if (sel.dataset.id === b.dataset.id) {
          for (const x of [sel, b]) { x.classList.remove('sel'); x.classList.add('ok'); x.disabled = true; }
          matched++;
          if (matched === words.length) ctx.feedback(errors === 0, null, { silentWrong: true });
        } else {
          errors++;
          const a = sel;
          for (const x of [a, b]) { x.classList.add('bad'); setTimeout(() => x.classList.remove('bad', 'sel'), 450); }
        }
        sel = null;
      });
    },
  };
}

function buildStep(sentence, en, pool) {
  const tokens = parseSentence(sentence);
  const wordsOnly = tokens.filter(t => !t.punct);
  return {
    kind: 'build', scored: true,
    render(box, ctx) {
      const distractors = sample(pool.filter(w => !wordsOnly.some(t => t.hz === w.hz)), 2).map(w => ({ hz: w.hz, py: w.py }));
      const bank = shuffle([...wordsOnly, ...distractors]).map((t, i) => ({ ...t, i }));
      box.innerHTML = `<div class="card q-card"><p class="q">Build the sentence</p><div class="prompt-en">“${escapeHtml(personalizeEn(en))}”</div>
        <div class="answer" aria-live="polite"></div>
        <div class="bank">${bank.map(t => `<button class="tile" data-i="${t.i}" data-pos="${wordsOnly.indexOf(wordsOnly.find(w => w.hz === t.hz && w.py === t.py))}">${rubyHtml(t.hz, t.py)}</button>`).join('')}</div>
        <button class="btn check" disabled>Check</button></div>`;
      const ans = box.querySelector('.answer');
      const check = box.querySelector('.check');
      const chosen = [];
      box.querySelector('.bank').addEventListener('click', e => {
        const b = e.target.closest('.tile'); if (!b || b.disabled) return;
        const t = bank[Number(b.dataset.i)];
        speak(t.hz);
        chosen.push(t); b.disabled = true;
        const a = document.createElement('button');
        a.className = 'tile in'; a.innerHTML = rubyHtml(t.hz, t.py);
        a.onclick = () => { chosen.splice(chosen.indexOf(t), 1); a.remove(); b.disabled = false; check.disabled = !chosen.length; };
        ans.appendChild(a);
        check.disabled = false;
      });
      check.addEventListener('click', () => {
        const got = chosen.map(t => t.hz).join('');
        const want = wordsOnly.map(t => t.hz).join('');
        const ok = got === want;
        box.querySelectorAll('.tile').forEach(t => { t.disabled = true; });
        check.hidden = true;
        speak(sentenceText(tokens));
        ctx.feedback(ok, `<div class="ex-zh">${sentenceRuby(tokens)}</div>`);
      });
    },
  };
}

/** Shared controls for a writing canvas: auto-play (optional), Skip, Watch, Again, Outline. */
function bindWriterUI(root, writer, status, { onMissing } = {}) {
  const skip = root.querySelector('[data-a=skip]');
  writer.opts.onMode = mode => {
    skip.hidden = mode !== 'animating';
    if (mode === 'animating') status.textContent = 'Watch the stroke order, or tap Skip (or just start writing).';
    if (mode === 'tracing') status.textContent = 'Now trace it, stroke by stroke.';
  };
  const watch = () => writer.animate().then(done => { if (done) writer.quiz(); });
  writer.ready.then(() => (store.state.settings.autoAnimate !== false ? watch() : writer.quiz()))
    .catch(() => { status.textContent = 'Stroke data is not available for this character yet.'; onMissing?.(); });
  root.querySelector('.row-c').addEventListener('click', e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'watch') watch();
    if (a === 'trace') writer.quiz();
    if (a === 'skip') writer.skipAnimation();
  });
  root.querySelector('[data-a=outline]').addEventListener('change', e => writer.setOutline(e.target.checked));
}

const WRITER_CONTROLS = (againLabel = 'Again') => `<div class="row-c w-controls">
  <button class="btn primary skip-anim" data-a="skip" hidden>Skip animation</button>
  <button class="btn ghost" data-a="watch">${ICON.play} Watch</button>
  <button class="btn ghost" data-a="trace">${ICON.pen} ${againLabel}</button>
  <label class="switch"><input type="checkbox" checked data-a="outline"> Outline</label></div>`;

function writeStep(ch, note) {
  return {
    kind: 'write',
    render(box, ctx) {
      const w = COURSE_WORDS.find(x => x.hz === ch) || DICT.find(x => x.hz === ch);
      const py = w && [...w.hz].length === 1 ? w.py : '';
      box.innerHTML = `<div class="card write-card"><p class="kicker">Write</p>
        <div class="write-head"><span class="w-char">${rubyHtml(ch, py)}</span>${playBtn(ch)}<span class="muted">${escapeHtml(w?.en || '')}</span></div>
        ${note ? `<p class="muted small">${colorizeText(note)}</p>` : ''}
        <div class="writer-box"></div>
        <p class="w-status muted small"></p>
        ${WRITER_CONTROLS('Trace')}</div>`;
      const status = box.querySelector('.w-status');
      const writer = new Writer(box.querySelector('.writer-box'), ch, {
        onComplete: ({ mistakes }) => {
          store.wroteChar(ch);
          status.textContent = mistakes ? `Done! ${mistakes} stroke${mistakes > 1 ? 's' : ''} needed another try.` : 'Perfect!';
          speak(ch);
          ctx.continueBtn('Continue');
        },
        onStroke: ({ correct }) => { if (!correct) status.textContent = 'Not quite: try that stroke again (start point and direction matter).'; else status.textContent = 'Good. Next stroke.'; },
      });
      ctx.addCleanup(() => writer.destroy());
      bindWriterUI(box, writer, status, { onMissing: () => ctx.continueBtn() });
      ctx.skipBtn();
    },
  };
}

function dialogueStep(lines) {
  return {
    kind: 'info',
    render(box, ctx) {
      box.innerHTML = `<div class="card"><p class="kicker">Dialogue</p><p class="muted">Listen to the whole conversation, then tap each line to repeat it.</p>
        <button class="btn ghost play-all">${ICON.play} Play all</button>
        <ul class="dialogue">${lines.map(([who, s, en]) => {
          const t = parseSentence(s);
          return `<li class="who-${who}"><span class="who">${who}</span><div class="bubble" data-say="${escapeHtml(sentenceText(t))}"><div class="ex-zh">${sentenceRuby(t)}</div><div class="ex-en">${escapeHtml(personalizeEn(en))}</div></div></li>`;
        }).join('')}</ul></div>`;
      let stop = false;
      ctx.addCleanup(() => { stop = true; });
      box.querySelector('.play-all').addEventListener('click', async () => {
        for (const [, s] of lines) {
          if (stop) return;
          const text = sentenceText(parseSentence(s));
          speak(text);
          await new Promise(r => setTimeout(r, 900 + text.length * 380));
        }
      });
      ctx.continueBtn();
    },
  };
}

// ----- Player -----
function runPlayer(steps, { title, onFinish, onAnswer }) {
  const queue = steps.map((s, i) => ({ ...s, uid: i }));
  const scoredTotal = queue.filter(s => s.scored).length;
  let firstTryRight = 0;
  const attempted = new Set();
  let idx = 0;
  let stepCleanups = [];

  view.innerHTML = `<div class="player">
    <div class="p-top"><a class="close" href="#/" aria-label="Close">✕</a><div class="bar"><i></i></div></div>
    <div class="p-body"></div>
    <div class="p-foot"></div></div>`;
  const body = $('.p-body', view), foot = $('.p-foot', view), bar = $('.bar i', view);

  function runCleanups() { stepCleanups.forEach(f => f()); stepCleanups = []; }
  cleanup = runCleanups;

  function show() {
    runCleanups();
    bar.style.width = `${Math.round((idx / queue.length) * 100)}%`;
    if (idx >= queue.length) return finish();
    const step = queue[idx];
    foot.innerHTML = '';
    foot.className = 'p-foot';
    body.scrollTop = 0;
    step.render(body, ctx(step));
  }

  function ctx(step) {
    return {
      addCleanup: f => stepCleanups.push(f),
      continueBtn(label = 'Continue') {
        foot.innerHTML = `<button class="btn primary next">${label}</button>`;
        foot.querySelector('.next').onclick = () => { idx++; show(); };
      },
      skipBtn() {
        if (foot.querySelector('.next')) return;
        foot.innerHTML = `<button class="btn ghost next">Skip</button>`;
        foot.querySelector('.next').onclick = () => { idx++; show(); };
      },
      feedback(ok, reveal, { silentWrong = false } = {}) {
        if (!attempted.has(step.uid)) { attempted.add(step.uid); if (ok) firstTryRight++; }
        if (step.review) { store.review(step.review, ok); }
        onAnswer?.(step, ok);
        if (!ok && !silentWrong && !step.retry) queue.push({ ...step, retry: true }); // one more try at the end
        foot.className = `p-foot fb ${ok ? 'ok' : 'no'}`;
        foot.innerHTML = `<div class="fb-msg"><strong>${ok ? pick(['Correct!', 'Nice!', 'Great!', '对! Right!']) : silentWrong ? 'Done, a few slips' : 'Not quite'}</strong>${reveal && !ok ? `<div class="fb-reveal">${reveal}</div>` : ''}</div>
          <button class="btn primary next">Continue</button>`;
        foot.querySelector('.next').onclick = () => { idx++; show(); };
      },
    };
  }

  function finish() {
    const accuracy = scoredTotal ? Math.round((firstTryRight / scoredTotal) * 100) : 100;
    const res = onFinish({ accuracy }) || {};
    bar.style.width = '100%';
    foot.innerHTML = '';
    foot.className = 'p-foot';
    body.innerHTML = `<div class="card done-card"><div class="done-mark">${ICON.check}</div><h2>${res.lesson ? 'Lesson complete' : 'Review complete'}</h2>
      <p class="muted">${escapeHtml(title || '')}</p>
      ${scoredTotal ? `<div class="score">${accuracy}%</div><p class="muted">right on the first try</p>` : ''}
      <div class="col-c">${res.next ? `<a class="btn primary" href="#/lesson/${res.next.id}">Next: ${res.next.id} ${escapeHtml(res.next.title)}</a>` : ''}
      <a class="btn ghost" href="#/">Back to lessons</a></div></div>`;
  }

  show();
}

function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

// ---------- Review ----------
function renderReviewHome() {
  const due = store.dueWordIds().filter(id => WORD_BY_ID.has(id));
  const learned = store.learnedWordIds().filter(id => WORD_BY_ID.has(id));
  view.innerHTML = `<header class="top"><h1>Review</h1></header>
    <div class="card center">
      <div class="score">${due.length}</div><p class="muted">word${due.length === 1 ? '' : 's'} due now · ${learned.length} learned in total</p>
      ${due.length ? `<a class="btn primary" href="#/session/due">Start review</a>` : `<p>Nothing due right now. Come back later.</p>`}
      ${learned.length ? `<a class="btn ghost" href="#/session/all">Practise all learned words</a>` : '<p class="muted small">Finish a lesson to start building your review deck.</p>'}
    </div>
    ${learned.length ? `<h2 class="section-t">Characters to write</h2><div class="char-chips">${[...new Set(allLessons().flatMap(l => store.isDone(l.id) ? l.write || [] : []))].map(c => `<a class="chip big" href="#/write/${encodeURIComponent(c)}">${c}</a>`).join('')}</div>` : ''}`;
}

function renderReviewSession(mode) {
  const ids = (mode === 'all' ? store.learnedWordIds() : store.dueWordIds()).filter(id => WORD_BY_ID.has(id));
  if (!ids.length) { location.hash = '#/review'; return; }
  const words = sample(ids, 15).map(id => WORD_BY_ID.get(id));
  const pool = store.learnedWordIds().map(id => WORD_BY_ID.get(id)).filter(Boolean);
  const steps = words.map(w => mcqStep(randomWordQuestion(w, pool), { review: w.id }));
  runPlayer(steps, { title: `${words.length} words reviewed`, onFinish: () => ({}) });
}

// ---------- Dictionary ----------
const dictState = { tab: 'words', q: '', topic: '', group: '', sort: 'logical', showAll: false };

function renderDictionary(sub = '', sub2 = '') {
  dictState.tab = sub === 'phrases' ? 'phrases' : sub === 'name' ? 'name' : 'words';
  dictState.topic = sub === 'topic' ? sub2 : '';
  dictState.showAll = sub === 'all';
  dictState.group = sub === 'phrases' ? sub2 : '';
  view.innerHTML = `<header class="top"><h1>Dictionary</h1><p class="muted">${DICT.length.toLocaleString('en')} words · ${PHRASES.length} phrases</p></header>
    <div class="dict-tools">
      <div class="seg dict-tabs"><button data-tab="words">Words</button><button data-tab="phrases">Phrases</button><button data-tab="name">My name</button></div>
      <input class="search" type="search" autocomplete="off" autocapitalize="off">
    </div>
    <div class="dict-body"></div>`;
  const body = $('.dict-body', view);
  const search = $('.search', view);
  const learned = new Set(store.learnedWordIds());
  const norm = t => stripTones(t).replace(/\s+/g, '');

  const tile = (id, label, hz, py, n, unit, attr) => `<button class="topic-tile" ${attr}="${id}">
      <span class="tt-hz">${rubyHtml(hz, py)}</span><span class="tt-en">${escapeHtml(label)}</span><span class="tt-n">${n} ${unit}</span></button>`;
  const wordRow = w => `<div class="d-row" role="link" tabindex="0" data-href="#/word/${encodeURIComponent(w.id)}">
      <span class="d-hz">${rubyHtml(w.hz, w.py)}</span>
      <span class="d-mid"><span class="d-py">${pinyinHtml(w.py)}</span><span class="d-en">${escapeHtml(w.en)}</span></span>
      <span class="d-tags">${learned.has(w.id) ? '<span class="learned" title="Learned">●</span>' : ''}${playBtn(w.hz, { cls: 'row-play' })}</span></div>`;
  const phraseRow = p => `<div class="p-row" role="link" tabindex="0" data-href="#/phrase/${encodeURIComponent(p.id)}">
      <div class="p-text"><div class="p-zh">${rubyHtml(p.hz, p.py)}</div><div class="p-en">${escapeHtml(p.en)}</div></div>
      ${playBtn(p.hz, { cls: 'row-play' })}</div>`;
  const backBar = (label, title) => `<div class="dict-back"><button class="btn ghost small" data-back>← ${label}</button>${title ? `<div class="dict-title">${title}</div>` : ''}</div>`;
  const sortSeg = () => `<div class="seg sort-seg"><button data-sort="logical">Logical</button><button data-sort="pinyin">A–Z pinyin</button><button data-sort="english">A–Z English</button></div>`;
  const wordCount = Object.fromEntries(TOPICS.map(([id]) => [id, DICT.filter(w => w.topic === id).length]));
  const phraseCount = Object.fromEntries(PHRASE_GROUPS.map(([id]) => [id, PHRASES.filter(p => p.group === id).length]));

  function sortedWords(items, grouped) {
    const logical = dictState.sort === 'logical';
    const key = w => (dictState.sort === 'english' ? w.en.toLowerCase().replace(/^(to|the|a) /, '') : norm(w.py));
    items = [...items].sort(logical ? (a, b) => a.ord - b.ord : (a, b) => key(a).localeCompare(key(b)));
    let html = '', group = '';
    for (const w of items) {
      if (grouped) {
        const t = TOPICS.find(t => t[0] === w.topic);
        const g = logical ? (t ? escapeHtml(t[1]) : 'Other') : (key(w)[0]?.toUpperCase() || '#');
        if (g !== group) { group = g; html += `<div class="letter${logical ? ' topic-h' : ''}">${g}</div>`; }
      }
      html += wordRow(w);
    }
    return html || '<p class="muted center">No words found.</p>';
  }

  function draw() {
    view.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === dictState.tab));
    search.hidden = dictState.tab === 'name';
    if (dictState.tab === 'name') { renderNameBuilder(body); return; }
    const words = dictState.tab === 'words';
    search.placeholder = words ? 'Search words or topics' : 'Search phrases or situations';
    const q = dictState.q.trim().toLowerCase();
    const qn = norm(q);
    let html = '';

    if (words) {
      if (q) {
        const topics = TOPICS.filter(([id, label, hz, py]) => label.toLowerCase().includes(q) || id.includes(q) || hz.includes(q) || (qn && norm(py).includes(qn)));
        const items = DICT.filter(w => w.hz.includes(q) || w.en.toLowerCase().includes(q) || (qn && norm(w.py).includes(qn)));
        if (topics.length) html += `<p class="hits-label">Topics</p><div class="topic-grid">${topics.map(([id, l, hz, py]) => tile(id, l, hz, py, wordCount[id], 'words', 'data-topic')).join('')}</div>`;
        html += `<p class="hits-label">Words <span class="muted">${items.length}</span></p>${sortedWords(items, false)}`;
      } else if (dictState.topic) {
        const t = TOPICS.find(t => t[0] === dictState.topic);
        html += backBar('All topics', `${rubyHtml(t[2], t[3])} <span>${escapeHtml(t[1])}</span> <span class="muted">${wordCount[t[0]]}</span>`);
        html += sortSeg() + sortedWords(DICT.filter(w => w.topic === t[0]), false);
      } else if (dictState.showAll) {
        html += backBar('Topics', '<span>All words</span>') + sortSeg() + sortedWords(DICT, true);
      } else {
        html += `<div class="grid-head"><p class="hits-label">Browse by topic</p><button class="btn ghost small" data-all>All words A–Z</button></div>
          <div class="topic-grid">${TOPICS.map(([id, l, hz, py]) => tile(id, l, hz, py, wordCount[id], 'words', 'data-topic')).join('')}</div>`;
      }
    } else {
      if (q) {
        const groups = PHRASE_GROUPS.filter(([id, label, hz, py]) => label.toLowerCase().includes(q) || hz.includes(q) || (qn && norm(py).includes(qn)));
        const items = PHRASES.filter(p => p.hz.includes(q) || p.en.toLowerCase().includes(q) || (qn && norm(p.py).includes(qn)));
        if (groups.length) html += `<p class="hits-label">Situations</p><div class="topic-grid">${groups.map(([id, l, hz, py]) => tile(id, l, hz, py, phraseCount[id], 'phrases', 'data-group')).join('')}</div>`;
        html += `<p class="hits-label">Phrases <span class="muted">${items.length}</span></p>${items.map(phraseRow).join('') || '<p class="muted center">No phrases found.</p>'}`;
      } else if (dictState.group) {
        const g = PHRASE_GROUPS.find(g => g[0] === dictState.group);
        html += backBar('All situations', `${rubyHtml(g[2], g[3])} <span>${escapeHtml(g[1])}</span>`);
        html += `<p class="muted small">Tap a phrase to see it word by word. The speaker plays it.</p>` + PHRASES.filter(p => p.group === g[0]).map(phraseRow).join('');
      } else {
        html += `<p class="hits-label">Choose a situation</p><div class="topic-grid">${PHRASE_GROUPS.map(([id, l, hz, py]) => tile(id, l, hz, py, phraseCount[id], 'phrases', 'data-group')).join('')}</div>`;
      }
    }
    body.innerHTML = html;
    body.querySelectorAll('[data-sort]').forEach(b => b.classList.toggle('on', b.dataset.sort === dictState.sort));
  }

  search.value = dictState.q;
  search.addEventListener('input', () => { dictState.q = search.value; draw(); });
  // Tabs replace the address (they are side by side, not "deeper"), so back never flips between tabs
  view.querySelector('.dict-tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-tab]'); if (!b) return;
    dictState.q = '';
    replaceHash(b.dataset.tab === 'words' ? '#/dictionary' : `#/dictionary/${b.dataset.tab}`);
  });
  const open = hash => { dictState.q = ''; scrollMemory.delete(hash); location.hash = hash; };
  body.addEventListener('click', e => {
    const t = e.target.closest('[data-topic]');
    const g = e.target.closest('[data-group]');
    const sortB = e.target.closest('[data-sort]');
    if (t) open(`#/dictionary/topic/${encodeURIComponent(t.dataset.topic)}`);
    else if (g) open(`#/dictionary/phrases/${g.dataset.group}`);
    else if (sortB) { dictState.sort = sortB.dataset.sort; draw(); }
    else if (e.target.closest('[data-all]')) open('#/dictionary/all');
    else if (e.target.closest('[data-back]')) goBack(parentOf(location.hash) || '#/dictionary');
  });
  draw();
}

// ---------- Phrase detail: the sentence, word by word ----------
const CJK_RE = /[㐀-鿿]/;
const DICT_BY_HZ = (() => {
  const m = new Map();
  for (const w of DICT) { if (!m.has(w.hz)) m.set(w.hz, []); m.get(w.hz).push(w); }
  return m;
})();

/** Split a phrase into dictionary words (longest match first). Unknown runs (e.g. names) stay together. */
function segmentPhrase(p) {
  const chars = [...p.hz];
  const syls = p.py.split(/\s+/).filter(Boolean);
  const out = [];
  let i = 0, si = 0, unknown = null;
  const flush = () => { if (unknown) { out.push(unknown); unknown = null; } };
  const name = [...getMyName().hz];
  while (i < chars.length) {
    if (!CJK_RE.test(chars[i])) { flush(); out.push({ punct: true, hz: chars[i] }); i++; continue; }
    if (name.length && chars.slice(i, i + name.length).join('') === name.join('')) {
      flush();
      out.push({ hz: name.join(''), py: syls.slice(si, si + name.length).join(' '), isName: true });
      i += name.length; si += name.length; continue;
    }
    let len = 0, entry = null;
    for (let L = Math.min(8, chars.length - i); L >= 1; L--) {
      const sub = chars.slice(i, i + L);
      if (sub.some(c => !CJK_RE.test(c))) continue;
      const cands = DICT_BY_HZ.get(sub.join(''));
      if (cands) {
        const py = syls.slice(si, si + L).join(' ');
        entry = cands.find(w => stripTones(w.py) === stripTones(py)) || cands[0];
        len = L;
        break;
      }
    }
    if (entry) {
      flush();
      out.push({ hz: chars.slice(i, i + len).join(''), py: syls.slice(si, si + len).join(' '), word: entry });
      i += len; si += len;
    } else {
      unknown = unknown || { hz: '', py: '' };
      unknown.hz += chars[i];
      unknown.py = (unknown.py ? unknown.py + ' ' : '') + syls[si];
      i++; si++;
    }
  }
  flush();
  return out;
}

function renderPhrase(id) {
  const p = PHRASES.find(x => x.id === id);
  if (!p) { location.hash = '#/dictionary'; return; }
  const group = PHRASE_GROUPS.find(g => g[0] === p.group);
  const inGroup = PHRASES.filter(x => x.group === p.group);
  const idx = inGroup.indexOf(p);
  const prev = inGroup[idx - 1], next = inGroup[idx + 1];
  const parts = segmentPhrase(p).filter(s => !s.punct);
  view.innerHTML = `<header class="top"><a class="back" data-goback href="#/dictionary/phrases/${p.group}">← ${escapeHtml(group?.[1] || 'Dictionary')}</a>
      <span class="muted small">${idx + 1} / ${inGroup.length}</span></header>
    <div class="card phrase-card">
      <div class="pc-zh">${rubyHtml(p.hz, p.py)}</div>
      <div class="pc-py">${pinyinHtml(p.py)}</div>
      <div class="pc-en">${escapeHtml(p.en)}</div>
      <div class="row-c">${playBtn(p.hz, { cls: 'big' })}${slowBtn(p.hz)}</div>
    </div>
    <h2 class="section-t">Word by word</h2>
    <div class="breakdown">${parts.map(s => {
      const inner = `<span class="bd-hz">${rubyHtml(s.hz, s.py)}</span>
        <span class="bd-mid"><span class="bd-py">${pinyinHtml(s.py)}</span><span class="bd-en">${s.word ? escapeHtml(s.word.en) : `<em>${s.isName ? 'your name' : 'name'}</em>`}</span></span>
        ${playBtn(s.hz, { cls: 'row-play' })}`;
      return s.word ? `<div class="bd-row" role="link" tabindex="0" data-href="#/word/${encodeURIComponent(s.word.id)}">${inner}</div>` : `<div class="bd-row">${inner}</div>`;
    }).join('')}</div>
    <div class="w-nav phrase-nav">
      ${prev ? `<a class="btn ghost" href="#/phrase/${encodeURIComponent(prev.id)}">← Previous</a>` : '<span></span>'}
      ${next ? `<a class="btn ghost" href="#/phrase/${encodeURIComponent(next.id)}">Next →</a>` : '<span></span>'}
    </div>`;
  setTimeout(() => speak(p.hz), 250);
}

// ---------- Chinese name builder (Dictionary → My name) ----------
function renderNameBuilder(body) {
  const st = store.state.settings;
  body.innerHTML = `<div class="card name-card">
      <p class="kicker">Your Chinese name</p>
      <p class="muted small">Chinese names are short: a one-character surname first, then a one- or two-character given name. Type your name in English or Russian letters.</p>
      <div class="name-form">
        <label>First name<input class="search name-first" autocomplete="given-name" value="${escapeHtml(st.nameFirst || '')}" placeholder="e.g. Iskander"></label>
        <label>Last name <span class="muted">(optional)</span><input class="search name-last" autocomplete="family-name" value="${escapeHtml(st.nameLast || '')}" placeholder="e.g. Karimov"></label>
      </div>
    </div>
    <div class="name-results"></div>`;
  const out = body.querySelector('.name-results');
  const first = body.querySelector('.name-first'), last = body.querySelector('.name-last');
  const draw = () => {
    store.setSetting('nameFirst', first.value.trim());
    store.setSetting('nameLast', last.value.trim());
    const r = first.value.trim() ? buildNames(first.value, last.value) : null;
    const mine = store.state.settings.myName;
    const useBtn = (hz, py) => mine && mine.hz === hz
      ? `<span class="btn small chosen">${ICON.check} Your name</span>`
      : `<button class="btn primary small use-name" data-use="${escapeHtml(hz)}" data-use-py="${escapeHtml(py)}" type="button">Use as my name</button>`;
    const current = mine ? `<div class="card name-current"><span class="muted small">Your name in phrases and lessons</span>
        <div class="no-head"><span class="no-hz">${rubyHtml(mine.hz, mine.py)}</span>${playBtn(mine.hz)}</div>
        <button class="btn ghost small" data-reset-name type="button">Go back to the sample name (伊斯坎德尔)</button></div>` : '';
    if (!r) { out.innerHTML = current + '<p class="muted center small">Your name options will appear here.</p>'; return; }
    const card = (v, i) => `<div class="card name-opt">
        <div class="no-head"><span class="no-hz">${rubyHtml(v.hz, v.py)}</span>${playBtn(v.hz)}</div>
        <div class="no-py">${pinyinHtml(v.py)}</div>
        <ul class="no-parts">${v.parts.map(p => `<li><span class="np-hz">${escapeHtml(p.hz)}</span> <span class="np-py">${pinyinHtml(p.py)}</span> <span class="muted">${escapeHtml(p.meaning)}</span></li>`).join('')}</ul>
        <div class="row-c wrap">${useBtn(v.hz, v.py)}<a class="btn ghost small" href="#/write/${encodeURIComponent(v.hz)}/0">${ICON.pen} Write it</a>
          <button class="btn ghost small" data-copy="${escapeHtml(v.hz)}" type="button">Copy</button></div>
        ${i === 0 ? `<p class="no-intro">${rubyHtml('我叫', 'wǒ jiào')}${rubyHtml(v.hz, v.py)}。 <span class="muted small">"My name is ${escapeHtml(v.py)}."</span> ${playBtn('我叫' + v.hz)}</p>` : ''}
      </div>`;
    const fullHz = r.full.hz + (r.fullLast ? '·' + r.fullLast.hz : '');
    const fullPy = r.full.py + (r.fullLast ? ' · ' + r.fullLast.py : '');
    out.innerHTML = `${current}<p class="hits-label">Short Chinese names</p>
      <div class="name-grid">${r.variants.map(card).join('')}</div>
      ${!last.value.trim() ? '<p class="muted small">Add your last name to get a Chinese surname as well.</p>' : ''}
      <p class="hits-label">Full sound spelling</p>
      <div class="card name-full"><div class="no-head"><span class="no-hz">${rubyHtml(r.full.hz, r.full.py)}${r.fullLast ? '<span class="punct">·</span>' + rubyHtml(r.fullLast.hz, r.fullLast.py) : ''}</span>${playBtn(fullHz.replace('·', ''))}</div>
        <div class="no-py">${fullPy.split(' ').map(x => (x === '·' ? '·' : pinyinHtml(x))).join(' ')}</div>
        <div class="row-c wrap">${useBtn(r.full.hz, r.full.py)}</div>
        <p class="muted small">This is how foreign names are written in Chinese news and documents: sound by sound, without meaning. It's accurate but long, so for everyday use most people pick a short name like the ones above.</p></div>`;
  };
  let t;
  body.querySelectorAll('input').forEach(inp => inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(draw, 150); }));
  out.addEventListener('click', async e => {
    const use = e.target.closest('[data-use]');
    if (use) {
      const raw = first.value.trim();
      const en = raw ? raw[0].toUpperCase() + raw.slice(1) : '';
      const n = { hz: use.dataset.use, py: use.dataset.usePy, en };
      store.setSetting('myName', n); setMyName(n); refreshPhrases();
      toast(`Phrases and lessons now use ${n.hz}`); draw(); return;
    }
    if (e.target.closest('[data-reset-name]')) { store.setSetting('myName', null); setMyName(null); refreshPhrases(); draw(); return; }
    const b = e.target.closest('[data-copy]'); if (!b) return;
    try { await navigator.clipboard.writeText(b.dataset.copy); toast('Copied ' + b.dataset.copy); } catch { toast(b.dataset.copy); }
  });
  draw();
}

function renderWord(id) {
  const w = WORD_BY_ID.get(id);
  if (!w) { location.hash = '#/dictionary'; return; }
  const t = TOPICS.find(t => t[0] === w.topic);
  const chars = [...new Set([...w.hz])];
  const lesson = w.lessonId ? lessonById(w.lessonId) : null;
  view.innerHTML = `<header class="top"><a class="back" data-goback href="${parentOf(location.hash) || '#/dictionary'}">← Back</a></header>
    <div class="card word-card">
      <div class="wc-hz">${rubyHtml(w.hz, w.py)}</div>
      <div class="wc-py">${pinyinHtml(w.py)}</div>
      <div class="wc-en">${escapeHtml(w.en)}</div>
      <div class="row-c">${playBtn(w.hz, { cls: 'big' })}${slowBtn(w.hz)}</div>
      <p class="muted small">${t ? escapeHtml(t[1]) : ''}${lesson ? ` · taught in lesson ${lesson.id}` : ''}</p>
    </div>
    <h2 class="section-t">Write the characters</h2>
    ${[...w.hz].length > 1 ? `<a class="btn primary write-word" href="#/write/${encodeURIComponent(w.hz)}/0">${ICON.pen} Write the whole word</a>` : ''}
    <div class="char-chips">${chars.map(c => `<a class="chip big" href="#/write/${encodeURIComponent(w.hz)}/${[...w.hz].indexOf(c)}">${c}</a>`).join('')}</div>`;
  setTimeout(() => speak(w.hz), 200);
}

// Write one character, or a whole word character by character (#/write/<text>/<index>).
function renderWritePractice(text, idx = 0) {
  const chars = [...text].filter(c => /[㐀-鿿]/.test(c));
  if (!chars.length) { history.back(); return; }
  const i = Math.min(Math.max(idx, 0), chars.length - 1);
  const ch = chars[i];
  const multi = chars.length > 1;
  const word = DICT.find(x => x.hz === text);
  const single = DICT.find(x => x.hz === ch);
  const syls = (word?.py || '').split(/\s+/).filter(Boolean);
  const chPy = single?.py || (syls.length === chars.length ? syls[i] : '');
  const go = n => replaceHash(`#/write/${encodeURIComponent(text)}/${n}`); // replace: Back still returns to the word

  const progress = multi ? `<div class="w-progress">
      <div class="w-word">${chars.map((c, k) => `<button class="w-step ${k === i ? 'cur' : ''} ${k < i ? 'done' : ''}" data-go="${k}">${rubyHtml(c, syls.length === chars.length ? syls[k] : '')}</button>`).join('')}</div>
      <p class="muted small">Character ${i + 1} of ${chars.length}${word ? ` · ${escapeHtml(word.en)}` : ''}</p>
    </div>` : '';

  view.innerHTML = `<header class="top"><a class="back" data-goback href="#/dictionary">← Back</a></header>
    <div class="card write-card">
      ${progress}
      <div class="write-head"><span class="w-char">${rubyHtml(ch, chPy)}</span>${playBtn(ch)}<span class="muted">${escapeHtml(single?.en || (!multi ? word?.en || '' : ''))}</span></div>
      <div class="writer-box"></div>
      <p class="w-status muted small"></p>
      ${WRITER_CONTROLS('Again')}
      ${multi ? `<div class="w-nav">
        <button class="btn ghost" data-nav="prev" ${i === 0 ? 'disabled' : ''}>← Previous</button>
        <button class="btn ghost" data-nav="next">${i === chars.length - 1 ? 'Finish' : 'Skip →'}</button>
      </div>` : ''}
    </div>`;

  const status = $('.w-status', view);
  const nextBtn = $('[data-nav=next]', view);
  const writer = new Writer($('.writer-box', view), ch, {
    onComplete: ({ mistakes }) => {
      store.wroteChar(ch);
      speak(ch);
      const how = mistakes ? `Done with ${mistakes} retr${mistakes > 1 ? 'ies' : 'y'}.` : 'Perfect!';
      if (!multi) { status.textContent = `${how} Tap "Again" to repeat.`; return; }
      $('.w-step.cur', view)?.classList.add('done');
      if (i < chars.length - 1) {
        status.textContent = `${how} Now the next character: ${chars[i + 1]}`;
        nextBtn.textContent = `Next: ${chars[i + 1]} →`;
      } else {
        status.textContent = `${how} You wrote the whole word ${text}.`;
        nextBtn.textContent = 'Finish';
        setTimeout(() => speak(text), 700);
      }
      nextBtn.classList.remove('ghost');
      nextBtn.classList.add('primary', 'pulse');
      nextBtn.focus({ preventScroll: true });
    },
    onStroke: ({ correct }) => { status.textContent = correct ? 'Good. Next stroke.' : 'Not quite: check the start point and direction.'; },
  });
  cleanup = () => writer.destroy();
  bindWriterUI(view, writer, status);
  if (multi) {
    $('.w-nav', view).addEventListener('click', e => {
      const n = e.target.closest('[data-nav]')?.dataset.nav;
      if (n === 'prev' && i > 0) go(i - 1);
      if (n === 'next') { if (i < chars.length - 1) go(i + 1); else history.back(); }
    });
    $('.w-word', view).addEventListener('click', e => {
      const b = e.target.closest('[data-go]');
      if (b && Number(b.dataset.go) !== i) go(Number(b.dataset.go));
    });
  }
}

// ---------- Settings ----------
function renderSettings() {
  const s = store.state.settings;
  const persisted = window.__persisted === true;
  const voices = chineseVoices();
  view.innerHTML = `<header class="top"><h1>Settings</h1></header>
    <div class="card settings">
      <label class="set-row"><span>Colour pinyin by tone<small>1 red · 2 green · 3 blue · 4 purple</small></span><input type="checkbox" data-k="toneColors" ${s.toneColors ? 'checked' : ''}></label>
      <label class="set-row"><span>Play stroke animation first<small>Off: go straight to writing (you can still tap Watch)</small></span><input type="checkbox" data-k="autoAnimate" ${s.autoAnimate !== false ? 'checked' : ''}></label>
      <label class="set-row"><span>Slow audio by default</span><input type="checkbox" data-k="slowAudio" ${s.slowAudio ? 'checked' : ''}></label>
      <label class="set-row"><span>Open all lessons<small>Skip the step-by-step lock</small></span><input type="checkbox" data-k="unlockAll" ${s.unlockAll ? 'checked' : ''}></label>
      <label class="set-row col"><span>Chinese voice</span>
        <select data-k="voiceURI">${voices.length ? voices.map(v => `<option value="${escapeHtml(v.voiceURI)}" ${v.voiceURI === s.voiceURI ? 'selected' : ''}>${escapeHtml(v.name)}</option>`).join('') : `<option>${hasSpeech() ? 'No Chinese voice found on this device' : 'Speech not supported'}</option>`}</select>
        <button class="btn ghost small test-voice" type="button">${SPEAKER} Test 你好</button>
        <span class="voice-info muted small"></span>
      </label>
    </div>
    <h2 class="section-t">Word notifications</h2>
    <div class="card settings notify-card"></div>
    <h2 class="section-t">Sync between devices</h2>
    <div class="card settings sync-card"></div>
    <h2 class="section-t">Progress</h2>
    <div class="card settings">
      <p class="muted small">Progress is saved on this device${persisted ? ' in protected storage' : ''}. You can also keep a backup file: export it here and import it on any device.</p>
      <div class="row-c wrap"><button class="btn ghost" data-act="export">Export progress</button>
      <label class="btn ghost">Import progress<input type="file" accept="application/json,.json" hidden data-act="import"></label>
      <button class="btn danger" data-act="reset">Reset progress</button></div>
    </div>
    <h2 class="section-t">App</h2>
    <div class="card settings">
      <div class="set-row"><span>Version ${APP_VERSION}<small>Pull down on any main screen to refresh, or tap here</small></span><button class="btn ghost small" data-act="reload" type="button">Reload app</button></div>
    </div>
    <p class="muted small credits">Stroke data: <a href="https://github.com/skishore/makemeahanzi" target="_blank" rel="noopener">Make Me a Hanzi</a> (Arphic Public License) via hanzi-writer-data. Audio: your device's Chinese voice.</p>`;

  view.querySelectorAll('[data-k]').forEach(inp => inp.addEventListener('change', () => {
    store.setSetting(inp.dataset.k, inp.type === 'checkbox' ? inp.checked : inp.value);
    applySettings();
  }));
  const showVoiceInfo = () => {
    const i = speechInfo();
    const el = $('.voice-info', view); if (!el) return;
    if (!i.supported) { el.textContent = 'This browser has no speech support.'; return; }
    const parts = [i.chinese.length ? `Chinese voices on this device: ${i.chinese.length} (using ${i.chosen || 'system default'})` : `No Chinese voice found (${i.total} voices in total). Add one in the device settings: Accessibility → Spoken Content → Voices → Chinese.`];
    if (i.lastError) parts.push(`Last problem: ${i.lastError}`);
    else if (i.lastStart) parts.push('Last test: the voice started playing.');
    el.textContent = parts.join(' · ');
  };
  $('.test-voice', view).onclick = () => { speak('你好'); setTimeout(showVoiceInfo, 1500); };
  showVoiceInfo();
  setTimeout(showVoiceInfo, 800); // voices load a moment after the page opens
  const onClick = e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'export') {
      const blob = new Blob([store.exportJSON()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `chinese-progress-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    if (act === 'reload') refreshApp();
    if (act === 'reset' && confirmInline(e.target.closest('[data-act]'))) {
      store.reset();
      if (sync.connected) sync.syncNow({ overwrite: true }); // otherwise the other devices' progress would come back
      applySettings(); cleanup?.(); renderSettings();
    }
  };
  view.addEventListener('click', onClick);
  const offStatus = renderSyncCard($('.sync-card', view));
  renderNotifyCard($('.notify-card', view));
  cleanup = () => { view.removeEventListener('click', onClick); offStatus(); };
  $('[data-act=import]', view).addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try { store.importJSON(await f.text()); applySettings(); cleanup?.(); renderSettings(); toast('Progress imported'); }
    catch { toast('That file is not a progress file'); }
  });
}

// ---------- Sync settings card ----------
function renderSyncCard(box) {
  const ago = t => {
    if (!t) return 'never';
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    return h < 24 ? `${h} h ago` : new Date(t).toLocaleDateString();
  };
  const draw = () => {
    if (!sync.connected) {
      box.innerHTML = `
        <p class="muted small">Keep the same progress on your iPad, phone and computer. It is saved in a private Gist on your GitHub account, which only you can see.</p>
        <ol class="sync-steps small">
          <li><a href="${TOKEN_URL}" target="_blank" rel="noopener">Create a GitHub token</a> (the "gist" permission is already ticked). Set Expiration to "No expiration", then tap Generate token.</li>
          <li>Copy the token and paste it below. Do the same on each device (you can reuse the same token).</li>
        </ol>
        <div class="sync-form"><input class="search token-input" type="password" placeholder="ghp_…" autocomplete="off" autocapitalize="off" spellcheck="false">
        <button class="btn primary small" data-sync="connect" type="button">Connect</button></div>
        <p class="sync-msg small"></p>`;
    } else {
      const st = sync.status;
      const label = { syncing: 'Syncing…', ok: `Synced ${ago(sync.lastSync)}`, offline: 'Offline', error: 'Sync problem', idle: `Last synced ${ago(sync.lastSync)}` }[st.state] || '';
      box.innerHTML = `
        <div class="set-row"><span>Connected as ${escapeHtml(sync.user)}<small class="sync-state ${st.state}">${label}</small></span>
          <button class="btn ghost small" data-sync="now" type="button" ${st.state === 'syncing' ? 'disabled' : ''}>Sync now</button></div>
        ${st.message ? `<p class="sync-msg small err">${escapeHtml(st.message)}</p>` : ''}
        <p class="muted small">Progress syncs automatically when you open the app, after each lesson or review, and when you leave the app.</p>
        <div class="row-c wrap"><button class="btn ghost small" data-sync="off" type="button">Disconnect this device</button></div>`;
    }
  };
  box.addEventListener('click', async e => {
    const a = e.target.closest('[data-sync]')?.dataset.sync;
    if (a === 'connect') {
      const input = box.querySelector('.token-input');
      const msg = box.querySelector('.sync-msg');
      const btn = e.target.closest('button');
      btn.disabled = true; msg.className = 'sync-msg small'; msg.textContent = 'Connecting…';
      try { await sync.connect(input.value); toast('Sync is on'); draw(); }
      catch (err) { msg.className = 'sync-msg small err'; msg.textContent = err.status === 401 ? 'GitHub did not accept this token. Check that you copied all of it.' : (err.message || 'Could not connect'); btn.disabled = false; }
    }
    if (a === 'now') sync.syncNow();
    if (a === 'off' && confirmInline(e.target.closest('button'))) { sync.disconnect(); draw(); }
  });
  draw();
  return sync.onStatus(() => { if (sync.connected) draw(); });
}

// ---------- Word notifications card ----------
async function renderNotifyCard(box) {
  const support = notify.supportStatus();
  const server = await notify.pushServer();
  let p = notify.prefs();
  const hours = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`);
  const timeSelect = (cls, val) => `<select class="${cls}">${hours.map(h => `<option ${h === val ? 'selected' : ''}>${h}</option>`).join('')}</select>`;
  const draw = (msg = '', err = false) => {
    p = notify.prefs();
    if (support === 'needs-install') {
      box.innerHTML = `<p class="muted small">On iPhone and iPad, notifications work only in the installed app. Add this app to your Home Screen (Share → Add to Home Screen), open it from there, and come back to this section.</p>`;
      return;
    }
    if (support === 'unsupported') { box.innerHTML = `<p class="muted small">This browser doesn't support notifications.</p>`; return; }
    if (!server) { box.innerHTML = `<p class="muted small">The notification server isn't set up yet. Once it is deployed from GitHub, notifications can be turned on here.</p>`; return; }
    box.innerHTML = `
      <p class="muted small">Get a word on your phone every so often: Chinese, pinyin and English. Tap the notification to open the word.</p>
      <label class="set-row"><span>Send me words</span><input type="checkbox" class="n-on" ${p.enabled ? 'checked' : ''}></label>
      <label class="set-row"><span>How often</span><select class="n-interval">${notify.INTERVALS.map(([v, l]) => `<option value="${v}" ${v === p.interval ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <div class="set-row"><span>Active hours<small>Time zone: ${escapeHtml(Intl.DateTimeFormat().resolvedOptions().timeZone)}</small></span>
        <span class="n-hours">${timeSelect('n-start', p.start)}<span class="muted">to</span>${timeSelect('n-end', p.end)}</span></div>
      <label class="set-row"><span>Which words</span><select class="n-source">
        <option value="all" ${p.source === 'all' ? 'selected' : ''}>Whole dictionary</option>
        <option value="learned" ${p.source === 'learned' ? 'selected' : ''}>My learned words</option></select></label>
      ${p.enabled ? `<div class="row-c wrap"><button class="btn ghost small n-test" type="button">Send a test word now</button></div>` : ''}
      <p class="sync-msg small ${err ? 'err' : ''}">${escapeHtml(msg)}</p>`;
  };
  const read = () => ({ ...notify.prefs(), interval: Number(box.querySelector('.n-interval').value), start: box.querySelector('.n-start').value, end: box.querySelector('.n-end').value, source: box.querySelector('.n-source').value });
  box.addEventListener('change', async e => {
    const msg = box.querySelector('.sync-msg');
    try {
      if (e.target.matches('.n-on')) {
        msg.textContent = e.target.checked ? 'Turning on…' : 'Turning off…';
        if (e.target.checked) { await notify.enableNotifications(read()); draw('Notifications are on. The first word comes after the chosen interval, inside your active hours.'); }
        else { await notify.disableNotifications(); draw('Notifications are off.'); }
      } else if (e.target.matches('select')) {
        await notify.updateNotifications(read());
        if (notify.prefs().enabled) msg.textContent = 'Saved.';
      }
    } catch (err) { draw(err.message || 'Something went wrong', true); }
  });
  box.addEventListener('click', async e => {
    if (!e.target.closest('.n-test')) return;
    const msg = box.querySelector('.sync-msg');
    msg.className = 'sync-msg small'; msg.textContent = 'Sending…';
    try { const r = await notify.sendTestNotification(); msg.textContent = r.ok ? `Sent: ${r.word}. It should appear in a few seconds.` : `The push service answered ${r.status}.`; }
    catch (err) { msg.className = 'sync-msg small err'; msg.textContent = err.message; }
  });
  draw();
}

// Two-tap confirmation instead of a blocking dialog
function confirmInline(btn) {
  if (btn.dataset.armed) return true;
  btn.dataset.armed = '1';
  const old = btn.textContent;
  btn.textContent = 'Tap again to confirm';
  setTimeout(() => { delete btn.dataset.armed; btn.textContent = old; }, 3000);
  return false;
}

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2400);
}

// ---------- Refresh (button + pull-to-refresh in the installed app) ----------
async function refreshApp() {
  document.body.classList.add('refreshing');
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.update();
      const sw = reg.installing || reg.waiting;
      if (sw) {
        // wait (max 6 s) for the new version to take over, so the reload shows it
        await new Promise(res => {
          const t = setTimeout(res, 6000);
          sw.addEventListener('statechange', () => { if (sw.state === 'activated') { clearTimeout(t); res(); } });
        });
      }
    }
  } catch { /* offline: just reload from cache */ }
  location.reload();
}

const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

(function pullToRefresh() {
  const THRESHOLD = 80;
  const ind = document.createElement('div');
  ind.className = 'ptr';
  ind.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  document.body.appendChild(ind);
  let startY = null, pull = 0;
  const blocked = el => el.closest('.writer, .player, .topic-chips, input, select, textarea');
  window.addEventListener('touchstart', e => {
    if (!isStandalone() || window.scrollY > 0 || e.touches.length !== 1 || blocked(e.target)) { startY = null; return; }
    startY = e.touches[0].clientY; pull = 0;
  }, { passive: true });
  window.addEventListener('touchmove', e => {
    if (startY === null) return;
    pull = Math.max(0, e.touches[0].clientY - startY);
    if (pull > 0 && window.scrollY <= 0) {
      const d = Math.min(pull * 0.5, THRESHOLD + 20);
      ind.style.transform = `translate(-50%, ${d}px) rotate(${pull * 2}deg)`;
      ind.style.opacity = Math.min(1, pull / THRESHOLD);
      ind.classList.toggle('ready', pull * 0.5 >= THRESHOLD * 0.75);
    }
  }, { passive: true });
  window.addEventListener('touchend', () => {
    if (startY === null) return;
    const go = pull * 0.5 >= THRESHOLD * 0.75;
    startY = null;
    if (go) { ind.classList.add('spin'); refreshApp(); return; }
    ind.style.transform = ''; ind.style.opacity = 0; ind.classList.remove('ready');
  });
})();

// ---------- Swipe from left to right = back ----------
(function swipeBack() {
  let st = null;
  const blocked = el => el.closest('.writer, input, select, textarea, .topic-chips');
  // Only in the installed app on iPhone/iPad: browsers and Android already have their own swipe-back,
  // and handling it twice would skip a screen.
  const enabled = () => notify.isIOS() && notify.isStandalone();
  window.addEventListener('touchstart', e => {
    st = null;
    if (!enabled() || e.touches.length !== 1 || document.body.classList.contains('in-lesson') || blocked(e.target)) return;
    const hash = location.hash || '#/';
    if (navStack.length < 2 && !parentOf(hash)) return; // nothing to go back to
    const t = e.touches[0];
    st = { x: t.clientX, y: t.clientY, time: Date.now(), hash, horizontal: null };
  }, { passive: true });
  window.addEventListener('touchmove', e => {
    if (!st) return;
    const t = e.touches[0];
    const dx = t.clientX - st.x, dy = t.clientY - st.y;
    if (st.horizontal === null && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) st.horizontal = Math.abs(dx) > Math.abs(dy) * 1.5 && dx > 0;
    if (st.horizontal) {
      view.style.transition = 'none';
      view.style.transform = `translateX(${Math.max(0, dx) * 0.35}px)`;
      view.style.opacity = String(1 - Math.min(dx, 300) / 900);
    }
  }, { passive: true });
  window.addEventListener('touchend', e => {
    if (!st) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - st.x, dy = t.clientY - st.y;
    const go = st.horizontal && dx > 80 && Math.abs(dy) < 60 && Date.now() - st.time < 900;
    if (st.horizontal) { // a plain tap must not change any styles, or Safari may swallow the tap
      view.style.transition = 'transform .2s ease, opacity .2s ease';
      view.style.transform = '';
      view.style.opacity = '';
    }
    // if the system already went back by itself, don't go back twice
    if (go && (location.hash || '#/') === st.hash) goBack(parentOf(st.hash));
    st = null;
  });
})();

// ---------- Storage protection and sync ----------
requestPersistentStorage().then(ok => { window.__persisted = ok; });
startAutoSync();
notify.startLearnedSync();
window.addEventListener('progress-synced', () => {
  // new progress arrived from another device: refresh the screen unless a lesson is running
  if (!document.body.classList.contains('in-lesson') && !location.hash.startsWith('#/settings') && !location.hash.startsWith('#/write')) route();
});

// ---------- Service worker ----------
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) location.reload(); });
}

route();
