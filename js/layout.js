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
  if (active === "login") active = "mypage";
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

  const headerAccount = make("div", "header-account");
  headerAccount.id = "header-account";

  const headerRight = make("div", "site-header-right");
  headerRight.append(modeSwitch, headerAccount);

  inner.append(titleLink, headerRight);
  header.appendChild(inner);

  // ログイン状態に合わせて、ヘッダー右のアカウント表示を作り直す(auth.js から呼ばれる)
  window.renderHeaderAccount = function (user, profile) {
    headerAccount.textContent = "";
    if (!user) {
      headerAccount.append(
        makeLink("ログイン", "login.html", "header-login-link"),
        makeLink("新規登録", "login.html", "header-signup-link")
      );
      return;
    }
    const name = profile && profile.nickname ? profile.nickname : "マイページ";
    const link = makeLink("", "mypage.html", "header-user-link");
    const avatar = make("span", "avatar avatar-sm", Array.from(name)[0] || "?");
    link.appendChild(avatar);
    if (profile) {
      const pts = Math.max(0, Number(profile.points) || 0);
      const lv = typeof calcRank === "function" ? calcRank(pts) : 1;
      link.appendChild(make("span", "header-lv", "Lv." + lv));
    }
    headerAccount.appendChild(link);
  };
  window.renderHeaderAccount(null, null);

  // ----- サイドバー -----
  const menu = [
    { key: "problems", label: "学習", href: "index.html" },
    { key: "quests", label: "問題", href: "quests.html" },
    { key: "new", label: "新着問題", href: "new.html" },
    { key: "editor", label: "問題を作る", href: "editor.html" },
    { key: "mypage", label: "マイページ", href: "mypage.html" },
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

  const sidebarInner = make("div", "sidebar-inner");
  sidebarInner.append(sideNav);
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
