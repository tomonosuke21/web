// 全ページ共通のヘッダーとサイドバーを作る
(function () {
  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function makeLink(label, href, className) {
    const a = make("a", className, label);
    a.href = href;
    return a;
  }

  function readMode() {
    try {
      const saved = localStorage.getItem("learning_lang_mode");
      if (saved === "python" || saved === "javascript" || saved === "all") return saved;
    } catch (_) {}
    return "python";
  }

  function writeMode(mode) {
    try {
      localStorage.setItem("learning_lang_mode", mode);
    } catch (_) {}
    document.dispatchEvent(new CustomEvent("language-mode-change", { detail: { mode } }));
  }

  let active = document.body.dataset.page || "";
  if (active === "quest") active = "quests";
  if (active === "stage") {
    const from = new URLSearchParams(window.location.search).get("from");
    active = from === "problems" || from === "new" ? from : "quests";
  }

  // ----- ヘッダー(左にタイトル、右に言語モード切替ボタン) -----
  const header = make("header", "site-header");
  const inner = make("div", "site-header-inner");
  const titleLink = makeLink("プログラミング", "index.html", "site-title");

  const modeSwitch = make("div", "lang-mode-switch");
  modeSwitch.setAttribute("role", "group");
  modeSwitch.setAttribute("aria-label", "学習言語モード切替");

  const modeDefs = [
    { id: "python", label: "Python" },
    { id: "javascript", label: "JavaScript" },
    { id: "all", label: "すべて" },
  ];
  const modeButtons = new Map();

  function syncModeButtons(currentMode) {
    for (const [id, btn] of modeButtons.entries()) {
      btn.classList.toggle("active", id === currentMode);
      btn.setAttribute("aria-pressed", String(id === currentMode));
    }
  }

  for (const m of modeDefs) {
    const btn = make("button", "lang-mode-btn", m.label);
    btn.type = "button";
    btn.dataset.langMode = m.id;
    btn.addEventListener("click", () => {
      writeMode(m.id);
      syncModeButtons(m.id);
    });
    modeButtons.set(m.id, btn);
    modeSwitch.appendChild(btn);
  }
  syncModeButtons(readMode());

  document.addEventListener("language-mode-change", (e) => {
    const nextMode = (e.detail && e.detail.mode) || readMode();
    syncModeButtons(nextMode);
  });

  inner.append(titleLink, modeSwitch);
  header.appendChild(inner);

  // ----- サイドバー -----
  const menu = [
    { key: "problems", label: "学習", href: "index.html" },
    { key: "quests", label: "問題", href: "quests.html" },
    { key: "new", label: "新着問題", href: "new.html" },
    { key: "editor", label: "問題を作る", href: "editor.html" },
  ];
  const sideNav = make("nav", "sidebar-nav");
  let createLink = null;
  for (const item of menu) {
    const link = makeLink(item.label, item.href, item.key === active ? "active" : "");
    if (item.key === "editor") {
      link.hidden = true;
      createLink = link;
    }
    sideNav.appendChild(link);
  }

  // ----- ログインとニックネーム -----
  const account = make("div", "sidebar-account");

  const login = make("button", "", "GitHubでログイン");
  login.id = "login";
  const logout = make("button", "secondary", "ログアウト");
  logout.id = "logout";
  logout.hidden = true;
  const user = make("span");
  user.id = "user";

  const edit = make("div");
  edit.id = "profile-edit";
  edit.hidden = true;
  const label = make("label", "", "ニックネーム");
  label.htmlFor = "nickname-input";
  const input = make("input");
  input.id = "nickname-input";
  input.type = "text";
  input.maxLength = 20;
  const save = make("button", "", "保存");
  save.id = "nickname-save";
  const message = make("span");
  message.id = "nickname-message";
  edit.append(label, input, save, message);

  account.append(login, logout, user, edit);

  const sidebarInner = make("div", "sidebar-inner");
  sidebarInner.append(sideNav, account);
  const sidebar = make("aside", "sidebar");
  sidebar.appendChild(sidebarInner);

  const content = make("div", "app-content");
  for (const node of Array.from(document.body.childNodes)) {
    if (node.nodeName !== "SCRIPT") content.appendChild(node);
  }

  const shell = make("div", "app-shell");
  shell.append(sidebar, content);
  document.body.prepend(header, shell);

  document.addEventListener("auth-ready", () => {
    const role = currentProfile ? currentProfile.role : null;
    if (createLink) createLink.hidden = !(role === "author" || role === "admin");
  });
})();
