// マイページの表示(auth.js の renderAuth から呼ばれる)
const mypageMain = document.getElementById("mypage-main");
const mypageLoading = document.getElementById("mypage-loading");
let clearedCount = null;

async function loadClearedCount() {
  if (currentUser === null) return;
  const { count, error } = await db
    .from("stage_progress")
    .select("stage_id", { count: "exact", head: true });
  if (error) {
    console.error(error);
    return;
  }
  clearedCount = count;
  window.renderMyPage();
}

window.renderMyPage = function () {
  if (currentUser === null || currentProfile === null) return;
  mypageLoading.hidden = true;
  mypageMain.hidden = false;

  const name = currentProfile.nickname || "";
  document.getElementById("mypage-avatar").textContent = Array.from(name)[0] || "?";
  document.getElementById("mypage-name").textContent = name;
  document.getElementById("mypage-role").textContent = ROLE_LABELS[currentProfile.role] || "";

  const pts = Math.max(0, Number(currentProfile.points) || 0);
  const rank = calcRank(pts);
  const rem = calcNextRankRemaining(pts);
  document.getElementById("stat-level").textContent = "Lv." + rank;
  document.getElementById("stat-points").textContent = pts + " pt";
  document.getElementById("stat-cleared").textContent = clearedCount === null ? "-" : clearedCount + " 個";
  document.getElementById("mypage-bar-fill").style.width = (rank >= MAX_RANK ? 100 : pts % POINTS_PER_RANK) + "%";
  document.getElementById("mypage-bar-text").textContent =
    rank >= MAX_RANK ? "MAX ランク到達 (Lv.100)" : "次のレベルまであと " + rem + " pt";
};

document.addEventListener("auth-ready", loadClearedCount);
