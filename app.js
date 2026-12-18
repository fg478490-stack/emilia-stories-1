const $ = s => document.querySelector(s);
const api = async (url, options={}) => {
  const res = await fetch(url, options);
  const data = await res.json().catch(()=>({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong.");
  return data;
};
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
$("#year").textContent = new Date().getFullYear();
let currentStory = null;
async function loadStories() {
  const params = new URLSearchParams();
  if ($("#search").value.trim()) params.set("q", $("#search").value.trim());
  if ($("#language").value) params.set("language", $("#language").value);
  if ($("#category").value) params.set("category", $("#category").value);
  const stories = await api("/api/stories?" + params);
  const host = $("#library");
  if (!stories.length) {
    host.innerHTML = `<div class="empty"><span>✦</span><h3>Your story universe is waiting</h3><p>No stories match your search yet. Check back soon.</p></div>`;
    return;
  }
  host.innerHTML = `<div class="grid">${stories.map(s=>`<article class="story-card" data-id="${s.id}">
    <div class="cover">${s.cover ? `<img src="${esc(s.cover)}" alt="">` : "E"}</div>
    <h3>${esc(s.title)}</h3><div class="meta">${esc(s.language)} · ${esc(s.category)} · ${s.episode_count} episodes</div>
  </article>`).join("")}</div><div id="storyDetail"></div>`;
  host.querySelectorAll(".story-card").forEach(card=>card.addEventListener("click",()=>openStory(card.dataset.id)));
}
async function openStory(id) {
  const story = await api("/api/stories/" + id);
  currentStory = story;
  const detail = $("#storyDetail");
  detail.innerHTML = `<div class="episode-panel"><p class="eyebrow">${esc(story.language)} · ${esc(story.category)}</p><h2>${esc(story.title)}</h2><p class="muted">${esc(story.description)}</p><h3>Episodes</h3>
  ${story.episodes.length ? story.episodes.map(ep=>`<div class="episode-row"><div><b>${esc(ep.title)}</b><div class="meta">Season ${ep.season} · Episode ${ep.episode_number} ${ep.duration ? "· "+esc(ep.duration):""}</div></div><button class="play-btn" data-episode="${ep.id}" data-audio="${esc(ep.audio)}" data-title="${esc(ep.title)}">▶</button></div>`).join("") : `<p class="muted">Episodes coming soon.</p>`}
  </div>`;
  detail.querySelectorAll(".play-btn").forEach(btn=>btn.addEventListener("click",()=>playEpisode(btn.dataset.episode,btn.dataset.audio,btn.dataset.title,story.title,story.cover)));
  detail.scrollIntoView({behavior:"smooth",block:"nearest"});
}
function playEpisode(id, src, title, story, cover) {
  $("#player").hidden = false; $("#trackTitle").textContent = title; $("#trackStory").textContent = story;
  $("#miniCover").textContent = cover ? "" : "E";
  if (cover) $("#miniCover").style.backgroundImage = `url("${cover}")`;
  $("#audio").src = src; $("#audio").play().catch(()=>{});
  api("/api/plays/" + id,{method:"POST"}).catch(()=>{});
}
$("#closePlayer").onclick=()=>{ $("#audio").pause(); $("#player").hidden=true; };
$("#search").addEventListener("input",()=>loadStories().catch(console.error));
$("#language").onchange=()=>loadStories().catch(console.error);
$("#category").onchange=()=>loadStories().catch(console.error);
$("#adminOpen").onclick=async()=>{ $("#adminModal").hidden=false; await refreshAdmin(); };
document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>$("#"+b.dataset.close).hidden=true);
$("#adminModal").addEventListener("click",e=>{if(e.target.id==="adminModal")e.target.hidden=true;});
async function refreshAdmin() {
  try {
    const s=await api("/api/session");
    $("#loginView").hidden=s.authenticated; $("#dashboardView").hidden=!s.authenticated;
    if(s.authenticated) await loadAdminData();
  } catch(e) {}
}
async function loadAdminData() {
  const [stats,stories]=await Promise.all([api("/api/admin/stats"),api("/api/admin/stories")]);
  $("#statStories").textContent=stats.stories; $("#statEpisodes").textContent=stats.episodes; $("#statPlays").textContent=stats.plays;
  $("#storySelect").innerHTML=stories.map(s=>`<option value="${s.id}">${esc(s.title)}</option>`).join("");
  $("#manageList").innerHTML=stories.map(s=>`<div class="manage-item"><span>${esc(s.title)} <small class="meta">(${s.episode_count} eps)</small></span><button class="delete" data-delete="${s.id}">Delete</button></div>`).join("") || `<p class="muted">No stories yet.</p>`;
  $("#manageList").querySelectorAll("[data-delete]").forEach(b=>b.onclick=async()=>{if(confirm("Delete this story and its episodes?")){await api("/api/stories/"+b.dataset.delete,{method:"DELETE"});await loadAdminData();await loadStories();}});
}
$("#loginForm").onsubmit=async e=>{e.preventDefault();$("#loginError").textContent="";try{await api("/api/login",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target))),headers:{"Content-Type":"application/json"}});e.target.reset();await refreshAdmin();}catch(err){$("#loginError").textContent=err.message;}};
$("#storyForm").onsubmit=async e=>{e.preventDefault();try{const result=await api("/api/stories",{method:"POST",body:new FormData(e.target)});$("#storyMessage").textContent="Story created. Now upload its first episode.";e.target.reset();await loadAdminData();await loadStories();$("#storySelect").value=result.id;}catch(err){$("#storyMessage").textContent=err.message;}};
$("#episodeForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);const id=f.get("story_id");try{await api("/api/stories/"+id+"/episodes",{method:"POST",body:f});$("#episodeMessage").textContent="Episode uploaded successfully.";e.target.reset();await loadAdminData();await loadStories();}catch(err){$("#episodeMessage").textContent=err.message;}};
$("#logout").onclick=async()=>{await api("/api/logout",{method:"POST"});await refreshAdmin();};
loadStories().catch(err=>{$("#library").innerHTML=`<div class="empty"><h3>Unable to load the library</h3><p>${esc(err.message)}</p></div>`;});
