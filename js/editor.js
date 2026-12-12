const notice = document.getElementById("editor-notice");
const editorMain = document.getElementById("editor-main");
const adminMain = document.getElementById("admin-main");
const myQuests = document.getElementById("my-quests");
const pendingQuests = document.getElementById("pending-quests");

const qTitle = document.getElementById("q-title");
const qDescription = document.getElementById("q-description");
const qLanguage = document.getElementById("q-language");
const qDifficulty = document.getElementById("q-difficulty");
const qMinutes = document.getElementById("q-minutes");
const qCreate = document.getElementById("q-create");
const qMessage = document.getElementById("q-message");

const stageEditor = document.getElementById("stage-editor");
const stageEditorTitle = document.getElementById("stage-editor-title");
const stageListPanel = document.getElementById("stage-list-panel");
const stageEditorList = document.getElementById("stage-editor-list");
const sKind = document.getElementById("s-kind");
const sTitle = document.getElementById("s-title");
const sFields = document.getElementById("s-fields");
const sAdd = document.getElementById("s-add");
const sMessage = document.getElementById("s-message");

const STATUS_LABELS = { draft: "下書き", pending: "申請中", published: "公開済み" };
const KIND_LABELS = { study: "スタディ", fill: "穴埋め", problem: "練習問題" };

let selectedQuest = null;
let currentStages = [];
let fields = {};
const runnersByLang = new Map();

function getRunnerForLang(lang) {
  const target = lang || "python";
  if (!runnersByLang.has(target)) {
    runnersByLang.set(target, createRunner(target));
  }
  return runnersByLang.get(target);
}

function getDefaultLanguage() {
  if (selectedQuest && selectedQuest.language) return selectedQuest.language;
  const mode = typeof getLanguageMode === "function" ? getLanguageMode() : "python";
  return mode === "javascript" ? "javascript" : "python";
}

function getLanguageLabel(lang) {
  return LANGUAGE_LABELS[lang] || lang || "Python";
}

function syncNewQuestLanguageFromMode() {
  const mode = typeof getLanguageMode === "function" ? getLanguageMode() : "python";
  if (qLanguage && (mode === "python" || mode === "javascript")) {
    qLanguage.value = mode;
  }
}

syncNewQuestLanguageFromMode();
document.addEventListener("language-mode-change", syncNewQuestLanguageFromMode);

function makeButton(label, onClick) {
  const button = el("button", label);
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
}

function labeled(labelText, node) {
  const wrap = el("div");
  wrap.append(el("label", labelText), node);
  return wrap;
}

function makeTextarea(rows, placeholder = "") {
  const t = el("textarea");
  t.rows = rows;
  t.style.width = "100%";
  if (placeholder) t.placeholder = placeholder;
  return t;
}

function onAuthReady() {
  const role = currentProfile ? currentProfile.role : null;
  const canAuthor = role === "author" || role === "admin";

  editorMain.hidden = !canAuthor;
  adminMain.hidden = role !== "admin";

  if (currentUser === null) {
    notice.textContent = "ログインしてください";
  } else if (!canAuthor) {
    notice.textContent = "問題を作るには「作者」の権限が必要です。管理者に権限をもらってください。";
  } else {
    notice.textContent = "";
  }

  if (canAuthor) loadMyQuests();
  if (role === "admin") loadPendingQuests();
}

qCreate.addEventListener("click", async () => {
  const title = qTitle.value.trim();
  if (title === "") {
    qMessage.textContent = "タイトルを入力してください";
    return;
  }

  qCreate.disabled = true;
  const { data, error } = await db
    .from("quests")
    .insert({
      title: title,
      description: qDescription.value.trim(),
      language: qLanguage.value,
      difficulty: Number(qDifficulty.value),
      minutes: Number(qMinutes.value),
    })
    .select("id, title, status, language")
    .single();
  qCreate.disabled = false;

  if (error) {
    console.error(error);
    qMessage.textContent = "作成に失敗しました";
    return;
  }

  qMessage.textContent = "作成しました。上のワークスペースでステージを追加できます";
  qTitle.value = "";
  qDescription.value = "";
  await loadMyQuests();
  selectQuest(data);
});

