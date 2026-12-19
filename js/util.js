// HTMLの部品を作る補助関数(文字は、必ず textContent で入れる)
function el(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

const DIFFICULTY_LABELS = {
  1: "初級",
  2: "中級",
  3: "上級",
  4: "難関",
  5: "最難関",
};

const LANGUAGE_LABELS = {
  python: "Python",
  javascript: "JavaScript",
};

const STAGE_KIND_LABELS = {
  study: "スタディ",
  fill: "穴埋めテスト",
  problem: "練習問題",
};

const MAX_RANK = 100;
const POINTS_PER_RANK = 100;

// ランク
function calcRank(points) {
  const safePts = Math.max(0, Number(points) || 0);
  return Math.min(MAX_RANK, Math.floor(safePts / POINTS_PER_RANK) + 1);
}

// 次のランクまでに必要なポイント
function calcNextRankRemaining(points) {
  const safePts = Math.max(0, Number(points) || 0);
  const rank = calcRank(safePts);
  if (rank >= MAX_RANK) return 0;
  return rank * POINTS_PER_RANK - safePts;
}

// 言語モード管理（ヘッダーのボタン・サイドバー・フィルタと連動）
const LANG_MODE_STORAGE_KEY = "learning_lang_mode";

function getLanguageMode() {
  try {
    const saved = localStorage.getItem(LANG_MODE_STORAGE_KEY);
    if (saved === "python" || saved === "javascript" || saved === "all") return saved;
  } catch (_) {}
  return "python";
}

function setLanguageMode(mode) {
  const next = mode === "python" || mode === "javascript" || mode === "all" ? mode : "python";
  try {
    localStorage.setItem(LANG_MODE_STORAGE_KEY, next);
  } catch (_) {}
  document.dispatchEvent(new CustomEvent("language-mode-change", { detail: { mode: next } }));
}


// 言語アイコン(カードの左上に出す小さな色付きタイル)
function langIcon(language) {
  const icon = el("span", language === "javascript" ? "JS" : language === "python" ? "Py" : "?");
  icon.className = "lang-icon lang-" + language;
  return icon;
}
