// エールブースト！ — 応援キャラ・セリフ・初期設定などのデータ
// セリフの {name} には「呼び名＋敬称」が入る（呼び名が空なら {name}、 ごと消える）

export const CHARACTERS = [
  {
    id: 'kiiroi', emoji: '🎀', name: '黄色い声援', color: '#FFE066',
    desc: '研究で効果が大きかった女性の声援タイプ。元気いっぱい！',
    gender: 'female', pitch: 1.45, rate: 1.12,
    phrases: {
      normal: [
        'がんばれー！', '{name}、がんばってー！', 'ファイトー！', 'いけるいける！',
        'かっこいいー！', 'すごいすごい！', 'その調子ー！', 'まだまだいけるよー！',
        '{name}、最高ー！', '負けないでー！', '応援してるよー！', 'ナイスファイト！',
        'ちゃんと見てるよー！', 'がんばれがんばれー！',
      ],
      spurt: [
        'ラストー！がんばってー！', 'あと少しー！', '{name}、いっけー！',
        'ラストスパート！', '出し切ってー！', 'ゴールはすぐそこだよー！',
      ],
      start: ['スタート！がんばってー！', '{name}、ファイトー！いってらっしゃい！', 'よーし、いこう！'],
      finish: ['おつかれさまー！最高だったよ！', '{name}、すごーい！よくがんばったね！', 'ゴール！かっこよかったよー！'],
    },
  },
  {
    id: 'yasashii', emoji: '🌸', name: 'やさしい応援', color: '#FFC9DE',
    desc: 'おだやかな声で、そっと寄りそって励ましてくれる',
    gender: 'female', pitch: 1.15, rate: 0.95,
    phrases: {
      normal: [
        'いい感じだよ', '{name}、がんばってるね', 'ちゃんと見てるよ', 'えらいえらい',
        'その調子、その調子', '深呼吸してね', 'リズムよく、いこうね', 'すてきだよ',
        '自分のペースでいいからね', '応援してるからね',
      ],
      spurt: ['あと少しだよ、いけるよ', '最後までいっしょだよ', '{name}、大丈夫だよ', 'もうひとふんばり！'],
      start: ['いっしょにがんばろうね', '{name}、いってらっしゃい'],
      finish: ['おつかれさま。本当にえらかったね', '{name}、よくがんばったね', 'ゆっくり休んでね'],
    },
  },
  {
    id: 'gal', emoji: '💖', name: 'ギャル応援', color: '#E3C6FF',
    desc: 'ノリと勢いでとにかくアゲてくれる',
    gender: 'female', pitch: 1.6, rate: 1.2,
    phrases: {
      normal: [
        '{name}、マジ神ー！', 'いけるっしょ！', 'エモすぎ！', 'ぶち上げてこー！',
        '天才すぎん？', 'アゲてこー！', '最強じゃん！', 'そのペースやばい！', 'かっこよすぎて無理ー！',
      ],
      spurt: ['ラストぶちかませー！', 'あとちょいだし！いけー！', '{name}、優勝しかない！', '限界こえてこー！'],
      start: ['いくよー！アゲてこー！', '{name}、ぶち上げスタート！'],
      finish: ['おつー！マジ優勝！', '{name}、神すぎたー！', '最強すぎて泣ける！'],
    },
  },
  {
    id: 'coach', emoji: '🔥', name: '熱血コーチ', color: '#FFB38A',
    desc: '低めの声でガツンと気合いを入れてくれる',
    gender: 'male', pitch: 0.85, rate: 1.08,
    phrases: {
      normal: [
        'もっと踏み込め！', '限界はまだ先だ！', '{name}、気合いだ！', 'ここが勝負どころだ！',
        '自分を信じろ！', 'いいぞ、その調子だ！', '脚はまだ動くぞ！', '攻めろ攻めろ！',
        '呼吸を整えろ！', 'ひと漕ぎずつ、集中！',
      ],
      spurt: ['ラストだ！全部出し切れ！', 'あと少し！踏ん張れ！', '{name}、ここで勝負だ！', '限界突破だ！'],
      start: ['いくぞ！スタートだ！', '{name}、全力でいけ！'],
      finish: ['よくやった！最高の走りだ！', '{name}、見事だ！おつかれ！', 'ナイスガッツ！'],
    },
  },
  {
    id: 'announcer', emoji: '📺', name: '実況アナ', color: '#A8D8FF',
    desc: 'スポーツ中継みたいに、熱く盛り上げてくれる',
    gender: 'male', pitch: 1.0, rate: 1.2,
    phrases: {
      normal: [
        'さあ、ペースが上がってきた！', '{name}、すばらしい走りです！', 'これは強い！',
        '会場のボルテージは最高潮！', 'まだまだ伸びる！', 'ここで一段ギアを上げた！',
        '見事なリズムです！', '粘る、粘る！',
      ],
      spurt: ['ラストスパートだ！', '最後の直線！', 'さあ、ゴールが見えてきた！', '{name}、ここからが真骨頂！'],
      start: ['さあ、スタートしました！', '{name}、いま走り出した！'],
      finish: ['ゴール！見事な走りでした！', '{name}、堂々のフィニッシュ！', '感動をありがとう！'],
    },
  },
  {
    id: 'my', emoji: '🎙️', name: 'マイ声援', color: '#B8F0DC', type: 'rec',
    desc: '録音した声で応援。身近な人の声を入れよう',
  },
  {
    id: 'mix', emoji: '🎉', name: 'みんなで応援', type: 'mix',
    color: 'conic-gradient(#FFE066 0 20%, #FFC9DE 0 40%, #E3C6FF 0 60%, #FFB38A 0 80%, #A8D8FF 0)',
    desc: '毎回ちがうキャラがランダムに応援してくれる',
  },
];

