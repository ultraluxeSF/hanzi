# Chinese from Zero

A personal, step-by-step Mandarin course as a Progressive Web App (PWA).
Open it in Safari or Chrome and choose **Add to Home Screen**: it then runs full-screen like an app and works offline.

## Features

- Sequential lessons: each one unlocks after the previous one is finished
- Pinyin above every character, coloured by tone (can be turned off in Settings)
- Audio for every word and sentence (normal and slow), using the device's Chinese voice
- Stroke-order animation and tracing with finger, mouse or Apple Pencil (pressure-sensitive, palm rejection)
- Exercises: listen → meaning, read → meaning, meaning → hanzi, match pairs, build the sentence, tone recognition
- Spaced-repetition review deck
- Dictionary: 1,350+ words in 41 topics (browse as a grid, search words and topics, sort logically or A–Z) and 118 beginner phrases in 11 situations
- Progress saved on the device, with export/import to move between iPad and phone

## Structure

```
index.html            app shell
manifest.webmanifest  PWA manifest (name, icons, full-screen)
sw.js                 service worker (offline cache) — bump VERSION on every release
css/style.css         all styles
js/app.js             screens, lesson player, exercises
js/course.js          course content (modules, lessons, words, patterns, dialogues)
js/dictionary.js      dictionary topics and words (more words in js/dictionary-more.js)
js/phrases.js         beginner phrases by situation
js/tonehum.js         synthesised tone melodies for the tones lesson
js/sync.js            progress sync through a private GitHub Gist
js/writer.js          stroke-order trainer
js/audio.js           audio playback (recorded files first, then device voice)
js/storage.js         progress, spaced repetition, settings
data/chars/           stroke data for each character used
audio/                optional recorded mp3 files (audio/<hanzi>.mp3, listed in audio/index.json)
```

## Adding content

- New lesson: add an entry to a module's `lessons` in `js/course.js`. Sentences use the `汉字:pīn yīn/` token format.
- New dictionary word: add a line `汉字 | pīn yīn | English` under a topic in `js/dictionary.js`.
- New characters need stroke data in `data/chars/` (one JSON file per character, listed in `data/chars/index.json`).

## Credits

Stroke data from [Make Me a Hanzi](https://github.com/skishore/makemeahanzi) (Arphic Public License),
packaged by [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data).

UI font: [Poppins](https://github.com/itfoundry/Poppins) (SIL Open Font License 1.1, see `fonts/OFL.txt`), extended here
as "Poppins Pinyin" with the pinyin letters it lacks (ǎ ǐ ǒ ǔ ǖ ǘ ǚ ǜ), built from Poppins' own glyphs.

## Word notifications

A small Cloudflare Worker (`worker/`) sends a word (Chinese, pinyin, English) as a push notification on the
rhythm chosen in Settings (every 30 min to every 4 hours), only inside the chosen active hours.

- Encryption (RFC 8291) and VAPID (RFC 8292) are implemented with Web Crypto in `worker/src/webpush.js`, no libraries.
- Subscriptions are stored in a KV namespace (`hanzi-push-subs`); VAPID keys are created on first use and kept there.
- `.github/workflows/deploy-push.yml` deploys it. It needs the repository secrets `CLOUDFLARE_API_TOKEN`
  (template "Edit Cloudflare Workers") and `CLOUDFLARE_ACCOUNT_ID`, and writes the Worker address to `push-config.json`.
- On iPhone/iPad notifications work only in the app installed on the Home Screen (iOS 16.4+).
