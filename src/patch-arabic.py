#!/usr/bin/env python3
# Plain Egyptian Arabic command layer: every function reachable with no slash and no English.
# Private chat takes the bare phrases; groups need the "يا بكالوريا" prefix so chatter never fires.
import re, sys

P = '/downloads/recover/worker.template.js'
s = open(P, encoding='utf-8').read()
if 'ARA_HELP' in s:
    print('already patched'); sys.exit(0)

BLOCK = r'''
// ---------- plain Egyptian Arabic commands (no slash, no English) ----------
const ARA_HELP =
  '<b>تكلم معايا عربي عادي، من غير سلاش:</b>\n' +
  '• «ابدأ» أو «القائمة» — اختيار المسار والمواد\n' +
  '• «المواد» أو «غير المادة» — تختار مادة\n' +
  '• «سؤال» أو «امتحني» — سؤال جديد\n' +
  '• «تقدمي» أو «نتيجتي» — نتيجتك\n' +
  '• «نزّل 10 اسئله كيمياء» — امتحان (في الجروب اكتب «يا بكالوريا» قبلها)\n' +
  '• «امتحن نفسك» — اختبار المنهج كامل';
const ARA_TRACK_WORDS = [
  ['ادبي', 'arts-humanities'], ['اداره واعمال', 'business'], ['اداره و اعمال', 'business'],
  ['بيزنس', 'business'], ['هندسه وعلوم حاسب', 'engineering-computerscience'],
  ['هندسه و علوم حاسب', 'engineering-computerscience'], ['هندسه', 'engineering-computerscience'],
  ['طب وعلوم حياه', 'medicine-lifesciences'], ['طب و علوم حياه', 'medicine-lifesciences'],
  ['علوم حياه', 'medicine-lifesciences'], ['طب', 'medicine-lifesciences'],
];
const ARA_START = /^(?:ابدا|ابدا من الاول|ابدا المذاكره|يلا نبدا|نبدا|القائمه|المنيو|منيو|البدايه|سجلني|عايز ابدا|اختار مساري|مسار جديد|غير المسار|رجعت|من الاول|الرئيسيه)$/;
const ARA_SUBS = /^(?:المواد|قائمه المواد|مواد|غير الماده|اغير الماده|عايز اغير الماده|اختار ماده|ماده تانيه|غير الماده التخصصيه|اختار مادتي)$/;
const ARA_QUIZ = /^(?:سؤال|سؤال جديد|سؤال تاني|سؤال كمان|هات سؤال|هاتلي سؤال|عايز سؤال|اسالني|اسالني سؤال|امتحني|كمل|يلا سؤال|اختبرني سؤال)$/;
const ARA_PROGRESS = /^(?:تقدمي|نتيجتي|درجاتي|مستواي|انا فين|كام حليت|احصائياتي|النتيجه|نتيجتي ايه)$/;
const ARA_HELP_RE = /^(?:المساعده|اوامرك|الاوامر|اوامر البوت|ازاي استخدمك|ازاي استعمل البوت|تقدر تعمل ايه)$/;
function arabicIntent(text, isGroup) {
  let t = normAr(AR_DIGITS(text)).replace(/[؟?!.،]+$/, '').trim();
  const m = /^(?:يا\s+)?بكالوريا\s+([\s\S]+)$/.exec(t);
  if (m) t = m[1].trim();
  else if (isGroup) return null;
  if (ARA_START.test(t)) return { k: 'start' };
  if (ARA_SUBS.test(t)) return { k: 'subs' };
  if (ARA_QUIZ.test(t)) return { k: 'quiz' };
  if (ARA_PROGRESS.test(t)) return { k: 'progress' };
  if (ARA_HELP_RE.test(t)) return { k: 'help' };
  if (/(?:^|\s)(?:مسار|مساري)(?:\s|$)/.test(t) || /^(?:انا|عايز|ادخل|سجل)/.test(t)) {
    const tr = ARA_TRACK_WORDS.find(([w]) => t === w || t.endsWith(' ' + w));
    if (tr) return { k: 'track', v: tr[1] };
  }
  const sb = /^(?:ماده|عايز ماده|اختار ماده|انا في ماده)\s+([\s\S]+)$/.exec(t);
  if (sb) return { k: 'subject', v: sb[1] };
  return null;
}
async function runArabic(env, msg, a) {
  const chat = msg.chat.id;
  if (a.k === 'start') return onStart(env, chat);
  if (a.k === 'subs') return onSubs(env, chat);
  if (a.k === 'quiz') { const st = await getState(env, chat); return serveQuestion(env, chat, st); }
  if (a.k === 'progress') return onProgress(env, chat);
  if (a.k === 'help') return send(env, chat, CAPS + '\n\n' + ARA_HELP);
  if (a.k === 'track') return onTrack(env, chat, a.v);
  if (a.k === 'subject') {
    const r = resolveSubject(a.v);
    if (!r.sid) return send(env, chat, 'مش لاقي المادة دي. المواد: ' + Object.values(SUBJ).join('، '));
    return onSubject(env, chat, r.sid);
  }
  return null;
}
'''

anchor = 'function parseBatchGroup(text) {'
assert s.count(anchor) == 1
s = s.replace(anchor, BLOCK.strip('\n') + '\n' + anchor)

disp = "    if (msg.chat.type !== 'private' && msg.reply_to_message && !text.startsWith('/')) {"
assert s.count(disp) == 1
hook = ("    if (!text.startsWith('/')) {\n"
        "      const ara = arabicIntent(text, msg.chat.type !== 'private');\n"
        "      if (ara) { await runArabic(env, msg, ara); return new Response('ok'); }\n"
        "    }\n")
s = s.replace(disp, hook + disp)

old_help = "else if (cmd === '/help') await send(env, chat, CAPS);"
assert s.count(old_help) == 1
s = s.replace(old_help, "else if (cmd === '/help') await send(env, chat, CAPS + '\\n\\n' + ARA_HELP);")
old_caps = "else if (CAPS_RE.test(text)) await send(env, chat, CAPS);"
assert s.count(old_caps) == 1
s = s.replace(old_caps, "else if (CAPS_RE.test(text)) await send(env, chat, CAPS + '\\n\\n' + ARA_HELP);")

open(P, 'w', encoding='utf-8').write(s)
print('patched worker.template.js')