async function loadMyQuests() {
  const { data, error } = await db
    .from("quests")
    .select("id, title, status, language")
    .eq("author_id", currentUser.id)
    .order("id", { ascending: false });

  myQuests.textContent = "";
  if (error) {
    console.error(error);
    myQuests.textContent = "読み込めませんでした";
    return;
  }
  if (data.length === 0) {
    myQuests.textContent = "まだ問題がありません。上のフォームから作成してください。";
    return;
  }

  const list = el("ul");
  list.className = "styled-list";
  for (const quest of data) list.appendChild(createMyQuestItem(quest));
  myQuests.appendChild(list);

  if (!selectedQuest) {
    const editable = data.find((q) => q.status !== "published");
    if (editable) selectQuest(editable);
  }
}

function createMyQuestItem(quest) {
  const item = el("li");
  item.className = "quest-manage-item";

  const info = el("span", quest.title + " ");
  info.className = "quest-manage-title";
  const badge = el("span", STATUS_LABELS[quest.status]);
  badge.className = "status-pill status-" + quest.status;
  info.appendChild(badge);

  const actions = el("div");
  actions.className = "quest-manage-actions";

  if (quest.status !== "published") {
    actions.appendChild(makeButton("ステージを編集", () => {
      selectQuest(quest);
      stageEditor.scrollIntoView({ behavior: "smooth" });
    }));
  }
  if (quest.status === "draft") {
    const subBtn = makeButton("申請する", () => submitQuest(quest));
    subBtn.className = "success";
    actions.appendChild(subBtn);
    const delBtn = makeButton("削除", () => deleteQuest(quest));
    delBtn.className = "secondary";
    actions.appendChild(delBtn);
  }
  if (quest.status === "pending") {
    const backBtn = makeButton("下書きに戻す", () => changeStatus(quest, "draft"));
    backBtn.className = "secondary";
    actions.appendChild(backBtn);
  }

  item.append(info, actions);
  return item;
}

async function submitQuest(quest) {
  const { count, error } = await db
    .from("stages")
    .select("id", { count: "exact", head: true })
    .eq("quest_id", quest.id);

  if (error) {
    console.error(error);
    alert("確認に失敗しました");
    return;
  }
  if (count === 0) {
    alert("ステージが1つもありません。先にステージを追加してください。");
    return;
  }
  await changeStatus(quest, "pending");
}

async function changeStatus(quest, status) {
  const { data, error } = await db
    .from("quests")
    .update({ status: status })
    .eq("id", quest.id)
    .select("id");

  if (error || !data || data.length === 0) {
    console.error(error);
    alert("変更に失敗しました");
    return;
  }
  onAuthReady();
}

async function deleteQuest(quest) {
  if (!window.confirm("「" + quest.title + "」を削除します。よろしいですか?")) return;

  const { data, error } = await db.from("quests").delete().eq("id", quest.id).select("id");
  if (error || !data || data.length === 0) {
    console.error(error);
    alert("削除に失敗しました");
    return;
  }
  if (selectedQuest !== null && selectedQuest.id === quest.id) {
    selectedQuest = null;
    stageEditor.hidden = true;
    stageListPanel.hidden = true;
  }
  onAuthReady();
}

function selectQuest(quest) {
  selectedQuest = quest;
  stageEditor.hidden = false;
  stageListPanel.hidden = false;
  stageEditorTitle.textContent = quest.title;
  sMessage.textContent = "";
  buildFields(sKind.value);
  loadStages();
}

async function loadStages() {
  const { data, error } = await db
    .from("stages")
    .select("id, position, kind, title")
    .eq("quest_id", selectedQuest.id)
    .order("position");

  stageEditorList.textContent = "";
  if (error) {
    console.error(error);
    stageEditorList.textContent = "読み込めませんでした";
    return;
  }

  currentStages = data;
  if (data.length === 0) {
    const empty = el("li", "まだステージがありません");
    empty.style.color = "var(--text-secondary)";
    stageEditorList.appendChild(empty);
    return;
  }

  for (const stage of data) {
    const item = el("li");
    item.className = "quest-manage-item";
    const info = el("span", KIND_LABELS[stage.kind] + " : " + stage.title);
    const actions = el("div");
    actions.className = "quest-manage-actions";
    const link = el("a", "プレビュー");
    link.href = "stage.html?id=" + stage.id;
    link.target = "_blank";
    link.rel = "noopener";
    const delBtn = makeButton("削除", () => deleteStage(stage));
    delBtn.className = "secondary";
    actions.append(link, delBtn);
    item.append(info, actions);
    stageEditorList.appendChild(item);
  }
}

