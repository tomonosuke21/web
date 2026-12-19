const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const loginButton = document.getElementById("login");
const logoutButton = document.getElementById("logout");
const userText = document.getElementById("user");
const profileEdit = document.getElementById("profile-edit");
const nicknameInput = document.getElementById("nickname-input");
const nicknameSave = document.getElementById("nickname-save");
const nicknameMessage = document.getElementById("nickname-message");

let currentUser = null;    // ログイン中のユーザー(いなければ null)
let currentProfile = null; // プロフィール { nickname, role, points }

const ROLE_LABELS = { student: "受講者", author: "作者", admin: "管理者" };

// プロフィールをSupabaseから取ってくる
async function loadProfile() {
  if (currentUser === null) {
    currentProfile = null;
    return;
  }
  const { data, error } = await db
    .from("profiles")
    .select("nickname, role, points")
    .eq("id", currentUser.id)
    .single();

  if (error) {
    console.error("loadProfile error:", error);
    currentProfile = null;
    return;
  }
  currentProfile = data;
}

// 画面の表示を、今の状態に合わせる
function renderAuth() {
  const loggedIn = currentUser !== null;
  if (loginButton) loginButton.hidden = loggedIn;
  if (logoutButton) logoutButton.hidden = !loggedIn;
  if (profileEdit) profileEdit.hidden = !loggedIn;

  if (typeof window.renderHeaderAccount === "function") {
    window.renderHeaderAccount(currentUser, currentProfile);
  }

  if (userText) {
    if (!loggedIn) {
      userText.textContent = "ログインしていません";
    } else if (currentProfile === null) {
      userText.textContent = "ログイン中";
    } else {
      const roleLabel = ROLE_LABELS[currentProfile.role] || "";
      userText.textContent = currentProfile.nickname + (roleLabel ? "(" + roleLabel + ")" : "");
    }
  }
  if (loggedIn && currentProfile !== null && nicknameInput) {
    nicknameInput.value = currentProfile.nickname;
  }

  // マイページ側の表示(mypage.js が定義している)
  if (typeof window.renderMyPage === "function") window.renderMyPage();
}

// ポイントを加算する(DB側の関数 add_points を呼び、加算後のプロフィールを取り直す)
async function addPoints(delta) {
  const addVal = Math.floor(Number(delta) || 0);
  if (!currentUser || addVal <= 0) return null;

  const { error: rpcError } = await db.rpc("add_points", { add_amount: addVal });
  if (rpcError) {
    console.error("ポイント加算エラー:", rpcError);
    return null;
  }

  // 加算後の最新のプロフィールを取得する
  const { data: latest, error: fetchError } = await db
    .from("profiles")
    .select("nickname, role, points")
    .eq("id", currentUser.id)
    .single();

  if (fetchError || !latest) {
    console.error("ポイント取得エラー:", fetchError);
    return null;
  }

  currentProfile = latest;
  const newPts = Math.max(0, Number(latest.points) || 0);
  const oldPts = Math.max(0, newPts - addVal);
  const oldRank = typeof calcRank === "function" ? calcRank(oldPts) : Math.min(100, Math.floor(oldPts / 100) + 1);
  const newRank = typeof calcRank === "function" ? calcRank(newPts) : Math.min(100, Math.floor(newPts / 100) + 1);

  renderAuth();
  return { added: addVal, oldPts, newPts, oldRank, newRank };
}

// ログイン状態が変わるたびに呼ばれる(ページを開いた直後も1回呼ばれる)
db.auth.onAuthStateChange((event, session) => {
  currentUser = session ? session.user : null;
  renderAuth(); // まず、ログイン状態だけ反映する

  // プロフィールは少し待ってから取る
  // (コールバックの中で直接Supabaseを呼ぶと、止まることがあるため)
  setTimeout(async () => {
    const page = document.body.dataset.page;
    if (currentUser && page === "login") {
      window.location.replace("index.html");
      return;
    }
    if (!currentUser && page === "mypage") {
      window.location.replace("login.html");
      return;
    }
    await loadProfile();
    renderAuth();
    if (typeof onAuthReady === "function") onAuthReady();
    document.dispatchEvent(new Event("auth-ready"));
  }, 0);
});

// GitHubでログイン
// (ログイン後は index.html に戻る。Supabase側の許可済みURLと同じ場所)
if (loginButton) {
  loginButton.addEventListener("click", () => {
    const dir = window.location.pathname.replace(/[^/]*$/, "");
    db.auth.signInWithOAuth({
      provider: "github",
      options: { redirectTo: window.location.origin + dir + "index.html" },
    });
  });
}

if (logoutButton) {
  logoutButton.addEventListener("click", async () => {
    await db.auth.signOut();
    window.location.href = "login.html";
  });
}

// ニックネームを保存する
if (nicknameSave) nicknameSave.addEventListener("click", async () => {
  const name = nicknameInput.value.trim();
  if (name.length < 2 || name.length > 20) {
    nicknameMessage.textContent = "2〜20文字で入力してください";
    return;
  }

  nicknameSave.disabled = true;
  const { error } = await db
    .from("profiles")
    .update({ nickname: name })
    .eq("id", currentUser.id);
  nicknameSave.disabled = false;

  if (error) {
    console.error(error);
    // 23505 は「すでにその名前がある」というエラー番号
    nicknameMessage.textContent =
      error.code === "23505" ? "その名前はすでに使われています" : "保存に失敗しました";
    return;
  }

  nicknameMessage.textContent = "保存しました";
  await loadProfile();
  renderAuth();
});

// 成績を保存する(結果を、画面に出すメッセージで返す)
async function saveResult(problemId, passed, code) {
  if (currentUser === null) {
    return "ログインすると成績が保存されます";
  }
  const { error } = await db.from("results").insert({
    problem_id: problemId,
    passed: passed,
    code: code,
  });
  if (error) {
    console.error(error);
    return "保存に失敗しました";
  }
  return "成績を保存しました";
}