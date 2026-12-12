// 言語ごとの、実行用Workerのファイル
const WORKER_FILES = { python: "js/worker.js", javascript: "js/js-worker.js" };

const TIME_LIMIT_MS = 5000; // 1回の実行の制限時間
const MAX_LINES = 1000;     // 受け取る出力の行数の上限

// 実行用の部品を作る(時間切れのときは、作り直す)
function createRunner(language) {
  const file = WORKER_FILES[language];
  let worker = null;
  let ready = null;
  let currentRun = null;

  function start() {
    ready = new Promise((resolve) => {
      worker = new Worker(file);
      worker.onmessage = (event) => {
        const message = event.data;
        if (message.type === "ready") {
          resolve();
          return;
        }
        if (currentRun === null) return;

        if (message.type === "stdout" || message.type === "error") {
          if (message.type === "error") currentRun.hasError = true;
          if (currentRun.lines.length < MAX_LINES) currentRun.lines.push(message.text);
        } else if (message.type === "done") {
          currentRun.finish(false);
        }
      };
    });
  }

  // コードを1回実行して、結果を返す
  async function run(code, input) {
    await ready;
    return new Promise((resolve) => {
      const current = { lines: [], hasError: false };
      currentRun = current;

      current.finish = (timedOut) => {
        clearTimeout(current.timerId);
        currentRun = null;
        resolve({ lines: current.lines, hasError: current.hasError, timedOut: timedOut });
      };

      current.timerId = setTimeout(() => {
        worker.terminate();
        start();
        current.finish(true);
      }, TIME_LIMIT_MS);

      worker.postMessage({ type: "run", code: code, input: input });
    });
  }

  start();
  return { run: run, whenReady: () => ready };
}

// テストケースを順に実行して、結果を詳細付きでまとめる
async function gradeCode(runner, code, tests, onProgress) {
  const messages = [];
  const details = [];
  let passed = 0;

  for (let i = 0; i < tests.length; i++) {
    if (typeof onProgress === "function") onProgress(i, tests.length);
    const test = tests[i];
    const result = await runner.run(code, test.input || "");
    const actual = result.lines.join("\n").trim();
    const expected = String(test.expected).trim();
    const label = "ケース" + (i + 1) + ": ";

    if (result.timedOut) {
      messages.push(label + "時間切れ");
      details.push({
        index: i + 1,
        input: test.input || "",
        expected: expected,
        actual: "(時間切れ: " + (TIME_LIMIT_MS / 1000) + "秒)",
        passed: false,
      });
    } else if (result.hasError) {
      messages.push(label + "実行エラー\n" + actual);
      details.push({
        index: i + 1,
        input: test.input || "",
        expected: expected,
        actual: actual || "(エラー)",
        passed: false,
      });
    } else if (actual === expected) {
      passed++;
      messages.push(label + "正解");
      details.push({
        index: i + 1,
        input: test.input || "",
        expected: expected,
        actual: actual,
        passed: true,
      });
    } else {
      messages.push(label + "不正解(期待: " + expected + " / 実際: " + actual + ")");
      details.push({
        index: i + 1,
        input: test.input || "",
        expected: expected,
        actual: actual,
        passed: false,
      });
    }
  }

  return {
    passed: passed,
    total: tests.length,
    allPassed: tests.length > 0 && passed === tests.length,
    messages: messages,
    details: details,
  };
}

// Pyodide標準のastモジュールでPythonコードの構造を解析する。
async function analyzePython(runner, code) {
  const payload = JSON.stringify(code);
  const analysisCode = `import ast, json
source = json.loads(${JSON.stringify(payload)})
tree = ast.parse(source)
items = set()
for node in ast.walk(tree):
    kind = type(node).__name__
    if kind in {'For','AsyncFor','While','If','IfExp','FunctionDef','AsyncFunctionDef','ClassDef','ListComp','SetComp','DictComp','GeneratorExp','Try','With','Lambda','Return','Break','Continue'}:
        items.add(('syntax', kind))
    if isinstance(node, ast.Call):
        name = node.func.id if isinstance(node.func, ast.Name) else (node.func.attr if isinstance(node.func, ast.Attribute) else '')
        if name: items.add(('call', name))
    if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Store):
        items.add(('variable', node.id))
    if isinstance(node, ast.operator): items.add(('operator', type(node).__name__))
print(json.dumps([{'type': a, 'name': b} for a,b in sorted(items)]))`;
  const result = await runner.run(analysisCode, '');
  if (result.hasError || result.timedOut) throw new Error(result.lines.join('\n') || 'コードを解析できませんでした');
  try { return JSON.parse(result.lines.join('\n')); }
  catch { throw new Error('構文解析の結果を読み取れませんでした'); }
}