async function deleteStage(stage) {
  if (!window.confirm("このステージを削除します。よろしいですか?")) return;

  const { data, error } = await db.from("stages").delete().eq("id", stage.id).select("id");
  if (error || !data || data.length === 0) {
    console.error(error);
    alert("削除に失敗しました");
    return;
  }
  loadStages();
}

function buildFields(kind) {
  sFields.textContent = "";
  fields = {};

  if (kind === "problem") {
    fields.testRows = [];
    fields.requirements = [];
    fields.candidates = [];

    const defaultLang = getDefaultLanguage();

    const workspace = el("div");
    workspace.className = "ide-workspace";

    // 左ペイン
    const leftPane = el("section");
    leftPane.className = "ide-left-pane";

    const floatingConsole = el("div");
    floatingConsole.className = "floating-console";
    floatingConsole.hidden = true;

    const consoleHeader = el("div");
    consoleHeader.className = "floating-console-header";
    const closeConsoleBtn = el("button", "閉じる");
    closeConsoleBtn.type = "button";
    closeConsoleBtn.className = "floating-console-close";
    closeConsoleBtn.addEventListener("click", () => {
      floatingConsole.hidden = true;
    });
    consoleHeader.append(el("span", "テスト実行結果"), closeConsoleBtn);

    const consoleOutput = el("pre");
    consoleOutput.className = "floating-console-body";
    floatingConsole.append(consoleHeader, consoleOutput);

    const probHeader = el("div");
    probHeader.className = "problem-header";
    const previewTitle = el("h2", sTitle.value.trim() || "練習問題（タイトル未入力）");
    probHeader.append(previewTitle);

    sTitle.oninput = () => {
      previewTitle.textContent = sTitle.value.trim() || "練習問題（タイトル未入力）";
    };

    const stmtLabel = el("label", "問題文（学習者に表示されます）");
    stmtLabel.style.marginTop = "0";
    fields.statement = makeTextarea(10, "例: 2つの整数が1行ずつ入力されます。合計を出力してください。");
    fields.statement.className = "editor-statement-input";

    const inputPreviewBox = el("div");
    inputPreviewBox.className = "example-box";
    const inputPreviewCode = el("pre", "(テストケース1の入力がここに反映されます)");
    inputPreviewCode.className = "example-code";
    inputPreviewBox.append(el("h4", "入力例（テストケース1）"), inputPreviewCode);

    leftPane.append(floatingConsole, probHeader, stmtLabel, fields.statement, inputPreviewBox);

    // 右ペイン
    const rightPane = el("section");
    rightPane.className = "ide-right-pane";

    const editorBox = el("div");
    editorBox.className = "ide-editor-box";

    const toolbar = el("div");
    toolbar.className = "ide-toolbar";

    const tbLeft = el("div");
    tbLeft.className = "ide-toolbar-left";

    const runBtn = el("button", "実行テスト");
    runBtn.type = "button";
    runBtn.className = "ide-btn ide-btn-run";

    const verifyAllBtn = el("button", "全ケース検証");
    verifyAllBtn.type = "button";
    verifyAllBtn.className = "ide-btn ide-btn-judge";

    const langSelect = el("select");
    langSelect.className = "ide-lang-select";
    langSelect.setAttribute("aria-label", "正解例・検証言語");
    for (const [val, label] of [["python", "Python"], ["javascript", "JavaScript"]]) {
      const opt = el("option", label);
      opt.value = val;
      langSelect.appendChild(opt);
    }
    langSelect.value = defaultLang;
    fields.activeLangSelect = langSelect;

    tbLeft.append(runBtn, verifyAllBtn, langSelect);

    const tbRight = el("div");
    tbRight.className = "ide-toolbar-right";
    const statusBadge = el("span", "正解例コード（非公開）");
    statusBadge.className = "ide-status-badge";
    tbRight.append(statusBadge);

    toolbar.append(tbLeft, tbRight);

    const textareaWrap = el("div");
    textareaWrap.className = "ide-textarea-wrap";
    const gutter = el("div", "1");
    gutter.className = "ide-gutter";
    const solutionEditor = el("textarea");
    solutionEditor.className = "ide-code-input";
    solutionEditor.spellcheck = false;
    fields.solution = solutionEditor;

    attachLineNumbers(solutionEditor, gutter);
    textareaWrap.append(gutter, solutionEditor);
    editorBox.append(toolbar, textareaWrap);
    rightPane.appendChild(editorBox);

    // テストケーステーブル
    const tcPanel = el("div");
    tcPanel.className = "testcase-panel";
    const tcHeaderRow = el("div");
    tcHeaderRow.className = "testcase-panel-header";
    tcHeaderRow.append(el("h4", "テストケース（入力値）"));

    const addCaseBtn = makeButton("+ ケース追加", () => addTestRow());
    addCaseBtn.className = "secondary";
    addCaseBtn.style.padding = "5px 12px";
    addCaseBtn.style.fontSize = "0.82rem";
    tcHeaderRow.appendChild(addCaseBtn);

    const table = el("table");
    table.className = "testcase-table";
    const thead = el("thead");
    const headTr = el("tr");
    const thNo = el("th", "No");
    thNo.style.width = "46px";
    const thStatus = el("th", "検証状態");
    thStatus.style.width = "96px";
    const inputHeaderTh = el("th", "入力");
    headTr.append(thNo, inputHeaderTh, thStatus);
    thead.append(headTr);

    const tbody = el("tbody");
    table.append(thead, tbody);
    tcPanel.append(tcHeaderRow, table);
    rightPane.appendChild(tcPanel);

    workspace.append(leftPane, rightPane);

    // 下部設定カード
    const lowerConfigCard = el("div");
    lowerConfigCard.className = "center-card editor-subconfig-card";

    const analysisStatus = el("p", "正解例コードを入力し、「全ケース検証」でテストケースの動作確認ができます（出力例は表示されません）。");
    analysisStatus.className = "section-caption";

    const dualLangCheck = el("input");
    dualLangCheck.type = "checkbox";
    const dualLangLabel = el("label", "Python と JavaScript の両方で解ける問題にする");
    dualLangLabel.className = "filter-check";
    dualLangLabel.prepend(dualLangCheck);
    fields.dualLangCheck = dualLangCheck;

    const otherLangPanel = el("div");
    otherLangPanel.className = "other-lang-panel";
    otherLangPanel.hidden = true;

    const otherLangTitle = el("h4", "もう一方の言語の正解例・初期コード");
    const otherSolutionEditor = makeTextarea(6, "");
    otherSolutionEditor.style.fontFamily = "var(--font-mono)";
    fields.otherSolution = otherSolutionEditor;

    const otherStarterEditor = makeTextarea(3, "");
    otherStarterEditor.style.fontFamily = "var(--font-mono)";
    fields.otherStarter = otherStarterEditor;

    otherLangPanel.append(
      otherLangTitle,
      labeled("もう一方の言語の正解例コード", otherSolutionEditor),
      labeled("もう一方の言語の初期コード（任意）", otherStarterEditor)
    );

    // 言語ごとのドラフト状態を保持（Python / JavaScript 切替時も入力を失わない）
    const langDrafts = {
      python: {
        solution: "# 正解例のPythonコードを入力\n",
        starter: "",
        requirements: [],
        candidates: [],
      },
      javascript: {
        solution: "// 正解例のJavaScriptコードを入力 (出力: console.log / 入力: readline())\n",
        starter: "",
        requirements: [],
        candidates: [],
      },
    };
    fields.langDrafts = langDrafts;

    fields.starter = makeTextarea(4, "");

    const criteriaBox = el("div");

    function applyLanguageUi(lang, savePrev = false, prevLang = null) {
      if (savePrev && prevLang && langDrafts[prevLang]) {
        langDrafts[prevLang].solution = solutionEditor.value;
        langDrafts[prevLang].starter = fields.starter.value;
        langDrafts[prevLang].requirements = [...fields.requirements];
        langDrafts[prevLang].candidates = [...fields.candidates];
      }

      const draft = langDrafts[lang] || langDrafts.python;
      solutionEditor.value = draft.solution;
      fields.starter.value = draft.starter;
      fields.requirements = [...draft.requirements];
      fields.candidates = [...draft.candidates];

      inputHeaderTh.textContent = lang === "javascript"
        ? "入力 (readline() で読み込む値 / なければ空)"
        : "入力 (input() で読み込む値 / なければ空)";
      solutionEditor.placeholder = lang === "javascript"
        ? "// 正解例のJavaScriptコードを入力"
        : "# 正解例のPythonコードを入力";
      fields.starter.placeholder = lang === "javascript"
        ? "// 学習者のエディタに最初から表示しておくコード（任意）"
        : "# 学習者のエディタに最初から表示しておくコード（任意）";

      const otherLang = lang === "javascript" ? "python" : "javascript";
      otherLangTitle.textContent = getLanguageLabel(otherLang) + " 側（両対応用）の設定";
      otherSolutionEditor.placeholder = otherLang === "javascript"
        ? "// JavaScript の正解例コード"
        : "# Python の正解例コード";
      otherStarterEditor.placeholder = otherLang === "javascript"
        ? "// JavaScript の初期コード（任意）"
        : "# Python の初期コード（任意）";

      for (const t of fields.testRows) {
        t.output = null;
        t.stateBadge.textContent = "未検証";
        t.stateBadge.className = "tc-state-badge pending";
      }

      const all = [...fields.candidates, ...fields.requirements].filter(
        (x, i, a) => a.findIndex((y) => y.type === x.type && y.name === x.name) === i
      );
      renderCriteria(criteriaBox, all);
    }

    let currentEditorLang = defaultLang;
    applyLanguageUi(currentEditorLang, false, null);

    langSelect.addEventListener("change", () => {
      const prev = currentEditorLang;
      currentEditorLang = langSelect.value;
      applyLanguageUi(currentEditorLang, true, prev);
    });

    dualLangCheck.addEventListener("change", () => {
      otherLangPanel.hidden = !dualLangCheck.checked;
    });

    const addTestRow = () => {
      const idx = fields.testRows.length;
      const tr = el("tr");
      const tdNo = el("td", String(idx + 1));

      const tdIn = el("td");
      const inputArea = el("textarea");
      inputArea.rows = 2;
      inputArea.style.width = "100%";
      inputArea.placeholder = "例: 3\n5";
      tdIn.appendChild(inputArea);

      const tdState = el("td");
      const stateBadge = el("span", "未検証");
      stateBadge.className = "tc-state-badge pending";
      tdState.appendChild(stateBadge);

      const rowObj = { input: inputArea, stateBadge, output: null };

      inputArea.addEventListener("input", () => {
        rowObj.output = null;
        stateBadge.textContent = "未検証";
        stateBadge.className = "tc-state-badge pending";
        if (idx === 0) {
          inputPreviewCode.textContent = inputArea.value || "(入力なし)";
        }
      });

      tr.append(tdNo, tdIn, tdState);
      tbody.appendChild(tr);
      fields.testRows.push(rowObj);
    };

    solutionEditor.addEventListener("input", () => {
      for (const t of fields.testRows) {
        t.output = null;
        t.stateBadge.textContent = "未検証";
        t.stateBadge.className = "tc-state-badge pending";
      }
    });

    runBtn.addEventListener("click", async () => {
      runBtn.disabled = true;
      verifyAllBtn.disabled = true;
      floatingConsole.hidden = false;
      consoleOutput.textContent = "実行中…";
      try {
        const runner = getRunnerForLang(currentEditorLang);
        await runner.whenReady();
        const firstIn = fields.testRows.length > 0 ? fields.testRows[0].input.value : "";
        const r = await runner.run(solutionEditor.value, firstIn);
        let out = r.lines.join("\n");
        if (r.timedOut) out += "\n時間切れです";
        consoleOutput.textContent = out || "(出力なし)";
      } catch (e) {
        consoleOutput.textContent = "エラー: " + e.message;
      }
      runBtn.disabled = false;
      verifyAllBtn.disabled = false;
    });

    const verifyAllCases = async () => {
      verifyAllBtn.disabled = true;
      runBtn.disabled = true;
      analysisStatus.textContent = "全テストケースを実行・検証中…";
      try {
        const runner = getRunnerForLang(currentEditorLang);
        await runner.whenReady();
        for (const t of fields.testRows) {
          const r = await runner.run(solutionEditor.value, t.input.value);
          if (r.hasError || r.timedOut) {
            t.output = null;
            t.stateBadge.textContent = "エラー";
            t.stateBadge.className = "tc-state-badge error";
            throw new Error(r.lines.join("\n") || "実行時間切れ");
          }
          t.output = r.lines.join("\n").trim();
          t.stateBadge.textContent = "検証OK";
          t.stateBadge.className = "tc-state-badge ok";
        }
        analysisStatus.textContent = "すべてのテストケースの検証が完了しました。";
      } catch (e) {
        analysisStatus.textContent = "検証エラー: " + e.message;
      }
      verifyAllBtn.disabled = false;
      runBtn.disabled = false;
    };

    verifyAllBtn.addEventListener("click", verifyAllCases);

    const analyzeButton = makeButton("正解例を解析して必須条件候補を抽出", async () => {
      analyzeButton.disabled = true;
      analysisStatus.textContent = getLanguageLabel(currentEditorLang) + " のコードを解析中…";
      try {
        const runner = getRunnerForLang(currentEditorLang);
        await runner.whenReady();
        const candidates = await analyzeCodeByLanguage(runner, solutionEditor.value, currentEditorLang);
        fields.candidates = candidates;
        fields.requirements = [];
        renderCriteria(criteriaBox, candidates);
        analysisStatus.textContent = candidates.length + "個の候補を抽出しました。必須にしたい項目にチェックしてください。";
      } catch (e) {
        analysisStatus.textContent = "解析できませんでした: " + e.message;
      }
      analyzeButton.disabled = false;
    });

    const addRuleType = el("select");
    for (const [v, label] of [["syntax", "構文"], ["call", "関数・命令"], ["variable", "変数名"], ["operator", "演算子"]]) {
      const opt = el("option", label);
      opt.value = v;
      addRuleType.appendChild(opt);
    }
    const addRuleName = el("input");
    addRuleName.placeholder = "例: For / ForOf / FunctionDef / console.log";
    const addRuleButton = makeButton("条件を追加", () => {
      const rule = { type: addRuleType.value, name: addRuleName.value.trim() };
      if (!rule.name) return;
      if (!fields.requirements.some((x) => x.type === rule.type && x.name === rule.name)) {
        fields.requirements.push(rule);
      }
      const all = [...(fields.candidates || []), ...fields.requirements].filter(
        (x, i, a) => a.findIndex((y) => y.type === x.type && y.name === x.name) === i
      );
      renderCriteria(criteriaBox, all);
      addRuleName.value = "";
    });

    const ruleAddBar = el("div");
    ruleAddBar.className = "flex-row mt";
    ruleAddBar.append(addRuleType, addRuleName, addRuleButton);

    const analyzeWrap = el("div");
    analyzeWrap.appendChild(analyzeButton);

    addTestRow();

    lowerConfigCard.append(
      el("h3", "追加オプション・必須条件設定"),
      analysisStatus,
      dualLangLabel,
      otherLangPanel,
      labeled("最初から書いておくコード（なくてもOK）", fields.starter),
      el("hr"),
      el("h4", "構文・内容の必須条件"),
      el("p", "正解例から自動抽出した候補にチェックを入れるか、独自条件を追加できます。"),
      analyzeWrap,
      criteriaBox,
      ruleAddBar
    );

    sFields.append(workspace, lowerConfigCard);
    return;
  }

  if (kind === "study") {
    const card = el("div");
    card.className = "center-card";
    fields.slideRows = [];
    const box = el("div");

    const addSlideRow = () => {
      const title = el("input");
      title.type = "text";
      title.maxLength = 100;
      title.style.width = "100%";
      const text = makeTextarea(3);

      const codeArea = makeTextarea(
        5,
        getDefaultLanguage() === "javascript" ? "// コード例（任意）" : "# コード例（任意）"
      );
      codeArea.style.fontFamily = "var(--font-mono)";

      const row = el("section");
      row.className = "card";
      row.append(
        el("h4", "スライド " + (fields.slideRows.length + 1)),
        labeled("スライドのタイトル", title),
        labeled("説明", text),
        labeled("コード例（出力例は表示されません）", codeArea)
      );
      box.appendChild(row);
      fields.slideRows.push({ title: title, text: text, code: codeArea });
    };

    addSlideRow();
    card.append(box, makeButton("スライドを追加", addSlideRow));
    sFields.append(card);
    return;
  }

  if (kind === "fill") {
    const card = el("div");
    card.className = "center-card";
    fields.statement = makeTextarea(3);
    fields.template = makeTextarea(5);
    fields.answers = makeTextarea(3);
    card.append(
      labeled("問題文", fields.statement),
      labeled("コード(空欄は ___ とアンダーバー3つで書く)", fields.template),
      labeled("答え(空欄の順に、1行に1つ)", fields.answers)
    );
    sFields.append(card);
  }
}

