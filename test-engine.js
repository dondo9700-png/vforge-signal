const path = require('path');
const TS = require('./engine.js');
require('./samples.js');
const S = globalThis.TALK_SAMPLES;

for (const s of S.conv) {
  const r = TS.analyzeConversation(s.text);
  console.log('\n=== ' + s.title + ' ===');
  console.log('type:', r.typeName, '| aff:', r.score, '| pp:', r.features.pp, '| temp:', r.features.temp);
  console.log('verdict:', r.verdict);
  console.log('stats:', r.stats.map(x => x.k + ' ' + x.v).join(' / '));
  r.evidences.forEach((e, i) => console.log(' ev' + (i + 1) + ':', e.k, e.v, '—', e.d));
  console.log('replies:', r.replies);
  console.log('features:', JSON.stringify({
    meCount: r.features.meCount, otherCount: r.features.otherCount, otherAvg: r.features.otherAvg, meAvg: r.features.meAvg,
    otherQ: r.features.otherQ, otherQRate: r.features.otherQRate, shortRate: r.features.shortRate, avoidRate: r.features.avoidRate,
    warmHits: r.features.otherWarmHits, warmRate: r.features.warmRate, warmth: +r.features.warmth.toFixed(2), interest: +r.features.interest.toFixed(2),
    effort: +r.features.effort.toFixed(2), avoidScore: +r.features.avoidScore.toFixed(2), initOther: r.features.initOther, initMe: r.features.initMe,
    hesitHits: r.features.hesitHits, avgReplyMin: r.features.avgReplyMin
  }));
}

console.log('\n--- single ---');
for (const m of S.single) {
  const r = TS.analyzeSingle(m, 'none');
  console.log(JSON.stringify(m), '=>', r.typeName, r.score + '%', '|', r.translation, '|', r.verdict);
  r.evidences.forEach(e => console.log('   ', e.k, e.v, '—', e.d));
}
for (const [m, c] of [['ㅇㅇ', 'after_read'], ['뭐해?', 'none'], ['보고 싶었어 ㅋㅋㅋㅋ', 'none'], ['나중에 연락할게', 'late'], ['어... 바빴어 ㅎㅎ', 'late'], ['그래', 'none'], ['우리 언제 만나?', 'first']]) {
  const r = TS.analyzeSingle(m, c);
  console.log(JSON.stringify(m), c, '=>', r.typeName, r.score + '%', '|', r.translation);
}

console.log('\n--- edge ---');
const plain = TS.parseConversation('주말에 뭐해?\n그냥 집에 있어\n나랑 영화 보러 갈래?\nㅋㅋㅋ 갑자기?');
console.log('plain parse:', plain.mode, plain.names, plain.messages.length);
const p2 = TS.parseConversation('2026-12-20 21:12:00, 민지 : 뭐해?\n2026-12-20 21:13:00, 이장원 : 너 보고 있었지 ㅋㅋ\n2026-12-20 21:20:00, 민지 : 그냥 보고 싶어서');
console.log('iso parse:', p2.mode, p2.names, p2.messages.map(m => m.name + '(' + m.ts + '): ' + m.text).join(' | '));
console.log('needs choice:', TS.needsSpeakerChoice(p2));
const r2 = TS.analyzeConversation(S.conv[0].text, { meName: '상대' });
console.log('swapped names -> meCount', r2.features.meCount, 'otherCount', r2.features.otherCount, 'aff', r2.score, r2.typeName);
const g1 = TS.parseConversation('민지: 뭐해?\n나: 그냥\n민지: 심심한데 나랑 놀래?');
console.log('generic:', g1.mode, g1.names, g1.messages.length);
console.log('empty:', TS.analyzeConversation('').error, TS.analyzeSingle('  ').error);