// JavaScriptコードの構文・関数呼び出し・変数・演算子を自動解析する
async function analyzeJavaScript(code) {
  try {
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    new AsyncFunction("console", "readline", "prompt", "input", "readAll", code);
  } catch (e) {
    throw new Error("構文エラー: " + e.message);
  }

  const stripped = String(code)
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/.*$/gm, " ")
    .replace(/`(?:\\[\s\S]|[^\\`])*`/g, ' "" ')
    .replace(/"(?:\\.|[^\\"])*"/g, ' "" ')
    .replace(/'(?:\\.|[^\\'])*'/g, " '' ");

  const items = new Map();
  const add = (type, name) => items.set(type + ":" + name, { type, name });

  const syntaxPatterns = [
    ["For", /\bfor\s*\(/],
    ["ForOf", /\bfor\s*\(\s*(?:const|let|var)\s+[^;]+\s+of\b/],
    ["ForIn", /\bfor\s*\(\s*(?:const|let|var)\s+[^;]+\s+in\b/],
    ["While", /\bwhile\s*\(/],
    ["DoWhile", /\bdo\s*\{[\s\S]*?\}\s*while\s*\(/],
    ["If", /\bif\s*\(/],
    ["Else", /\belse\b/],
    ["Ternary", /\?[^:?\r\n]+:/],
    ["FunctionDef", /\bfunction\b|=>/],
    ["ArrowFunction", /\([^)]*\)\s*=>|\b[A-Za-z_$][\w$]*\s*=>/],
    ["ClassDef", /\bclass\b/],
    ["Try", /\btry\s*\{/],
    ["Switch", /\bswitch\s*\(/],
    ["Return", /\breturn\b/],
    ["Break", /\bbreak\b/],
    ["Continue", /\bcontinue\b/],
    ["Destructuring", /(?:const|let|var)\s*(?:\[[^\]]+\]|\{[^}]+\})\s*=/],
    ["Spread", /\.\.\./],
  ];
  for (const [name, re] of syntaxPatterns) {
    if (re.test(stripped)) add("syntax", name);
  }

  const callRe = /(?:\b([A-Za-z_$][\w$]*)\s*\(|\.([A-Za-z_$][\w$]*)\s*\()/g;
  const skipCalls = new Set(["if", "for", "while", "switch", "catch", "function", "return", "typeof", "await", "new"]);
  let m;
  while ((m = callRe.exec(stripped)) !== null) {
    const fnName = m[1] || m[2];
    if (fnName && !skipCalls.has(fnName)) {
      add("call", fnName);
    }
  }

  const varRe = /\b(?:let|const|var)\s+([A-Za-z_$][\w$]*)/g;
  while ((m = varRe.exec(stripped)) !== null) {
    add("variable", m[1]);
  }

  const opPatterns = [
    ["Add", /(^|[^+])\+([^+=]|$)/],
    ["Sub", /(^|[^-])-(?![-=])/],
    ["Mult", /(^|[^*])\*(?![*=])/],
    ["Div", /(^|[^/])\/(?![/=])/],
    ["Mod", /%/],
    ["Eq", /===|==/],
    ["NotEq", /!==|!=/],
    ["Lt", /<=|</],
    ["Gt", />=|>/],
    ["And", /&&/],
    ["Or", /\|\|/],
  ];
  for (const [name, re] of opPatterns) {
    if (re.test(stripped)) add("operator", name);
  }

  return [...items.values()].sort((a, b) => (a.type + ":" + a.name).localeCompare(b.type + ":" + b.name));
}

async function analyzeCodeByLanguage(runner, code, language = "python") {
  if (language === "javascript") {
    return analyzeJavaScript(code);
  }
  return analyzePython(runner, code);
}

async function gradeCodeWithRules(runner, code, tests, requirements, onProgress, language = "python") {
  const base = await gradeCode(runner, code, tests, onProgress);
  const messages = [...base.messages];
  const ruleResults = [];
  let rulesPassed = true;

  if (requirements && requirements.length) {
    try {
      const found = await analyzeCodeByLanguage(runner, code, language);
      const keys = new Set(found.map(x => x.type + ':' + x.name));
      for (const req of requirements) {
        const ok = keys.has(req.type + ':' + req.name);
        if (!ok) rulesPassed = false;
        ruleResults.push({
          label: "必須条件 (" + req.name + ")",
          passed: ok,
        });
      }
      const missing = requirements.filter(x => !keys.has(x.type + ':' + x.name));
      if (missing.length) {
        messages.push('構文・内容:必須条件が不足しています: ' + missing.map(x => x.name).join('、'));
      } else {
        messages.push('構文・内容:必須条件を満たしています');
      }
    } catch (e) {
      rulesPassed = false;
      ruleResults.push({ label: "構文解析", passed: false });
      const langLabel = LANGUAGE_LABELS[language] || language;
      messages.push('構文・内容:' + langLabel + 'の構文を解析できませんでした\n' + e.message);
    }
  }
  return {
    ...base,
    messages,
    ruleResults,
    rulesPassed,
    allPassed: base.allPassed && rulesPassed,
  };
}

// 行番号シンクロ用ヘルパー
function attachLineNumbers(textarea, gutter) {
  function sync() {
    const lines = textarea.value.split("\n").length;
    const nums = [];
    for (let i = 1; i <= Math.max(lines, 1); i++) nums.push(i);
    gutter.textContent = nums.join("\n");
  }
  textarea.addEventListener("input", sync);
  textarea.addEventListener("scroll", () => {
    gutter.scrollTop = textarea.scrollTop;
  });
  textarea.addEventListener("keydown", (e) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      textarea.value = textarea.value.substring(0, start) + "    " + textarea.value.substring(end);
      textarea.selectionStart = textarea.selectionEnd = start + 4;
      sync();
    }
  });
  sync();
  return sync;
}