export const TTS_IDS = CHARACTERS.filter((c) => !c.type).map((c) => c.id);

export const PHRASE_CATS = [
  { id: 'normal', label: 'いつも' },
  { id: 'spurt', label: 'スパート' },
  { id: 'start', label: 'スタート' },
  { id: 'finish', label: 'ゴール' },
];

export const DURATIONS = [60, 180, 300, 600, 0]; // メイン画面のチップ（0 = ∞）
export const INTERVALS = [10, 20, 30]; // メイン画面のチップ
export const PREPS = [0, 3, 5, 10, 15];
export const SPURTS = [10, 20, 30, 60];
export const HONORS = [
  { v: '', label: 'なし' }, { v: 'くん', label: 'くん' }, { v: 'さん', label: 'さん' },
  { v: 'ちゃん', label: 'ちゃん' }, { v: '選手', label: '選手' },
];

export const SFX_KINDS = [
  { id: 'crowd', label: '歓声', emoji: '🙌' },
  { id: 'clap', label: '拍手', emoji: '👏' },
  { id: 'drum', label: 'たいこ', emoji: '🥁' },
  { id: 'horn', label: 'パフパフ', emoji: '📯' },
  { id: 'whistle', label: 'ホイッスル', emoji: '🔔' },
  { id: 'fanfare', label: 'ファンファーレ', emoji: '🎺' },
  { id: 'random', label: 'ランダム', emoji: '🎲' },
];

export const THEMES = [
  { id: 'peach', name: 'ピーチ', color: '#FF5C8D' },
  { id: 'lemon', name: 'レモン', color: '#FFB800' },
  { id: 'mint', name: 'ミント', color: '#14C29C' },
  { id: 'soda', name: 'ソーダ', color: '#3E8BFF' },
  { id: 'grape', name: 'グレープ', color: '#9356FF' },
  { id: 'night', name: 'ナイト', color: '#2B2250' },
];

export const PARTICLES = [
  { id: 'mix', label: '✨ ミックス' },
  { id: 'heart', label: '💗 ハート' },
  { id: 'star', label: '⭐ スター' },
  { id: 'confetti', label: '🎊 紙ふぶき' },
  { id: 'none', label: 'なし' },
];

export const ANNOUNCE = {
  half: '折り返し！半分きたよ！',
  min1: '残り1分！',
  sec30: '残り30秒！',
  sec10: 'ラスト10秒！',
  spurt: (s) => (s >= 60 ? `残り${s / 60}分！ラストスパート！` : `ラスト${s}秒！ラストスパート！`),
  lap: (m) => `${m}分経過！いいペース！`,
  prepLong: (s) => `${s}秒後にスタート！`,
  prepShort: 'よーい！',
};

export const COMBO_MSGS = { 5: 'いい連打！', 10: 'ブースト全開！', 20: '限界突破！', 30: '伝説の連打…！', 50: 'もはや神！' };

export const DEFAULTS = {
  mode: 'tap', // 'tap' | 'timer'
  char: 'kiiroi',
  name: '',
  honor: '',
  order: 'random', // 'random' | 'seq'
  overlap: 'wait', // 連打時: 'wait' 声を最後まで / 'cut' すぐ次へ
  voiceVol: 1,
  recVol: 1,
  forceSound: false, // iPhone: 消音モードでも鳴らす
  sfx: { on: true, kind: 'crowd', vol: 0.5 },
  timer: {
    duration: 180, interval: 20, random: false, rmin: 10, rmax: 30, prep: 5,
    announce: true, spurt: true, spurtSec: 30, spurtEvery: 7, wake: true, finish: true,
  },
  look: { theme: 'peach', particle: 'mix', bubble: true, flash: true, vibrate: true, motion: 'auto', label: 'がんばれ！' },
  chars: {}, // キャラごとの上書き { [id]: { voice, pitch, rate, phrases: { [cat]: [] } } }
};