function renderCriteria(container, candidates) {
  container.textContent = "";
  if (!candidates.length) {
    container.textContent = "候補はありません。必要なら条件を手動追加してください。";
    return;
  }
  candidates.forEach((rule) => {
    const label = el("label");
    label.className = "criteria-item";
    const check = el("input");
    check.type = "checkbox";
    check.checked = fields.requirements.some((x) => x.type === rule.type && x.name === rule.name);
    check.addEventListener("change", () => {
      if (check.checked) {
        if (!fields.requirements.some((x) => x.type === rule.type && x.name === rule.name)) {
          fields.requirements.push(rule);
        }
      } else {
        fields.requirements = fields.requirements.filter(
          (x) => !(x.type === rule.type && x.name === rule.name)
        );
      }
    });
    label.append(check, " ", rule.type + ": " + rule.name);
    container.appendChild(label);
  });
}

async function buildContent(kind) {
  if (kind === "study") {
    const slides = fields.slideRows
      .map((r) => ({
        title: r.title.value.trim(),
        text: r.text.value.trim(),
        code: r.code.value.trim(),
      }))
      .filter((s) => s.title !== "" || s.text !== "" || s.code !== "");

    if (slides.length === 0) throw new Error("スライドを1つ以上書いてください");
    if (slides.some((s) => s.title === "" || s.text === "")) {
      throw new Error("スライドのタイトルと説明は必須です");
    }
    return { slides: slides };
  }

  const statement = fields.statement.value.trim();
  if (statement === "") throw new Error("問題文を入力してください");

  if (kind === "fill") {
    const template = fields.template.value.trimEnd();
    const blanks = fields.answers.value
      .split("\n")
      .map((s) => s.trim())
      .filter((s) => s !== "");
    const blankCount = template.split("___").length - 1;

    if (blankCount === 0) throw new Error("コードに ___ の空欄がありません");
    if (blanks.length !== blankCount) {
      throw new Error("空欄は" + blankCount + "個ですが、答えは" + blanks.length + "個です");
    }
    return { statement: statement, template: template, blanks: blanks };
  }

  const activeLang = fields.activeLangSelect ? fields.activeLangSelect.value : getDefaultLanguage();
  const solCode = fields.solution.value;
  if (!solCode.trim()) {
    throw new Error("正解例の" + getLanguageLabel(activeLang) + "コードを入力してください");
  }
  if (fields.testRows.length === 0) throw new Error("テストケースを1つ以上追加してください");

  const primaryRunner = getRunnerForLang(activeLang);
  await primaryRunner.whenReady();

  const computedTests = [];
  for (const t of fields.testRows) {
    const r = await primaryRunner.run(solCode, t.input.value);
    if (r.hasError || r.timedOut) {
      throw new Error("正解例の実行エラー: " + (r.lines.join("\n") || "時間切れ"));
    }
    const expected = r.lines.join("\n").trim();
    t.output = expected;
    t.stateBadge.textContent = "検証OK";
    t.stateBadge.className = "tc-state-badge ok";
    computedTests.push({
      input: t.input.value.trimEnd(),
      expected,
    });
  }

  const primaryVariant = {
    starter: fields.starter.value,
    solutionCode: solCode,
    tests: computedTests,
    requirements: fields.requirements || [],
  };

  if (fields.dualLangCheck && fields.dualLangCheck.checked) {
    const otherLang = activeLang === "javascript" ? "python" : "javascript";
    const otherSol = fields.otherSolution.value;
    if (!otherSol.trim()) {
      throw new Error("両対応にする場合は " + getLanguageLabel(otherLang) + " の正解例コードも入力してください");
    }
    const otherRunner = getRunnerForLang(otherLang);
    await otherRunner.whenReady();

    const otherTests = [];
    for (const row of fields.testRows) {
      const r = await otherRunner.run(otherSol, row.input.value);
      if (r.hasError || r.timedOut) {
        throw new Error(getLanguageLabel(otherLang) + " 正解例の実行エラー: " + (r.lines.join("\n") || "時間切れ"));
      }
      otherTests.push({
        input: row.input.value.trimEnd(),
        expected: r.lines.join("\n").trim(),
      });
    }

    const otherVariant = {
      starter: fields.otherStarter.value,
      solutionCode: otherSol,
      tests: otherTests,
      requirements: [],
    };

    const variants = activeLang === "python"
      ? { python: primaryVariant, javascript: otherVariant }
      : { javascript: primaryVariant, python: otherVariant };

    return {
      statement,
      starter: primaryVariant.starter,
      solutionCode: primaryVariant.solutionCode,
      tests: primaryVariant.tests,
      requirements: primaryVariant.requirements,
      variants,
    };
  }

  return {
    statement,
    starter: primaryVariant.starter,
    solutionCode: primaryVariant.solutionCode,
    tests: primaryVariant.tests,
    requirements: primaryVariant.requirements,
  };
}

