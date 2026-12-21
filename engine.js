/*!
 * VFORGE 톡시그널 — 카톡 시그널 판독 엔진
 * 100% 브라우저 로컬 실행. 서버 전송·저장 없음.
 * (c) VFORGE 만의 오리지널 도구
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TalkSignal = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ───────────────────────── 사전 ───────────────────────── */

  var ME_ALIASES = { '나': 1, '나(me)': 1, 'me': 1, 'Me': 1, 'ME': 1, '본인': 1, '내': 1, '나야': 1 };

  var SHORT_DRY = {
    'ㅇㅇ': 1, 'ㅇ': 1, 'ㅋ': 1, 'ㅋㅋ': 1, 'ㅎㅎ': 1, 'ㅎ': 1, '응': 1, '엉': 1, '넹': 1, '넵': 1,
    '어': 1, '웅': 1, '네': 1, '예': 1, '옙': 1, 'ㅇㅋ': 1, '오키': 1, '아': 1, '음': 1, '흠': 1,
    '그렇구나': 1, '그렇네': 1, '그래': 1, '몰라': 1, '바빠': 1, 'ㄱㄱ': 1, '옼': 1, '오': 1, '엄': 1
  };

  // 호감 표현: 무게 3(직구) / 2(챙김·관심) / 1(가벼운 관심)
  var WARM_WORDS = [
    ['보고싶', 3], ['보고 싶', 3], ['사랑해', 3], ['사랑', 3], ['좋아해', 3], ['설레', 3], ['생각나', 3], ['생각 났', 3], ['보고파', 3], ['안고싶', 3],
    ['뭐해', 2], ['뭐하', 2], ['먹었', 2], ['잘자', 2], ['꿀잠', 2], ['조심히', 2], ['잘 들어가', 2], ['기대돼', 2], ['기대', 2], ['예쁘', 2], ['이쁘', 2], ['귀엽', 2],
    ['고마워', 2], ['고맙', 2], ['수고', 2], ['힘내', 2], ['아프지', 2], ['괜찮아', 2], ['걱정', 2], ['언제 볼', 2], ['만나고 싶', 2], ['데려다', 3], ['보고싶어', 3],
    ['같이', 1], ['우리', 1], ['만나', 1], ['약속', 1], ['시간 돼', 1], ['시간돼', 1], ['땡겨', 1], ['땡기', 1], ['좋은 아침', 1], ['일어났', 1], ['잘 어울', 1], ['먹고 싶', 1],
    ['어때', 1], ['볼래', 1], ['갈래', 1], ['놀자', 1], ['재밌', 1], ['좋아', 1], ['생각했', 1], ['궁금', 1]
  ];

  // 회피·방어 표현
  var AVOID_WORDS = [
    ['바쁘', 2], ['바빠', 2], ['바빴', 2], ['나중에', 2], ['시간 없', 2], ['못 만나', 2], ['생각해볼', 2], ['애매', 2], ['글쎄', 2], ['몰라', 2],
    ['귀찮', 2], ['피곤', 1], ['졸려', 1], ['잊었', 1], ['늦어서', 1], ['연락 못', 2], ['별로', 1], ['상관없', 2], ['좀 그래', 1], ['정신없', 1], ['미안', 1]
  ];

  var HESIT_WORDS = ['애매', '생각해볼', '해볼게', '볼게', '나중', '글쎄', '모르겠', '좀', '고민', '어떨까'];

  var BRUSH_WORDS = ['그렇구나', '그렇네', '아 그래', '알겠어', '그래', '흠', '음', '별로', '그냥', '그런가', '오케이', 'ㅇㅇ'];

  var INDIRECT_Q = [
    /뭐\s*(해|하|먹|볼|입|함)/,
    /(밥|아침|점심|저녁|뭐).{0,6}먹었/,
    /어디\s*(가|감|야|있)/,
    /(언제|누구|왜)\s*(볼|만나|와|오|야|에|지|해)/,
    /(했|갔|먹|봤|왔|샀|잤|일어났|끝났)어/,
    /(어때|어떄|괜찮니|할래\?)/,
    /(볼래|갈래|할래|먹을래)/,
    /(시간\s*돼|시간\s*되)/,
    /(뭐\s*볼|뭐\s*먹|뭐\s*할)/
  ];

  var CONCRETE_RE = /(언제|몇\s*시|시간\s*돼|시간\s*되|만나|보자|가자|어디서|볼래|갈래|할래|약속|예약)/;
  var EXCUSE_RE = /(바빴|바빠|바쁘|나중에|정신없|늦었|미안|잊었|피곤|졸려|시간 없)/;

  var EMOJI_RE = /\p{Extended_Pictographic}/gu;
  var EMOTICON_TOKEN_RE = /\(\s*(이모티콘|emoticon)\s*\)/gi;

  /* ───────────────────────── 유틸 ───────────────────────── */

  function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function round1(x) { return Math.round(x * 10) / 10; }

  function matchWords(text, dict) {
    // 겹치는 단어는 긴 것부터 지워가며 한 번만 센다
    var work = text;
    var hits = 0, weight = 0;
    var found = [];
    var sorted = dict.slice().sort(function (a, b) { return b[0].length - a[0].length; });
    for (var i = 0; i < sorted.length; i++) {
      var w = sorted[i][0];
      if (work.indexOf(w) !== -1) {
        var parts = work.split(w);
        var c = parts.length - 1;
        hits += c;
        weight += c * sorted[i][1];
        if (found.indexOf(w) === -1) found.push(w);
        work = parts.join('§');
      }
    }
    return { hits: hits, weight: weight, words: found };
  }

  function countList(text, list) {
    var n = 0, found = [];
    for (var i = 0; i < list.length; i++) {
      if (text.indexOf(list[i]) !== -1) { n++; found.push(list[i]); }
    }
    return { n: n, found: found };
  }

  function countEmoji(text) {
    var m = text.match(EMOJI_RE);
    var n = m ? m.length : 0;
    var e = text.match(EMOTICON_TOKEN_RE);
    if (e) n += e.length;
    n += (text.match(/[♥♡]/g) || []).length;
    return n;
  }

  function countLaugh(text) {
    var runs = text.match(/ㅋ{2,}|ㅎ{2,}|하하|히히|헤헤/g);
    var chars = (text.match(/[ㅋㅎ]/g) || []).length;
    return { msgs: runs ? runs.length : 0, chars: chars };
  }

  function isShortReply(text) {
    var t = String(text || '').trim().replace(/[\s.,?!~…]+/g, '');
    if (!t) return true;
    if (/^[ㅋㅎ]+$/.test(t)) return t.length <= 2;
    if (/^[ㅠㅜ]+$/.test(t)) return t.length <= 2;
    var core = t.replace(/[ㅋㅎㅠㅜ]+$/g, '');
    if (SHORT_DRY[core]) return true;
    return core.length <= 1;
  }

  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  /* ───────────────────────── 파서 ───────────────────────── */

  var RE_DATE_HEADER = /^(\d{4}년\s*\d{1,2}월\s*\d{1,2}일|\d{4}[-./]\s*\d{1,2}[-./]\s*\d{1,2}\.?|\d{1,2}월\s*\d{1,2}일|(월|화|수|목|금|토|일)요일)(\s|$)/;
  var RE_ISO = /^(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})\.?\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*,?\s*([^:]{1,24}?)\s*:\s?(.*)$/;
  var RE_AMPM = /^(오전|오후)\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*,?\s*([^:]{1,24}?)\s*:\s?(.*)$/;
  var RE_BRACKET = /^\[(오전|오후)?\s*([0-9]{1,2}:[0-9]{2})\]\s*([^:]{1,24}?)\s*:\s?(.*)$/;
  var RE_GENERIC = /^([^:\n]{1,14}?)\s*:\s?(.*)$/;
  var RE_TIMELESS_AMPM = /^(오전|오후)\s*\d{1,2}:\d{2}\s*,?\s*([^:]{1,24}?)\s*:\s?(.*)$/;

  function cleanName(n) {
    return String(n || '').replace(/^\[|\]$/g, '').replace(/\s+/g, ' ').trim().replace(/^@/, '');
  }

  function parseConversation(raw) {
    var text = String(raw || '').replace(/\r/g, '').replace(/\u200b/g, '');
    var lines = text.split('\n').map(function (l) { return l.trim(); }).filter(function (l) { return l.length > 0; });
    var out = { messages: [], names: [], mode: 'none', note: '', hasTime: false };
    if (!lines.length) return out;

    // 1) 시간이 붙은 카톡 내보내기 형식인지 먼저 확인
    var timedCount = 0;
    for (var i = 0; i < lines.length; i++) {
      if (RE_ISO.test(lines[i]) || RE_AMPM.test(lines[i]) || RE_BRACKET.test(lines[i])) { timedCount++; }
    }

    var msgs = [];
    var hasTime = false;
    var dayBase = 0, prevMin = null, isoDayBase = null;
    var lastDateKey = null;

    function pushMsg(name, body, ts) {
      name = cleanName(name);
      if (!name) return;
      msgs.push({ name: name, text: String(body == null ? '' : body).trim(), ts: (ts == null ? null : ts), day: dayBase });
    }

    if (timedCount > 0) {
      out.mode = 'labeled';
      for (var j = 0; j < lines.length; j++) {
        var line = lines[j];
        if (RE_DATE_HEADER.test(line) && line.indexOf(':') === -1) {
          if (msgs.length) dayBase++;
          prevMin = null; isoDayBase = null; lastDateKey = null;
          continue;
        }
        var m = RE_ISO.exec(line);
        if (m) {
          var y = +m[1], mo = +m[2], d = +m[3], hh = +m[4], mm = +m[5];
          var dayIdx = Math.floor(Date.UTC(y, mo - 1, d) / 86400000);
          pushMsg(m[6], m[7], dayIdx * 1440 + hh * 60 + mm);
          dayBase = dayIdx; prevMin = hh * 60 + mm; isoDayBase = dayIdx; hasTime = true;
          continue;
        }
        m = RE_AMPM.exec(line);
        if (m) {
          var ap = m[1], h2 = +m[2] % 12 + (ap === '오후' ? 12 : 0), m2 = +m[3];
          var min2 = h2 * 60 + m2;
          if (prevMin != null && min2 < prevMin - 90) dayBase++;
          pushMsg(m[4], m[5], dayBase * 1440 + min2);
          prevMin = min2; hasTime = true;
          continue;
        }
        m = RE_BRACKET.exec(line);
        if (m) {
          var ap3 = m[1], hm = m[2].split(':'), h3 = +hm[0], m3 = +hm[1];
          if (ap3) h3 = h3 % 12 + (ap3 === '오후' ? 12 : 0);
          var min3 = h3 * 60 + m3;
          if (prevMin != null && min3 < prevMin - 90) dayBase++;
          pushMsg(m[3], m[4], dayBase * 1440 + min3);
          prevMin = min3; hasTime = true;
          continue;
        }
        // 시간 없는 줄: '이름 : 메시지'면 붙이고, 아니면 직전 메시지의 줄바꿈으로
        var g = RE_GENERIC.exec(line);
        if (g && g[1].trim().length <= 12 && !/\s{2,}/.test(g[1])) {
          pushMsg(g[1], g[2], null);
        } else if (msgs.length) {
          msgs[msgs.length - 1].text += '\n' + line;
        }
      }
    } else {
      // 2) '이름: 메시지' 형식 시도
      var cand = {}, candLines = 0, allOk = true;
      for (var k = 0; k < lines.length; k++) {
        if (RE_DATE_HEADER.test(lines[k]) && lines[k].indexOf(':') === -1) continue;
        var gm = RE_GENERIC.exec(lines[k]);
        if (gm && gm[1].trim().length <= 12) {
          cand[cleanName(gm[1])] = (cand[cleanName(gm[1])] || 0) + 1;
          candLines++;
        } else {
          allOk = false;
        }
      }
      var candNames = Object.keys(cand);
      var looksLabeled = candLines > 0 && candNames.length <= 6 &&
        (allOk || candLines / lines.length >= 0.65) &&
        (candNames.length >= 2 || candNames.some(function (n) { return ME_ALIASES[n]; }) || cand[ candNames[0] ] >= 2);

      if (looksLabeled && allOk) {
        out.mode = 'labeled';
        for (var a = 0; a < lines.length; a++) {
          var ga = RE_GENERIC.exec(lines[a]);
          if (ga) pushMsg(ga[1], ga[2], null);
          else if (msgs.length) msgs[msgs.length - 1].text += '\n' + lines[a];
        }
      } else {
        // 3) 이름 없이 줄바꿈만: 번갈아 말한 것으로 읽는다
        out.mode = 'plain';
        out.note = "이름 표시가 없어서 번갈아 말한 걸로 읽었어. '나: 메시지' 줄로 붙여넣으면 훨씬 정확해.";
        var turn = 0;
        for (var b = 0; b < lines.length; b++) {
          if (RE_DATE_HEADER.test(lines[b]) && lines[b].indexOf(':') === -1) continue;
          pushMsg(turn % 2 === 0 ? '상대' : '나', lines[b], null);
          turn++;
        }
      }
    }

    out.messages = msgs;
    out.hasTime = hasTime;
    var seen = {};
    out.names = msgs.map(function (x) { return x.name; }).filter(function (n) { return seen[n] ? false : (seen[n] = true); });
    return out;
  }

  function detectMeAlias(names) {
    for (var i = 0; i < names.length; i++) if (ME_ALIASES[names[i]]) return names[i];
    return null;
  }

  function needsSpeakerChoice(parsed) {
    if (!parsed || parsed.mode === 'plain' || parsed.messages.length === 0) return false;
    if (detectMeAlias(parsed.names)) return false;
    return parsed.names.length >= 2;
  }

  /* ───────────────────────── 통계 ───────────────────────── */

  function computeBlocks(msgs) {
    var blocks = [];
    var prevTs = null;
    for (var i = 0; i < msgs.length; i++) {
      var m = msgs[i];
      var isNew = i === 0 || (m.ts != null && prevTs != null && (m.ts - prevTs) >= 240);
      if (isNew) blocks.push({ init: m.side, last: m.side });
      else blocks[blocks.length - 1].last = m.side;
      if (m.ts != null) prevTs = m.ts;
    }
    return blocks;
  }

  function sideStats(msgs, side) {
    var list = msgs.filter(function (m) { return m.side === side; });
    var st = {
      count: list.length, chars: 0, q: 0, indirect: 0, short: 0, warmHits: 0, warmWeight: 0, warmWords: [],
      avoidHits: 0, avoidWords: [], hesit: 0, emojiMsgs: 0, emojiCount: 0, laughMsgs: 0, laughChars: 0,
      doubleExtra: 0, brushHits: 0
    };
    for (var i = 0; i < list.length; i++) {
      var t = list[i].text || '';
      var compact = t.replace(/\s+/g, '');
      st.chars += compact.length;
      if (/[?？]/.test(t)) st.q++;
      else if (INDIRECT_Q.some(function (r) { return r.test(t); })) st.indirect++;
      if (isShortReply(t)) st.short++;
      var w = matchWords(t, WARM_WORDS);
      st.warmHits += w.hits; st.warmWeight += w.weight;
      w.words.forEach(function (x) { if (st.warmWords.indexOf(x) === -1) st.warmWords.push(x); });
      var av = matchWords(t, AVOID_WORDS);
      st.avoidHits += av.hits;
      av.words.forEach(function (x) { if (st.avoidWords.indexOf(x) === -1) st.avoidWords.push(x); });
      var hs = countList(t, HESIT_WORDS);
      st.hesit += hs.n;
      var br = countList(t, BRUSH_WORDS);
      st.brushHits += br.n;
      var em = countEmoji(t);
      if (em > 0) st.emojiMsgs++;
      st.emojiCount += em;
      var lg = countLaugh(t);
      if (lg.msgs > 0) st.laughMsgs++;
      st.laughChars += lg.chars;
    }
    return st;
  }

  /* ───────────────────────── 유형 사전 ───────────────────────── */

  var TYPES = {
    sure: {
      name: '확신의 썸', emoji: '💘', tone: '#ff5c7a',
      desc: '서로 관심 있다는 신호가 꾸준히 오가는 단계. 이대로 가면 고백은 시간문제.',
      verdicts: [
        '이 정도면 썸이 아니라 예약 발송 직전이야. 고백 타이밍만 재는 중.',
        "질문도 선톡도 다 오가. 상대 머릿속엔 이미 '우리'라는 단어가 돌아다니는 중."
      ],
      replies: [
        '지금 괜히 설레는데, 이 흐름대로 주말에 진짜 보자 ㅋㅋ',
        '너 질문 하나하나가 다 귀여운데 본인은 알고 있어?'
      ]
    },
    straight: {
      name: '직진 사랑꾼', emoji: '🔥', tone: '#ff6b4a',
      desc: '시그널을 아끼지 않는 쪽. 먼저 연락하고, 묻고, 표현한다.',
      verdicts: [
        '시그널을 보내는 게 아니라 그냥 직진 중이야. 망설이다 차일 뻔했네.',
        '먼저 연락하고 먼저 묻고 먼저 챙긴다. 이건 좋아하는 게 아니라 좋아하는 티를 내는 중.'
      ],
      replies: [
        '이 정도로 직진해주는데 내가 어떻게 안 좋아하겠어 ㅋㅋ',
        '오늘 바로 보자. 굳이 주말까지 기다릴 필요 있나 싶어서.'
      ]
    },
    quiet: {
      name: '무뚝뚝 진심형', emoji: '🧊', tone: '#7dd3fc',
      desc: '표현은 서툴어도 먼저 연락하고 챙기는 건 다 하는 타입.',
      verdicts: [
        '말은 3자인데 질문은 다 해와. 표현이 서툰 진심러 — 답은 이미 나와 있어.',
        '이모티콘 0개, 챙김 100개. 말투는 차가운데 신경은 다 써놓은 사람.'
      ],
      replies: [
        '말투는 차가운데 챙겨주는 건 다 해주네 ㅋㅋㅋ 귀엽다 진짜',
        '주말에 시간 된다고 했으니 내가 맛있는 거 사갈게. 기대해.'
      ]
    },
    fish: {
      name: '낚시성 어장', emoji: '🎣', tone: '#f59e0b',
      desc: '말은 다정한데 먼저 묻거나 만나자는 행동은 없는 상태.',
      verdicts: [
        '말은 다정한데 손은 안 움직여. 이건 관심이 아니라 관리야.',
        'ㅋㅋㅋ와 이모지는 넘치는데 질문은 없어. 어장 한 칸 예약 완료.'
      ],
      replies: [
        'ㅇㅇ 나도 지금 좀 바빠서 이따 연락할게~',
        '말은 예쁜데 행동이 안 따라오네 ㅋㅋ 나는 진지한 사람 만날래'
      ]
    },
    pushpull: {
      name: '밀당 고수', emoji: '😏', tone: '#f472b6',
      desc: '호감은 있는데 결정을 미루는 중. 줄다리기가 길어지면 지치는 타입.',
      verdicts: [
        '밀고 당기는 건 좋은데, 그 줄 끝을 쥔 게 상대라서 문제야. 확신이 없어 더 피곤한 관계.',
        "'좋아'라고 해놓고 '애매하긴 한데'. 마음이 없는 게 아니라 결정을 안 하는 중."
      ],
      replies: [
        'ㅋㅋㅋ 애매한 거 나도 싫어해서 딱 정하자. 토요일 저녁 7시 어때? 안 되면 말해주고!',
        '밀당은 여기까지. 나는 확실한 게 좋으니까 다음 약속은 네가 잡아줘.'
      ]
    },
    cold: {
      name: '식어가는 권태형', emoji: '🥀', tone: '#94a3b8',
      desc: '대화를 이어가는 쪽이 나 하나뿐. 답장은 하지만 마음은 덜 담겨 있다.',
      verdicts: [
        '답장이 늦는 게 아니라 마음이 먼저 퇴근했어. 단답은 읽씹의 예고편.',
        "질문 0개에 'ㅇㅇ' 연타. 열심히 치는 쪽은 나뿐인데, 이 대화는 이미 1인칭이야."
      ],
      replies: [
        '바빠 보이니까 이번 주는 각자 쉬자. 연락하고 싶어지면 먼저 톡 줘.',
        '오늘 나도 내 일 할게. 시간 되면 편하게 연락해.'
      ]
    },
    buddy: {
      name: '친구지간 안전빵', emoji: '🫡', tone: '#a3e635',
      desc: '웃음은 많지만 설레는 표현은 없는 편한 친구 사이.',
      verdicts: [
        'ㅋㅋㅋㅋ은 많은데 설렘은 0. 편한 친구 칸에 딱 정착한 사이.',
        '대화는 즐거운데 호감 표현은 안 보여. 지금은 제일 편한 사람일 뿐.'
      ],
      replies: [
        'ㅋㅋㅋㅋ 아 진짜 웃기다 너, 다음에 밥 한 번 먹자 내가 맛집 알려줄게',
        '아무튼 오늘 얘기 너무 웃겼고, 스탠바이 하다가 내가 톡할게 ㅋㅋ'
      ]
    },
    ghost: {
      name: '핑계형 잠수', emoji: '🏃', tone: '#818cf8',
      desc: "바쁘다는 말이 반복되는 상태. 진짜인지 핑계인지는 다음 연락이 가른다.",
      verdicts: [
        '바빠서가 아니라 우선순위에서 밀린 거야. 핑계가 반복되면 그게 답.',
        '연락은 되는데 늘 사정이 먼저 나와. 바쁜 게 아니라 마음이 잠깐 잠수 탄 거.'
      ],
      replies: [
        '오케이 바쁜 거 알겠고, 시간 될 때 먼저 연락 줘.',
        '그렇게 바쁘면 내가 밥이라도 사갈게. 언제 시간 돼?'
      ]
    },
    incoming: {
      name: '들어오는 썸', emoji: '🫶', tone: '#fb7185',
      desc: '상대가 더 적극적이다. 먼저 연락하고 더 길게 쓰는 쪽이 상대.',
      verdicts: [
        '상대가 더 푹 빠졌어. 선톡도 질문도 다 오는데 내가 의심만 하고 있는 관계.',
        '먼저 연락하고 더 길게 쓰는 건 상대 쪽. 칼자루는 내 손에 있음.'
      ],
      replies: [
        '그렇게 먼저 연락해주니까 나도 괜히 웃게 되네 ㅋㅋ',
        '나도 너 보고 싶었는데 말을 못 했네. 오늘 시간 돼?'
      ]
    },
    neutral: {
      name: '알쏭달쏭 중립', emoji: '🤔', tone: '#c4b5fd',
      desc: '신호가 반반 섞여 있어 한 번 더 지켜봐야 하는 상태.',
      verdicts: [
        '시그널이 반반 섞여서 아직 판독 불가. 한 번 더 톡을 까봐야 색이 나와.',
        '적극도 소극도 아님. 상대도 지금 내 눈치를 보고 있을 확률이 꽤 큼.'
      ],
      replies: [
        'ㅋㅋㅋㅋ 너 알다가도 모르겠다 진짜',
        '그냥 직접 물어볼게. 나한테 관심 있어? 솔직하게 ㅋㅋ'
      ]
    },
    notenough: {
      name: '판독 데이터 부족', emoji: '📭', tone: '#9ca3af',
      desc: '메시지가 너무 적어서 통계라고 부르기 민망한 수준.',
      verdicts: [
        '대화가 너무 짧아. 이건 판독이 아니라 찍기라서 미안해.',
        '표본이 너무 적어. 몇 마디만 더 나누고 다시 돌려줘.'
      ],
      replies: [
        '일단 톡 좀 더 나눠보자 ㅋㅋ 내가 판독을 제대로 해줄게',
        '이건 아직 모르겠다. 좀 더 대화하고 다시 물어봐줘.'
      ]
    }
  };

  var SINGLE_TYPES = {
    wall: {
      name: '빙벽 모드', emoji: '🧊', tone: '#94a3b8',
      desc: '답장은 왔지만 온도가 없는 한 마디.',
      verdicts: [
        '답장은 했지만 마음은 아직 안 왔어. 지금은 감정 소비할 때가 아님.',
        '최소한의 확인 사인. 이 한 마디에 의미를 부여하면 나만 피곤해짐.'
      ],
      replies: [
        'ㅇㅇ 알겠어~ 이따 연락해!',
        '그렇구나, 바쁜 거 알겠어. 시간 될 때 톡 줘.'
      ]
    },
    bait: {
      name: '어장 한 칸', emoji: '🎣', tone: '#f59e0b',
      desc: '답장은 해주는데 다음은 내 몫이 아닌 느낌.',
      verdicts: [
        '답장은 해주는데 다음은 내 몫이 아닌 느낌. 이 한 마디로는 진심이 안 읽혀.',
        '확인은 해줬지만 관심은 안 보임. 어장 한 칸에 걸려 있을 확률.'
      ],
      replies: [
        'ㅇㅇ 나도 지금 바빠서 이따 연락할게~',
        '그렇구나. 그럼 다음에 시간 될 때 말해줘.'
      ]
    },
    busy: {
      name: '진짜 바쁜 현실인간', emoji: '🏃', tone: '#818cf8',
      desc: '핑계라기보다 진짜 일이 터졌을 확률이 높은 톤.',
      verdicts: [
        '핑계라기보다 진짜 일이 터졌을 확률. 다만 진심은 다음 행동에서 갈려.',
        '바쁘다는 말은 맞는 거 같은데, 미안한 마음이 보이는지가 관전 포인트.'
      ],
      replies: [
        '아 그렇구나, 바쁠 땐 연락 못 해도 돼. 대신 끝나면 꼭 톡 줘!',
        '오케이, 밥은 챙겨 먹고 무리하지 마.'
      ]
    },
    shy: {
      name: '소극적 관심', emoji: '🫣', tone: '#fda4af',
      desc: '짧아도 관심은 있는 톤. 부담 안 주려고 아낀 답장.',
      verdicts: [
        '짧아도 관심은 있는 톤. 부담 안 주려고 한 마디만 던진 거 같아.',
        '적극적이진 않은데 빈말은 아님. 한 번 더 굴려보면 답 나옴.'
      ],
      replies: [
        'ㅎㅎ 그랬구나. 오늘은 어땠어?',
        '그럼 나도 하나 물어볼게. 주말에 뭐 해?'
      ]
    },
    waiting: {
      name: '은근 기다렸음', emoji: '⏰', tone: '#fb7185',
      desc: '답장에 온도가 살아 있다. 은근히 알림 기다린 티.',
      verdicts: [
        '답장에 온도가 살아 있어. 은근히 알림 기다린 티 나는 한 마디.',
        '말끝이 살짝 들떠 있어. 지금 이 흐름에 답장 한 번 더 밀어주면 됨.'
      ],
      replies: [
        'ㅋㅋㅋ 나도 폰 보고 있었어. 너는 뭐 해?',
        '오 좋은데? 그거 나도 같이 해도 돼?'
      ]
    },
    straight: {
      name: '직진 신호', emoji: '🔥', tone: '#ff6b4a',
      desc: '관심 숨기기를 포기한 한 마디.',
      verdicts: [
        '관심 숨기는 걸 포기한 한 마디. 여기서 답장 늦으면 상대가 조바심 내.',
        '이건 해석할 것도 없어. 마음 다 보이는 중이니까 바로 답장해.'
      ],
      replies: [
        'ㅋㅋㅋ 나도 보고 싶었어. 언제 볼까?',
        '오늘 시간 돼? 나 지금 너 보러 나갈 준비 중이야.'
      ]
    }
  };

  /* ───────────────────────── 대화 분석 ───────────────────────── */

  function hashPick(arr, seedStr) {
    var h = 0;
    for (var i = 0; i < seedStr.length; i++) h = (h * 31 + seedStr.charCodeAt(i)) >>> 0;
    return arr[h % arr.length];
  }

  function evidenceConversation(f) {
    var cands = [];
    var pct = Math.round(f.otherQRate * 100);

    // 질문
    var qImpact = f.otherQ === 0 ? 10 : (pct >= 30 ? 9 : 6);
    cands.push({
      impact: qImpact,
      k: '질문 비율',
      v: '상대 ' + pct + '%',
      d: f.otherQ === 0
        ? '상대 메시지 ' + f.otherCount + '개 중 물음표가 하나도 없었어. 궁금하면 묻게 되는 게 사람인데, 관심을 거의 안 내비친 거임.'
        : (pct >= 30
          ? '상대 메시지 ' + f.otherCount + '개 중 ' + f.otherQ + '개가 질문. 내 말에 되묻는다는 건 그만큼 궁금하다는 뜻.'
          : '상대 ' + f.otherCount + '개 중 질문은 ' + f.otherQ + '개(' + pct + '%). 아예 없진 않은데, 먼저 궁금해하는 쪽은 나 같은 사람.')
    });

    // 말량
    var ratioDesc, volImpact;
    if (f.meCount === 0) {
      ratioDesc = '내 메시지가 없어서 비교는 건너뜀. 상대 평균 ' + f.otherAvg + '자.';
      volImpact = 5;
    } else if (f.meAvg > 0 && f.otherAvg / f.meAvg >= 1.25) {
      ratioDesc = '상대가 내 메시지보다 ' + round1(f.otherAvg / f.meAvg) + '배 더 길게 써. 먼저 궁금해하는 쪽은 상대.';
      volImpact = 9;
    } else if (f.meAvg > 0 && f.otherAvg / f.meAvg <= 0.8) {
      ratioDesc = '내 메시지가 상대보다 ' + round1(f.meAvg / Math.max(0.1, f.otherAvg)) + '배 길어. 지금 폰 붙잡고 공 들이는 쪽은 나.';
      volImpact = 9;
    } else {
      ratioDesc = '평균 글자 수가 비슷해. 말량 균형은 나쁘지 않은 편.';
      volImpact = 4;
    }
    cands.push({
      impact: volImpact,
      k: '말량 밸런스',
      v: '상대 ' + f.otherAvg + '자 vs 내 ' + f.meAvg + '자',
      d: ratioDesc
    });

    // 단답률
    var spct = Math.round(f.shortRate * 100);
    var shortImpact = spct >= 40 ? 10 : (spct >= 20 ? 7 : 4);
    var shortDesc = spct >= 40
      ? '상대 메시지 ' + f.otherCount + '개 중 ' + f.shortCount + '개가 ㅇㅇ·ㅋㅋ·응 수준. 대화를 이어갈 의지가 거의 안 보여.'
      : (spct >= 20
        ? '단답이 ' + f.shortCount + '개(' + spct + '%) 섞여 있어. 바쁠 때 나올 수 있는 수준이긴 한데, 반복되면 신경 쓰임.'
        : '단답이 거의 없이 문장으로 답해줘. 성의만큼은 있는 편.');
    cands.push({ impact: shortImpact, k: '단답 비율', v: '상대 ' + spct + '%', d: shortDesc });

    // 호감 표현
    if (f.otherWarmHits > 0) {
      cands.push({
        impact: f.otherWarmHits >= 3 ? 8 : 7,
        k: '호감 표현',
        v: f.otherWarmHits + '회',
        d: f.otherWarmWords.slice(0, 3).map(function (w) { return "'" + w + "'"; }).join(', ') +
          ' 같은 말을 상대가 직접 썼어. 말보다 행동이 따라오면 확실해짐.'
      });
    }

    // 회피 표현
    if (f.otherAvoidHits > 0) {
      cands.push({
        impact: f.otherAvoidHits >= 2 ? 10 : 7.5,
        k: '회피·핑계 표현',
        v: f.otherAvoidHits + '회',
        d: f.otherAvoidWords.slice(0, 3).map(function (w) { return "'" + w + "'"; }).join(', ') +
          '가 나왔어. 한 번은 진짜일 수 있는데 반복되면 우선순위에서 밀린 거임.'
      });
    }

    // 선톡
    if (f.blockCount >= 2) {
      var initImpact = f.initOther > f.initMe ? 8 : (f.initMe > f.initOther ? 8 : 4);
      cands.push({
        impact: initImpact,
        k: '선톡',
        v: '상대 ' + f.initOther + ' : 나 ' + f.initMe,
        d: f.initOther > f.initMe
          ? '새 대화를 먼저 연 건 상대가 더 많아. 먼저 연락하는 쪽이 마음이 더 가 있는 쪽.'
          : (f.initMe > f.initOther
            ? '새 대화를 먼저 연 건 내가 더 많아. 기다리는 쪽은 나라는 뜻.'
            : '선톡 횟수는 똑같아. 서로 눈치 보면서 번갈아 연락하는 중.')
      });
    }

    // 이모지·웃음
    if (f.otherCount >= 3) {
      var emImpact = (f.otherEmojiCount >= 3 || f.otherLaughMsgs >= 3) ? 7 : 4;
      cands.push({
        impact: emImpact,
        k: '이모지·웃음',
        v: '이모지 ' + f.otherEmojiCount + '개 · ㅋㅋ ' + f.otherLaughMsgs + '회',
        d: (f.otherEmojiCount + f.otherLaughMsgs) === 0
          ? '이모지도 웃음도 거의 없어. 무뚝뚝한 타입이거나 지금 표현을 아끼는 중.'
          : (f.otherLaughMsgs >= 3
            ? '웃음이 꽤 많아. 편하고 호감 있는 톤이라는 건 확실.'
            : '표현은 적당히 섞여 있어. 차갑지도, 과하지도 않은 정도.')
      });
    }

    // 답장 텀
    if (f.avgReplyMin != null && f.avgReplyMin >= 30) {
      var hrs = round1(f.avgReplyMin / 60);
      cands.push({
        impact: f.avgReplyMin >= 180 ? 8 : 5,
        k: '내 톡에 답장까지',
        v: (f.avgReplyMin >= 60 ? hrs + '시간' : Math.round(f.avgReplyMin) + '분'),
        d: '내가 보낸 메시지에 답장 오기까지 걸린 평균 시간. ' + (f.avgReplyMin >= 180 ? '하루에 몇 번씩 연락을 기다려야 하는 텀.' : '바쁘면 나올 수 있는 정도의 텀.')
      });
    }

    cands.sort(function (a, b) { return b.impact - a.impact; });
    return cands.slice(0, 3).map(function (c) { return { k: c.k, v: c.v, d: c.d }; });
  }

  function classifyConversation(f) {
    if (f.totalCount < 4 || f.otherCount < 2) return 'notenough';
    var flirt = f.otherWarmHits >= 2 && f.warmRate >= 0.2;
    var warmLow = f.otherEmojiRate < 0.2 && f.otherLaughMsgs <= 1 && f.warmth < 0.58;

    if (f.aff < 45 && (f.shortRate >= 0.35 || f.avoidRate >= 0.3) && f.initShareOther < 0.5) return 'cold';
    if (f.avoidRate >= 0.3 && f.aff < 52 && f.initShareOther < 0.6) return 'ghost';
    if (flirt && f.otherQRate < 0.15 && f.lengthRatio < 0.85 && (f.shortRate >= 0.15 || f.avoidRate >= 0.12)) return 'fish';
    if (f.aff >= 82 && f.initShareOther >= 0.5 && f.otherQRate >= 0.2) return 'straight';
    if (warmLow && f.aff >= 50 && (f.initShareOther >= 0.5 || f.otherQRate >= 0.14)) return 'quiet';
    if (f.initShareOther >= 0.65 && f.aff >= 55 && f.lengthRatio >= 0.95) return 'incoming';
    if (f.warmth >= 0.45 && f.hesitHits > 0 && f.aff >= 48) return 'pushpull';
    if (f.aff >= 66 && f.shortRate < 0.25) return 'sure';
    if (f.otherLaughMsgs >= 3 && f.warmth < 0.45 && f.aff < 60) return 'buddy';
    if (f.aff >= 62) return 'sure';
    if (f.initShareOther >= 0.6 && f.aff >= 48) return 'incoming';
    return 'neutral';
  }

  function analyzeConversation(raw, opts) {
    opts = opts || {};
    var parsed = parseConversation(raw);
    if (!parsed.messages.length) return { error: 'empty' };

    var meName = opts.meName || detectMeAlias(parsed.names);
    if (parsed.mode === 'plain') { meName = '나'; }

    var msgs = parsed.messages.map(function (m) {
      return { name: m.name, text: m.text, ts: m.ts, side: (m.name === meName ? 'me' : 'other') };
    });
    var meCount = msgs.filter(function (m) { return m.side === 'me'; }).length;
    var otherCount = msgs.length - meCount;
    // '나'를 지정했는데 전부 other가 되는 경우 방지
    if (meName && meCount === 0 && parsed.names.length >= 2) {
      meName = parsed.names[0];
      msgs = parsed.messages.map(function (m) { return { name: m.name, text: m.text, ts: m.ts, side: (m.name === meName ? 'me' : 'other') }; });
      meCount = msgs.filter(function (m) { return m.side === 'me'; }).length;
      otherCount = msgs.length - meCount;
    }
    if (!meName) meName = null;

    var other = sideStats(msgs, 'other');
    var me = sideStats(msgs, 'me');
    var blocks = computeBlocks(msgs);

    var initOther = 0, initMe = 0;
    blocks.forEach(function (b) { if (b.init === 'other') initOther++; else initMe++; });
    var blockCount = blocks.length;
    var initShareOther = blockCount ? initOther / blockCount : 0.5;

    // 연속 톡(답장 없이 연달아 보낸 횟수)
    var doubleOther = 0, doubleMe = 0;
    for (var i = 1; i < msgs.length; i++) {
      if (msgs[i].side === msgs[i - 1].side) {
        if (msgs[i].side === 'other') doubleOther++; else doubleMe++;
      }
    }

    // 평균 답장 텀 (상대가 내 메시지에 답장한 간격)
    var delaySum = 0, delayN = 0;
    if (parsed.hasTime) {
      for (var j = 1; j < msgs.length; j++) {
        if (msgs[j].side === 'other' && msgs[j - 1].side === 'me' && msgs[j].ts != null && msgs[j - 1].ts != null) {
          var gap = msgs[j].ts - msgs[j - 1].ts;
          if (gap >= 0 && gap < 7 * 1440) { delaySum += gap; delayN++; }
        }
      }
    }
    var avgReplyMin = delayN ? delaySum / delayN : null;

    var otherAvg = otherCount ? round1(other.chars / otherCount) : 0;
    var meAvg = meCount ? round1(me.chars / meCount) : 0;
    var lengthRatio = (meCount && meAvg > 0) ? otherAvg / meAvg : (meCount ? 1 : 1);
    var otherQRate = otherCount ? other.q / otherCount : 0;
    var otherQEff = otherCount ? (other.q + other.indirect * 0.6) / otherCount : 0;
    var shortRate = otherCount ? other.short / otherCount : 0;
    var avoidRate = otherCount ? other.avoidHits / otherCount : 0;
    var warmRate = otherCount ? other.warmHits / otherCount : 0;
    var emojiRate = otherCount ? other.emojiMsgs / otherCount : 0;
    var laughRate = otherCount ? other.laughMsgs / otherCount : 0;
    var hesitRate = otherCount ? other.hesit / otherCount : 0;

    var interest = clamp01(otherQEff / 0.30);
    var effort = clamp01(0.65 * clamp01((otherAvg - 2) / 12) + 0.35 * clamp01(lengthRatio / 1.0));
    var warmth = clamp01(0.45 * clamp01(warmRate / 0.45) + 0.25 * clamp01(emojiRate / 0.5) + 0.20 * clamp01(laughRate / 0.5) + 0.10 * clamp01((otherCount ? other.warmWeight / otherCount : 0) / 2));
    var avoidScore = clamp01(1 - (avoidRate * 2.2 + shortRate * 0.85 + (otherCount && otherAvg < 3.2 ? 0.12 : 0)));
    var initScore = initShareOther;
    if (meCount === 0) { effort = 0.5; initScore = 0.5; }

    var rawScore = 0.24 * interest + 0.10 * effort + 0.26 * warmth + 0.14 * initScore + 0.26 * avoidScore;
    var aff = Math.round(clamp01(0.07 + 0.93 * rawScore) * 100);

    var mixed = clamp01(0.55 * clamp01(hesitRate / 0.4) + 0.45 * clamp01(shortRate / 0.5));
    var ppRaw = clamp01(warmth * (0.5 + 0.5 * mixed) + 0.2 * (1 - avoidScore) * warmth + 0.12 * Math.abs(initShareOther - 0.5) * 2);
    var pp = Math.round(clamp01(ppRaw) * 100);
    var temp = round1(20 + aff * 0.2);

    var f = {
      meCount: meCount, otherCount: otherCount, totalCount: msgs.length,
      meChars: me.chars, otherChars: other.chars, meAvg: meAvg, otherAvg: otherAvg,
      lengthRatio: lengthRatio,
      otherQ: other.q, otherIndirect: other.indirect, otherQRate: otherQRate,
      meQ: me.q,
      shortCount: other.short, shortRate: shortRate,
      avoidRate: avoidRate, otherAvoidHits: other.avoidHits, otherAvoidWords: other.avoidWords,
      otherWarmHits: other.warmHits, otherWarmWords: other.warmWords, warmRate: warmRate,
      otherEmojiCount: other.emojiCount, otherEmojiMsgs: other.emojiMsgs, otherEmojiRate: emojiRate,
      otherLaughMsgs: other.laughMsgs, otherLaughChars: other.laughChars,
      hesitHits: other.hesit, hesitRate: hesitRate,
      initOther: initOther, initMe: initMe, blockCount: blockCount, initShareOther: initShareOther,
      doubleOther: doubleOther, doubleMe: doubleMe, avgReplyMin: avgReplyMin,
      interest: interest, effort: effort, warmth: warmth, avoidScore: avoidScore,
      aff: aff, pp: pp, temp: temp, hasTime: parsed.hasTime, note: parsed.note, mode: parsed.mode
    };

    var typeId = classifyConversation(f);
    var T = TYPES[typeId];
    var seed = (raw || '').slice(0, 200) + typeId;
    var verdict = hashPick(T.verdicts, seed);

    // 유형별로 근거를 한 줄 더 personalize
    var evidences = evidenceConversation(f);
    while (evidences.length < 3) {
      evidences.push({ k: '대화량', v: msgs.length + '개', d: '메시지가 많을수록 판독이 정확해져.' });
    }

    var thirdStat;
    if (blockCount >= 2) thirdStat = { k: '선톡', v: '상대 ' + initOther + ' : 나 ' + initMe };
    else if (avgReplyMin != null && delayN >= 2) thirdStat = { k: '평균 답장', v: Math.max(1, Math.round(avgReplyMin)) + '분' };
    else thirdStat = { k: '질문 수', v: '상대 ' + other.q + '개' };
    var stats = [
      { k: '밀당 지수', v: pp + '%' },
      { k: '관계 온도', v: temp + '℃' },
      thirdStat
    ];

    return {
      mode: 'conv', scoreLabel: '호감도', score: aff,
      typeId: typeId, typeName: T.name, typeEmoji: T.emoji, typeTone: T.tone, typeDesc: T.desc,
      verdict: verdict, quote: null,
      stats: stats, evidences: evidences, replies: T.replies.slice(),
      features: f, names: { me: meName, other: '상대' },
      parsed: { count: msgs.length, names: parsed.names, mode: parsed.mode, note: parsed.note }
    };
  }

  /* ───────────────────────── 한 마디 분석 ───────────────────────── */

  var SINGLE_CTX = {
    none: { label: '그냥', late: 0, read: 0, first: 0 },
    late: { label: '늦은 답장', late: 8, read: 0, first: 0 },
    after_read: { label: '읽씹 후 답장', late: 0, read: 10, first: 0 },
    first: { label: '먼저 온 톡', late: 0, read: 0, first: 8 }
  };

  function analyzeSingle(message, ctxKey, myText) {
    var raw = String(message == null ? '' : message).trim();
    if (!raw) return { error: 'empty' };
    var ctx = SINGLE_CTX[ctxKey] || SINGLE_CTX.none;
    var my = String(myText == null ? '' : myText).trim();
    var myQ = /[?？]/.test(my);

    var compact = raw.replace(/\s+/g, '');
    var len = compact.length;
    var q = /[?？]/.test(raw);
    var emoji = countEmoji(raw);
    var lg = countLaugh(raw);
    var laugh = lg.chars;
    var shortDry = isShortReply(raw);
    var w = matchWords(raw, WARM_WORDS);
    var av = matchWords(raw, AVOID_WORDS);
    var br = countList(raw, BRUSH_WORDS);
    var excuse = EXCUSE_RE.test(raw);
    var concrete = CONCRETE_RE.test(raw);
    var strongAff = /(보고싶|보고 싶|사랑|좋아해|설레|안고싶|보고파)/.test(raw);
    var wrong = av.hits > 0;
    var brush = br.n > 0 && !q && len <= 8;
    var laughterStrong = /ㅋ{3,}|ㅎ{3,}|하하|히히/.test(raw);

    var s = 36;
    if (q) s += 16;
    if (strongAff) s += 28; else if (w.hits > 0) s += 20;
    if (laughterStrong) s += 12; else if (lg.msgs > 0) s += 6;
    if (emoji > 0) s += 7;
    if (concrete) s += 12;
    if (len >= 12) s += 6;
    if (len >= 25) s += 4;
    if (strongAff && (laughterStrong || emoji > 0)) s += 5;
    if (/[~～]/.test(raw) || /ㅎㅎ/.test(raw)) s += 3;
    if (shortDry) s -= 26;
    if (brush) s -= 18;
    if (excuse) s -= 10;
    if (wrong && !excuse) s -= 10;
    s += ctx.late ? -ctx.late : 0;
    s += ctx.read ? -ctx.read : 0;
    s += ctx.first ? ctx.first : 0;
    if (myQ && !q) s -= 6;
    else if (myQ && q) s += 3;
    var score = Math.max(0, Math.min(100, Math.round(s)));

    // 유형 결정
    var typeId;
    if (score < 30) typeId = (excuse && !shortDry) ? 'bait' : 'wall';
    else if (score < 46) typeId = excuse ? 'busy' : (brush ? 'bait' : 'shy');
    else if (score < 63) typeId = (excuse && !q && w.hits === 0) ? 'busy' : 'shy';
    else if (score < 79) typeId = 'waiting';
    else typeId = 'straight';
    if (brush && score >= 46 && w.hits === 0) typeId = 'bait';
    if (excuse && w.hits === 0 && !q && score < 63) typeId = 'busy';

    var T = SINGLE_TYPES[typeId];

    // 속마음 번역
    var tr;
    if (/^(ㅇㅇ|어|응|네|넹|엉|웅|아|음|흠)[.~!]*$/.test(compact)) tr = '봤어. 안 읽은 건 아닌데 더 할 말은 없다는 뜻.';
    else if (shortDry) tr = '확인은 했어. 근데 대화를 이어갈 생각은 지금 없어 보임.';
    else if (myQ && !q && !strongAff && w.hits === 0) tr = '내 질문에는 답이 빠졌어. 관심이 있으면 답부터 찾게 되는 법.';
    else if (strongAff && q) tr = '보고 싶고 궁금하다는 티가 다 났어. 숨기려다 실패한 톤.';
    else if (strongAff) tr = '신경 쓰이고 보고 싶다는 뜻. 말끝이 살짝 들떠 있어.';
    else if (excuse) tr = '미안한 마음 반, 상황 핑계 반. 진심은 다음 행동에서 갈림.';
    else if (brush) tr = '여기서 대화를 접자는 신호. 더 캐물으면 부담될 수 있음.';
    else if (q && (concrete || w.hits > 0)) tr = '궁금해서 물어본 거. 관심 있으니 다음 말도 기다리는 중.';
    else if (q) tr = '물어보긴 했는데 가볍게 던진 질문. 답장 속도가 진심을 말해줄 거임.';
    else if (w.hits > 0) tr = '관심은 있는데 티를 많이 낸 건 아님. 한 번 더 밀어보면 답 나옴.';
    else if (lg.msgs > 0) tr = '웃김. 편하게 느끼는 중이긴 한데 설렘까지는 모르겠음.';
    else tr = '평범한 답장. 다음 톡이 오는지가 진짜 마음을 말해줄 거임.';

    // 근거 3개
    var ev = [];
    ev.push({
      impact: 7,
      k: '답장 길이', v: len + '자',
      d: len <= 3 ? '한 단어 수준. 이 한 마디만 보면 성의를 읽기 어려워.'
        : (len <= 12 ? '짧지만 할 말은 한 길이. 여백이 많은 답장.'
          : '문장으로 제대로 써줬어. 이 한 마디만 봐도 성의는 있는 편.')
    });
    ev.push({
      impact: q ? 9 : 5,
      k: '질문 여부', v: q ? '있음' : '없음',
      d: q ? '물음표가 들어 있어. 관심의 방향이 나를 향하고 있다는 최소한의 증거.'
        : '질문은 없어. 내가 다음 화제를 꺼내야 대화가 이어지는 구조.'
    });
    if (strongAff || w.hits > 0) {
      ev.push({
        impact: 10, k: '호감 표현', v: w.hits + '회',
        d: w.words.slice(0, 2).map(function (x) { return "'" + x + "'"; }).join(', ') + ' — 이 단어가 들어간 답장은 그냥 지나치기 어려움.'
      });
    } else if (excuse || wrong) {
      ev.push({
        impact: 9, k: '회피·핑계 표현', v: av.hits + '회',
        d: (av.words.slice(0, 2).map(function (x) { return "'" + x + "'"; }).join(', ') || '핑계') + ' — 한 번은 진짜일 수 있어. 반복되는지 봐야 함.'
      });
    } else if (lg.msgs > 0 || emoji > 0) {
      ev.push({
        impact: 7, k: '감정 표현', v: (lg.msgs > 0 ? 'ㅋㅋ ' + lg.msgs + '회' : '') + (emoji > 0 ? (lg.msgs > 0 ? ' · ' : '') + '이모지 ' + emoji + '개' : ''),
        d: laughterStrong ? '웃음이 길게 나온 건 진짜로 기분이 좋다는 신호.'
          : '웃음·이모지가 섞인 건 최소한 부담 없이 답했다는 뜻.'
      });
    } else {
      ev.push({
        impact: 6, k: shortDry ? '답장 온도' : '대화 의지', v: shortDry ? '차가움' : '보통',
        d: shortDry
          ? '웃음(ㅋㅋ)도 이모지도 없이 딱 확인만 한 톤. 관심이 있으면 한 글자라도 더 붙이게 돼 있음.'
          : '호감도 회피도 뚜렷하지 않은 무난한 한 마디. 다음 톡이 진짜 답이다.'
      });
    }
    if (concrete) {
      ev.push({
        impact: 9, k: '구체적 약속 신호', v: '있음',
        d: "'언제', '만나', '몇 시' 같은 말이 들어 있어. 말로 끝내지 않을 가능성이 있음."
      });
    }
    if (myQ && !q) {
      ev.push({
        impact: 10, k: '내 질문 처리', v: '답 없음',
        d: '내가 물어본 말에는 답이 빠졌어. 관심이 있으면 답하고 싶어서 먼저 찾게 되는 법.'
      });
    } else if (myQ && q) {
      ev.push({
        impact: 8, k: '내 질문 처리', v: '되물음',
        d: '내가 던진 질문에 질문으로 답해줬어. 대화를 이어가고 싶다는 뜻.'
      });
    }
    ev.sort(function (a, b) { return b.impact - a.impact; });
    var evidences = ev.slice(0, 3).map(function (x) { return { k: x.k, v: x.v, d: x.d }; });

    var verdict = hashPick(T.verdicts, raw + typeId);

    var stats = [
      { k: '질문', v: q ? '있음' : '없음' },
      { k: '답장 길이', v: len + '자' },
      { k: '감정 표현', v: (lg.msgs > 0 ? 'ㅋㅋ ' + lg.msgs : '이모지 0') + (emoji > 0 ? ' · 😊 ' + emoji : '') }
    ];

    return {
      mode: 'single', scoreLabel: '진심 지수', score: score,
      typeId: 's_' + typeId, typeName: T.name, typeEmoji: T.emoji, typeTone: T.tone, typeDesc: T.desc,
      verdict: verdict, translation: tr, quote: raw,
      ctxLabel: ctx.label,
      stats: stats, evidences: evidences, replies: T.replies.slice(),
      features: {
        len: len, q: q, emoji: emoji, laugh: laugh, shortDry: shortDry, warmHits: w.hits,
        avoidHits: av.hits, excuse: excuse, concrete: concrete, strongAff: strongAff,
        score: score, ctx: ctxKey || 'none', myQ: myQ
      }
    };
  }

  /* ───────────────────────── 결과별 맞춤 추천 (수익화) ───────────────────────── */

  var KLOOK_AID = '147606';
  // 쿠팡 파트너스 '간편 링크 만들기'로 발급한 검색결과 단축링크 (AF9565496 추적 적용)
  var CP_LINK_COUPLE = 'https://link.coupang.com/a/jExu95ZkuO';
  var CP_LINK_ANNIV = 'https://link.coupang.com/a/jExxjG509s';

  // 검증된 클룩 상품 URL만 사용한다 (aid=147606, 이전 블로그 작업에서 착지 확인된 상품 ID).
  var RECO = {
    date: {
      key: 'date',
      title: '이 기세, 다음 데이트 코스로 이어가기',
      sub: 'VFORGE가 직접 확인한 클룩 티켓만 골랐어',
      items: [
        { label: '도쿄 시부야 스카이 전망대', tag: '도쿄 · 야경 데이트', url: 'https://www.klook.com/ko/activity/70672-shibuya-sky-tokyo/?aid=' + KLOOK_AID },
        { label: '유니버설 스튜디오 재팬 1일권', tag: '오사카 · 테마파크 데이트', url: 'https://www.klook.com/ko/activity/46604-universal-studios-japan-e-ticket-osaka-qr-code-direct-entry/?aid=' + KLOOK_AID },
        { label: '오키나와 츄라우미 수족관', tag: '오키나와 · 아쿠아리움', url: 'https://www.klook.com/ko/activity/1421-churaumi-aquarium-okinawa/?aid=' + KLOOK_AID },
        { label: '제주 아쿠아플라넷 입장권', tag: '제주 · 아쿠아리움', url: 'https://www.klook.com/ko/activity/75080-aqua-planet-jeju/?aid=' + KLOOK_AID }
      ],
      coupangTitle: '커플 선물·기념일 아이템 골라보기',
      coupang: [
        { label: '커플 선물 추천', url: CP_LINK_COUPLE },
        { label: '기념일 선물 베스트', url: CP_LINK_ANNIV }
      ]
    },
    solo: {
      key: 'solo',
      title: '이럴 땐 기분전환 겸 혼자 떠나보자',
      sub: 'VFORGE가 직접 확인한 클룩 티켓만 골랐어',
      items: [
        { label: '후쿠오카 베푸 온천·유후인 1일 투어', tag: '후쿠오카 · 온천 힐링', url: 'https://www.klook.com/ko/activity/95611-beppu-onsen-yufuin-one-day-tour-fukuoka/?aid=' + KLOOK_AID },
        { label: '홋카이도 비에이·후라노 버스 투어', tag: '홋카이도 · 혼자 여행', url: 'https://www.klook.com/ko/activity/79432-japan-hokkaido-biei-furano-bus-tour/?aid=' + KLOOK_AID },
        { label: '다낭 바나힐 입장권', tag: '다낭 · 리프레시', url: 'https://www.klook.com/ko/activity/13283-ba-na-hills-ticket-da-nang/?aid=' + KLOOK_AID },
        { label: '타이베이 101 전망대', tag: '타이베이 · 기분전환', url: 'https://www.klook.com/ko/activity/1659-taipei-101-taipei/?aid=' + KLOOK_AID }
      ],
      coupangTitle: null,
      coupang: null
    }
  };

  // 썸·호감 계열 → 데이트/커플 추천, 식음·중립·어장 계열 → 기분전환 혼자 여행 추천
  var RECO_BY_TYPE = {
    sure: 'date', straight: 'date', pushpull: 'date', incoming: 'date',
    quiet: 'date', s_straight: 'date', s_waiting: 'date', s_shy: 'date',
    cold: 'solo', ghost: 'solo', neutral: 'solo', fish: 'solo', buddy: 'solo', notenough: 'solo',
    s_wall: 'solo', s_bait: 'solo', s_busy: 'solo'
  };

  function recommendationFor(r) {
    if (!r || !r.typeId) return null;
    return RECO[RECO_BY_TYPE[r.typeId] || 'solo'];
  }

  /* ───────────────────────── 공유 텍스트 ───────────────────────── */

  function buildShareText(r, url) {
    var site = url || 'https://vforge-signal.vercel.app';
    if (!r) return '';
    var lines = [];
    if (r.mode === 'single') {
      lines.push('💘 VFORGE 톡시그널 — 한 마디 판독');
      lines.push('"' + r.quote + '"');
      lines.push('');
      lines.push('진심 지수 ' + r.score + '% · ' + r.typeName);
      lines.push('속마음 번역: ' + r.translation);
      lines.push('팩폭: ' + r.verdict);
    } else {
      lines.push('💘 VFORGE 톡시그널 — 카톡 시그널 판독 결과');
      lines.push('');
      lines.push('호감도 ' + r.score + '% · ' + r.typeName);
      lines.push('팩폭: ' + r.verdict);
      lines.push('');
      lines.push('근거:');
      r.evidences.forEach(function (e) { lines.push('- ' + e.k + ' ' + e.v + ' · ' + e.d); });
      lines.push('');
      lines.push('다음 답장 추천:');
      r.replies.forEach(function (x) { lines.push('- ' + x); });
    }
    lines.push('');
    lines.push('내 카톡도 판독해보기 → ' + site);
    lines.push('(VFORGE 만의 도구 · 대화는 서버로 전송되지 않음)');
    return lines.join('\n');
  }

  return {
    parseConversation: parseConversation,
    needsSpeakerChoice: needsSpeakerChoice,
    detectMeAlias: detectMeAlias,
    analyzeConversation: analyzeConversation,
    analyzeSingle: analyzeSingle,
    recommendationFor: recommendationFor,
    buildShareText: buildShareText,
    RECO: RECO,
    RECO_BY_TYPE: RECO_BY_TYPE,
    TYPES: TYPES,
    SINGLE_TYPES: SINGLE_TYPES,
    _internals: {
      isShortReply: isShortReply, matchWords: matchWords, computeBlocks: computeBlocks,
      WARM_WORDS: WARM_WORDS, AVOID_WORDS: AVOID_WORDS
    }
  };
});
