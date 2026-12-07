# Baccalaureate study bot (Telegram, Cloudflare Workers)

A Telegram quiz and study bot for the Egyptian Baccalaureate, second secondary year. It runs on the Cloudflare free tier as one Worker. This repo holds the code only. It does not hold the question bank, any book text, or any key.

## What it does
- /start lets a student pick a track and a subject, then serves multiple-choice questions, grades them, and shows the stored explanation with a page citation.
- Free-text questions get an answer grounded in book passages, with a provider chain: Gemini, then Cloudflare Workers AI, then Groq, then OpenRouter, then a clean Arabic "try again" message.
- Photo questions use a vision model, then match the text to a stored question.
- In a group: "نزل 5 اسئله برمجه" or `/exam كيمياء 10` posts quiz-type polls with the correct option marked.
- Plain Egyptian Arabic, no slash and no English: "ابدأ" or "القائمة" for the menu, "المواد" or "غير المادة" for subjects, "سؤال" or "امتحني" for the next question, "تقدمي" or "نتيجتي" for progress, "مادة الكيمياء" to pick a subject, "امتحن نفسك" for the full exam link. In a group the same words work behind "يا بكالوريا", so ordinary chatter never triggers them. Slash commands remain as a fallback.

## Architecture
The Worker is built, not hand-written. `src/worker.template.js` is the base. A chain of idempotent patch scripts in `src/` (patch.py, patch-ai.py, patch-prov.py, patch-bundle.py, patch-webapp.py, patch-youtube.py, patch-exam.py, patch-numwords.py, patch-group.py, patch-arabic.py, patch-bundlefirst.py, patch-d1free.py) turns a baseline Worker into the version that reads questions and book passages from the bundle instead of a database. `scripts/build.mjs` then embeds the question index, the question bank and the grounding passages into one JavaScript file.

Why: the D1 free tier allows 5 million row reads a day. Serving questions and searching passages from the bundle uses none. D1 is still used for per-student progress, and the bot degrades (no saved progress) rather than failing when D1 is down.

Two patches make that concrete. `patch-bundlefirst.py` makes retrieval ask the bundle first and touch the D1 full-text index only when the bundle has nothing, and drops the outage message that used to stop free-text questions. `patch-d1free.py` lets a free-text question be answered from the whole bundle when the D1 breaker is open and no subject is known, instead of asking the student to pick a subject first; the footer names the book and pages used. Measured with a D1 stub that throws on every call: ten answer taps in a row were all graded, a free-text question came back with its page citations, and a group trigger delivered its polls, all with zero D1 calls once the breaker opened.

## Free-tier limits that shaped it
- D1: 5M rows read and 100k rows written per day, reset at 00:00 UTC.
- Workers: 100k requests per day. Script size limit 64 MiB uncompressed (check the current Cloudflare docs).
- Groq and OpenRouter free models have daily token caps, so free-text answers are limited; quiz and grading are not.

## Build and deploy (you supply your own data)
You need a question dump (`{n, id, data, k, ev, qt}` per line) and passage files (`{book, subject, page, text, part}` per line). Neither is in this repo.

To add your own material: `src/import-exam.py` and `src/import-portal.py` turn exam HTML files (single exam, or a multi-subject portal) of the shape `const QUESTIONS = [[stem, [options], keyIndex, explanation], ...]` into dump rows (it dedupes against the dump you give it), and `src/build-book.py` with `src/repair-book.py` turn a PDF into passage rows, including the workaround for Chrome-printed PDFs whose Arabic text layer comes out in visual order.
1. Copy `deploy/wrangler.toml`, fill in `YOUR_D1_DATABASE_ID` and `YOUR_KV_NAMESPACE_ID`.
2. Set Worker secrets: BOT_TOKEN, GEMINI_KEY (up to three), GROQ_KEY, OPENROUTER_KEY. Use `wrangler secret put`.
3. Replace the placeholders at the top of `src/worker.template.js` (DEBUG_TOKEN, CHANNEL_LINK) and the three app URLs.
4. `node scripts/build.mjs --dump dump.jsonl --chunks none --exclude-book none --merge a.jsonl,b.jsonl --subject-map scripts/submap.json --out dist/worker.js`
5. `scripts/gate.sh <build-log> dist/worker.js` must print GATE PASS, then `wrangler deploy`.
6. Tests run on synthetic data: `node tests/test.mjs`, `tests/test-ai.mjs`, `tests/test-retrieval.mjs`.
Paths in the scripts assume the original working directory and may need editing.

## Content
Question text and book passages are third party educational material and are not included.