sKind.addEventListener("change", () => buildFields(sKind.value));

sAdd.addEventListener("click", async () => {
  if (selectedQuest === null) return;

  const title = sTitle.value.trim();
  const kind = sKind.value;
  let content = null;

  sAdd.disabled = true;
  try {
    if (title === "") throw new Error("ステージタイトルを入力してください");
    content = await buildContent(kind);
  } catch (e) {
    sMessage.textContent = e.message;
    sAdd.disabled = false;
    return;
  }

  const position =
    currentStages.length === 0 ? 1 : Math.max(...currentStages.map((s) => s.position)) + 1;

  const { error } = await db.from("stages").insert({
    quest_id: selectedQuest.id,
    position: position,
    kind: kind,
    title: title,
    content: content,
  });
  sAdd.disabled = false;

  if (error) {
    console.error(error);
    sMessage.textContent = "追加に失敗しました";
    return;
  }

  sMessage.textContent = "ステージを追加しました";
  sTitle.value = "";
  buildFields(kind);
  loadStages();
});

async function loadPendingQuests() {
  const { data, error } = await db
    .from("quests")
    .select("id, title, description, author_id")
    .eq("status", "pending")
    .order("id");

  pendingQuests.textContent = "";
  if (error) {
    console.error(error);
    pendingQuests.textContent = "読み込めませんでした";
    return;
  }
  if (data.length === 0) {
    pendingQuests.textContent = "承認待ちはありません";
    return;
  }

  const authorIds = [...new Set(data.map((q) => q.author_id).filter((id) => id !== null))];
  const questIds = data.map((q) => q.id);
  const profilesResult = await db.from("profiles").select("id, nickname").in("id", authorIds);
  const stagesResult = await db
    .from("stages")
    .select("id, quest_id, position, kind, title")
    .in("quest_id", questIds)
    .order("position");

  const nicknames = new Map((profilesResult.data || []).map((p) => [p.id, p.nickname]));
  const stages = stagesResult.data || [];

  for (const quest of data) {
    const box = el("section");
    box.className = "card";
    box.append(
      el("h3", quest.title),
      el("p", "作者: " + (nicknames.get(quest.author_id) || "不明")),
      el("p", quest.description)
    );

    const list = el("ol");
    for (const stage of stages.filter((s) => s.quest_id === quest.id)) {
      const item = el("li", KIND_LABELS[stage.kind] + ": " + stage.title + " ");
      const link = el("a", "確認する");
      link.href = "stage.html?id=" + stage.id;
      link.target = "_blank";
      link.rel = "noopener";
      item.appendChild(link);
      list.appendChild(item);
    }

    const actRow = el("div");
    actRow.style.display = "flex";
    actRow.style.gap = "8px";
    const pubBtn = makeButton("承認して公開", () => changeStatus(quest, "published"));
    pubBtn.className = "success";
    const retBtn = makeButton("差し戻し", () => changeStatus(quest, "draft"));
    retBtn.className = "secondary";
    actRow.append(pubBtn, retBtn);

    box.append(list, actRow);
    pendingQuests.appendChild(box);
  }
}
