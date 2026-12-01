/* ===== Sudan Med Hub — Duolingo-style Medical Learning App ===== */

const BLOG_ID  = "8386237347151322294";
const BLOG_URL = "https://sudanmedic.blogspot.com";
const FEED_URL = `https://www.blogger.com/feeds/${BLOG_ID}/posts/default`;
const CACHE_KEY = "smh_posts_cache_v3";
const PROGRESS_KEY = "smh_progress_v3";
const SETTINGS_KEY = "smh_settings_v3";

let allPosts = [];
let mcqPosts = [];
let readingPosts = [];
let currentQuestions = [];
let currentQIndex = 0;
let currentCorrect = 0;
let sessionMistakes = [];
let currentAnswered = false;
let hearts = 5;
let selectedMcqCategory = "All";
let selectedReadCategory = "All";
let selectedSectionCategory = "All";
let soundEnabled = true;
let audioCtx = null;

let progress = loadJSON(PROGRESS_KEY, {
  xp:0, completed:0, correct:0, streak:0, bestStreak:0,
  hearts:5, lastPlayDate:null, dailyStreak:0,
  badges:[], history:{}
});
let settings = loadJSON(SETTINGS_KEY, { theme:"light", sound:true, onboarded:false });
soundEnabled = settings.sound;

/* ===== UTIL ===== */
function loadJSON(key, def){
  try{ const v = localStorage.getItem(key); return v ? {...def, ...JSON.parse(v)} : def; }
  catch(e){ return def; }
}
function saveJSON(key, obj){
  try{ localStorage.setItem(key, JSON.stringify(obj)); }catch(e){}
}
function todayKey(){ return new Date().toISOString().slice(0,10); }
function trackEvent(name, params={}){
  if(typeof window.gtag === "function") window.gtag("event", name, { app_name:"Sudan Med Hub", ...params });
}

/* ===== THEME ===== */
function applyTheme(){
  document.body.classList.toggle("dark", settings.theme === "dark");
  const btn = document.getElementById("themeToggle");
  if(btn) btn.textContent = settings.theme === "dark" ? "☀️" : "🌙";
}
function toggleTheme(){
  settings.theme = settings.theme === "dark" ? "light" : "dark";
  saveJSON(SETTINGS_KEY, settings);
  applyTheme();
  trackEvent("theme_toggle", { theme: settings.theme });
}

/* ===== ONBOARDING ===== */
function finishOnboarding(){
  settings.onboarded = true;
  saveJSON(SETTINGS_KEY, settings);
  const el = document.getElementById("onboarding");
  el.classList.add("hide");
  setTimeout(()=> el.style.display = "none", 400);
  trackEvent("onboarding_complete");
}

/* ===== SOUND ===== */
function getAudio(){
  try{
    if(!audioCtx){
      const AC = window.AudioContext || window.webkitAudioContext;
      if(!AC) return null;
      audioCtx = new AC();
    }
    if(audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  }catch(e){ return null; }
}
function playTone(freq, dur, type="sine", vol=0.08, delay=0){
  if(!soundEnabled) return;
  const ctx = getAudio(); if(!ctx) return;
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
  gain.gain.setValueAtTime(vol, ctx.currentTime + delay);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + dur);
  osc.connect(gain); gain.connect(ctx.destination);
  osc.start(ctx.currentTime + delay);
  osc.stop(ctx.currentTime + delay + dur);
}
function playCorrect(){ playTone(523,.14,"sine",.08,0); playTone(659,.14,"sine",.08,.13); playTone(784,.24,"sine",.09,.26); }
function playWrong(){ playTone(240,.16,"triangle",.07,0); playTone(180,.22,"triangle",.06,.15); }
function playComplete(){ playTone(523,.14,"sine",.08,0); playTone(659,.14,"sine",.08,.14); playTone(784,.14,"sine",.08,.28); playTone(1046,.32,"sine",.09,.42); }
function vibrate(p){ try{ if(navigator.vibrate) navigator.vibrate(p); }catch(e){} }
function toggleSound(){
  soundEnabled = !soundEnabled;
  settings.sound = soundEnabled;
  saveJSON(SETTINGS_KEY, settings);
  const btn = document.getElementById("soundToggle");
  if(btn) btn.textContent = soundEnabled ? "🔊" : "🔇";
  if(soundEnabled) playTone(600,.1);
}

/* ===== BLOGGER FEED ===== */
function loadFeed(){
  return new Promise((resolve, reject)=>{
    const cb = "smhCb_" + Date.now() + "_" + Math.floor(Math.random()*9999);
    const script = document.createElement("script");
    const timer = setTimeout(()=>{ cleanup(); reject(new Error("timeout")); }, 20000);
    function cleanup(){
      clearTimeout(timer);
      try{ delete window[cb]; }catch(e){ window[cb] = undefined; }
      script.remove();
    }
    window[cb] = data => { cleanup(); resolve(data); };
    script.onerror = ()=>{ cleanup(); reject(new Error("network")); };
    script.src = `${FEED_URL}?alt=json-in-script&max-results=200&callback=${cb}`;
    document.body.appendChild(script);
  });
}

function getEntryText(e){ return e?.content?.$t || e?.summary?.$t || ""; }
function getLabels(e){ return (e.category || []).map(c=>c.term).filter(Boolean); }
function getPostUrl(e){
  const l = (e.link || []).find(x=>x.rel === "alternate");
  return l ? l.href : BLOG_URL;
}
function stripHTML(html){
  const d = document.createElement("div");
  d.innerHTML = html || "";
  d.querySelectorAll("script,style,noscript").forEach(x=>x.remove());
  return (d.textContent || "").replace(/\s+/g," ").trim();
}
function cleanHTML(html){
  const d = document.createElement("div");
  d.innerHTML = html || "";
  d.querySelectorAll("script,style,iframe,object,embed").forEach(x=>x.remove());
  d.querySelectorAll("*").forEach(el=>{
    [...el.attributes].forEach(a=>{
      if(a.name.toLowerCase().startsWith("on")) el.removeAttribute(a.name);
    });
    if(el.tagName === "A"){ el.setAttribute("target","_blank"); el.setAttribute("rel","noopener"); }
  });
  return d.innerHTML;
}
function normalizePost(entry){
  const rawHTML = getEntryText(entry);
  const plain = stripHTML(rawHTML);
  return {
    id: entry.id?.$t || "",
    title: entry.title?.$t || "Untitled",
    content: rawHTML,
    plain: plain,
    labels: getLabels(entry),
    url: getPostUrl(entry),
    date: entry.published?.$t || "",
    snippet: plain.slice(0, 180) + (plain.length > 180 ? "…" : "")
  };
}

/* ===== MCQ PARSER ===== */
function parseMCQ(post){
  const text = post.plain.replace(/\r/g,"\n").replace(/[ \t]+/g," ");
  if(!text || text.length < 20) return null;
  const patterns = [
    { re:/(?:^|\n)\s*[A-D]\s*[\).:-]\s*/g },
    { re:/(?:^|\n)\s*[a-d]\s*[\).:-]\s*/g },
    { re:/(?:^|\n)\s*[أ-د]\s*[\).:-]\s*/g },
    { re:/(?:^|\n)\s*[1-4]\s*[\).:-]\s*/g }
  ];
  let chosen = null;
  for(const p of patterns){
    const matches = [...text.matchAll(p.re)];
    if(matches.length >= 2){ chosen = { pattern:p.re, matches }; break; }
  }
  if(!chosen) return null;
  const matches = chosen.matches;
  const questionRaw = text.slice(0, matches[0].index).trim();
  if(questionRaw.length < 10) return null;
  const options = [];
  for(let i=0;i<matches.length && i<6;i++){
    const start = matches[i].index + matches[i][0].length;
    const end = (i+1 < matches.length) ? matches[i+1].index : text.length;
    let opt = text.slice(start, end).trim();
    opt = opt.replace(/(Answer|Correct|الجواب|الإجابة)[^\n]*$/i,"").trim();
    if(opt.length > 0 && opt.length < 300) options.push(opt);
  }
  if(options.length < 2) return null;
  let answerIdx = -1;
  const map = { A:0,B:1,C:2,D:3, a:0,b:1,c:2,d:3, "أ":0,"ب":1,"ج":2,"د":3, "1":0,"2":1,"3":2,"4":3 };
  const ansMatch = text.match(/(?:Answer|Correct|Ans|الجواب|الإجابة)\s*[:\-]?\s*([A-Da-dأ-د1-4])/i);
  if(ansMatch) answerIdx = map[ansMatch[1]] ?? -1;
  if(answerIdx === -1){
    const marked = text.match(/[✔✓✅]\s*([A-Da-dأ-د1-4])/) || text.match(/\*\*\s*([A-Da-dأ-د1-4])\s*\*\*/);
    if(marked) answerIdx = map[marked[1]] ?? -1;
  }
  if(answerIdx < 0 || answerIdx >= options.length) answerIdx = 0;
  let explanation = "";
  const explMatch = text.match(/(?:Explanation|Note|ملاحظة|الشرح)\s*[:\-]?\s*([\s\S]{10,400})/i);
  if(explMatch) explanation = explMatch[1].trim().slice(0,400);
  return {
    id: post.id,
    topic: post.labels[0] || "General",
    labels: post.labels,
    question: questionRaw.slice(0,500),
    options: options.map(o=>o.slice(0,300)),
    correctIndex: answerIdx,
    explanation: explanation,
    url: post.url,
    title: post.title
  };
}

/* ===== MCQ RENDER ===== */
function buildCategories(){
  const set = new Set(["All"]);
  mcqPosts.forEach(p => (p.labels||[]).forEach(l=>set.add(l)));
  return [...set];
}
function renderMcqCategories(){
  const box = document.getElementById("mcqCategories");
  if(!box) return;
  box.innerHTML = buildCategories().map(c =>
    `<button class="chip ${c===selectedMcqCategory?'active':''}" onclick="pickMcqCategory('${c.replace(/'/g,"\\'")}')">${c==='All'?'✨ All':c}</button>`
  ).join("");
}
function pickMcqCategory(cat){
  selectedMcqCategory = cat;
  renderMcqCategories();
  renderMcqList();
}
function renderMcqList(){
  const box = document.getElementById("mcqList");
  if(!box) return;
  const list = mcqPosts.filter(p =>
    selectedMcqCategory === "All" || (p.labels||[]).includes(selectedMcqCategory)
  );
  if(!list.length){
    box.innerHTML = `<div class="empty">لا توجد أسئلة في هذا القسم بعد.<br>أضف منشورات بوسم <b>MCQs</b> في المدونة.</div>`;
    return;
  }
  const grouped = {};
  list.forEach(p => {
    const t = p.labels[0] || "General";
    (grouped[t] = grouped[t] || []).push(p);
  });
  const icons = { Medicine:"💊", Surgery:"🔪", Pediatrics:"👶", Psychiatry:"🧠",
    Community:"🌍", Research:"🔬", "general knowledge":"📚", MCQs:"🎯", General:"🎯" };
  box.innerHTML = Object.entries(grouped).map(([topic, posts])=>{
    const playable = posts.filter(p=>p.parsed).length;
    return `
      <div class="lesson-card" onclick="startSession('${topic.replace(/'/g,"\\'")}')">
        <div class="lesson-icon">${icons[topic]||"🎯"}</div>
        <div class="lesson-info">
          <h3>${topic}</h3>
          <p>${playable} سؤال • اضغط للبدء</p>
        </div>
        <div class="lesson-arrow">➜</div>
      </div>`;
  }).join("");
}

/* ===== SESSION ===== */
function startSession(topic){
  let pool = mcqPosts.filter(p=>p.parsed);
  if(topic && topic !== "All") pool = pool.filter(p => (p.labels||[]).includes(topic));
  if(!pool.length){ alert("لا توجد أسئلة قابلة للعب في هذا القسم."); return; }
  pool = pool.sort(()=>Math.random()-0.5).slice(0, 10);
  currentQuestions = pool.map(p => p.parsed);
  currentQIndex = 0; currentCorrect = 0; sessionMistakes = []; hearts = 5;
  updateHeartsUI();
  document.getElementById("mcqList").style.display = "none";
  document.getElementById("mcqCategories").style.display = "none";
  document.getElementById("quizArea").style.display = "block";
  renderQuestion();
  trackEvent("session_start", { topic: topic, count: currentQuestions.length });
}
function backToLessons(){
  document.getElementById("quizArea").style.display = "none";
  document.getElementById("mcqList").style.display = "";
  document.getElementById("mcqCategories").style.display = "";
}
function updateHeartsUI(){
  const el = document.getElementById("quizHearts");
  if(el) el.textContent = "❤️".repeat(hearts) + "🖤".repeat(5-hearts);
  const stat = document.getElementById("heartsStat");
  if(stat) stat.textContent = hearts;
}
function renderQuestion(){
  currentAnswered = false;
  const q = currentQuestions[currentQIndex];
  if(!q) return endSession();
  const total = currentQuestions.length;
  document.getElementById("quizProgress").style.width = ((currentQIndex)/total*100) + "%";
  document.getElementById("quizCount").textContent = `${currentQIndex+1} / ${total}`;
  document.getElementById("questionTopic").textContent = q.topic;
  document.getElementById("questionText").textContent = q.question;
  const optArea = document.getElementById("optionsArea");
  optArea.innerHTML = "";
  const letters = ["A","B","C","D","E","F"];
  q.options.forEach((opt, i)=>{
    const btn = document.createElement("button");
    btn.className = "option";
    btn.innerHTML = `<span class="option-letter">${letters[i]}</span><span>${opt}</span>`;
    btn.onclick = ()=> answer(i, btn);
    optArea.appendChild(btn);
  });
  document.getElementById("feedback").classList.remove("show");
  document.getElementById("nextWrap").style.display = "none";
}
function answer(idx, btn){
  if(currentAnswered) return;
  currentAnswered = true;
  const q = currentQuestions[currentQIndex];
  const options = document.querySelectorAll("#optionsArea .option");
  options.forEach(b => b.disabled = true);
  if(idx === q.correctIndex){
    btn.classList.add("correct");
    currentCorrect++;
    sessionStreakInc();
    playCorrect(); vibrate(30);
    addXP(10);
    document.getElementById("feedbackTitle").textContent = "✅ إجابة صحيحة!";
    document.getElementById("feedbackText").textContent = "أحسنت! +10 XP";
  } else {
    btn.classList.add("wrong");
    options[q.correctIndex]?.classList.add("correct");
    hearts = Math.max(0, hearts - 1);
    updateHeartsUI();
    playWrong(); vibrate([40,60,40]);
    sessionMistakes.push(q);
    resetSessionStreak();
    document.getElementById("feedbackTitle").textContent = "❌ إجابة خاطئة";
    document.getElementById("feedbackText").textContent = `الإجابة الصحيحة: ${q.options[q.correctIndex]}`;
  }
  const pearl = document.getElementById("pearlText");
  pearl.innerHTML = q.explanation
    ? `<strong>💡 ملاحظة:</strong> ${q.explanation}`
    : `<strong>💡 Tip:</strong> راجع الموضوع من المكتبة لتعزيز الفهم.`;
  document.getElementById("feedback").className = "feedback show " + (idx===q.correctIndex ? "good" : "bad");
  progress.completed++;
  if(idx === q.correctIndex) progress.correct++;
  updateDailyHistory(idx === q.correctIndex);
  saveProgress();
  const nextWrap = document.getElementById("nextWrap");
  const nextBtn = document.getElementById("nextButton");
  nextWrap.style.display = "block";
  if(hearts <= 0){
    nextBtn.textContent = "انتهت القلوب ❤️ — عرض النتيجة";
    nextBtn.onclick = endSession;
  } else {
    nextBtn.textContent = (currentQIndex === currentQuestions.length-1) ? "إنهاء الجلسة ➜" : "متابعة ➜";
    nextBtn.onclick = nextQuestion;
  }
}
function nextQuestion(){
  currentQIndex++;
  if(currentQIndex >= currentQuestions.length) return endSession();
  renderQuestion();
}
function endSession(){
  document.getElementById("quizProgress").style.width = "100%";
  playComplete();
  const total = currentQuestions.length;
  const pct = Math.round(currentCorrect/total*100);
  const box = document.getElementById("quizArea");
  box.innerHTML = `
    <div class="quiz-card" style="text-align:center;padding:30px 18px">
      <div style="font-size:70px;margin:6px">${pct>=80?"🏆":pct>=50?"🎉":"💪"}</div>
      <h2 style="margin:8px 0;font-weight:900">${pct>=80?"ممتاز!":pct>=50?"جيد جداً":"استمر!"}</h2>
      <p style="color:var(--muted);font-size:13px">أنهيت ${total} سؤال</p>
      <div style="background:var(--green-light);border-radius:15px;padding:15px;margin:16px 0;font-weight:900;color:var(--green-dark)">
        ${currentCorrect} / ${total} صحيحة (${pct}%)
      </div>
      ${sessionMistakes.length ? `<p style="font-size:13px;color:var(--muted);margin:10px 0">لديك ${sessionMistakes.length} سؤال للمراجعة.</p>` : ""}
      <button class="primary full" onclick="restartQuiz()">🔄 جلسة جديدة</button>
      <button class="secondary full" style="margin-top:10px" onclick="backToLessons()">← رجوع للقائمة</button>
    </div>`;
  trackEvent("session_complete", { correct: currentCorrect, total: total, pct: pct });
  checkBadges();
}
function restartQuiz(){
  document.getElementById("quizArea").innerHTML = `
    <div class="quiz-header">
      <button class="icon-btn" onclick="backToLessons()">←</button>
      <div class="progress-track"><div class="progress-fill" id="quizProgress"></div></div>
      <div class="hearts-mini" id="quizHearts">❤️❤️❤️❤️❤️</div>
    </div>
    <div class="quiz-card">
      <div class="quiz-bar">
        <span class="topic-label" id="questionTopic">Topic</span>
        <span class="quiz-count" id="quizCount">1 / 10</span>
      </div>
      <div class="question" id="questionText"></div>
      <div id="optionsArea"></div>
      <div class="feedback" id="feedback">
        <h3 id="feedbackTitle"></h3>
        <p id="feedbackText"></p>
        <div class="pearl" id="pearlText"></div>
      </div>
      <div class="next-wrap" id="nextWrap" style="display:none">
        <button class="primary full" id="nextButton">Continue ➜</button>
      </div>
    </div>`;
  currentQIndex = 0; currentCorrect = 0; sessionMistakes = []; hearts = 5;
  updateHeartsUI();
  renderQuestion();
}

/* ===== XP/STREAK ===== */
function addXP(n){ progress.xp += n; saveProgress(); }
function sessionStreakInc(){
  progress.streak++;
  if(progress.streak > progress.bestStreak) progress.bestStreak = progress.streak;
  saveProgress();
}
function resetSessionStreak(){ progress.streak = 0; saveProgress(); }
function updateDailyHistory(correct){
  const key = todayKey();
  if(!progress.history) progress.history = {};
  const h = progress.history[key] || { total:0, correct:0 };
  h.total++;
  if(correct) h.correct++;
  progress.history[key] = h;
  if(progress.lastPlayDate !== key){
    const yest = new Date(); yest.setDate(yest.getDate()-1);
    const yKey = yest.toISOString().slice(0,10);
    if(progress.lastPlayDate === yKey) progress.dailyStreak = (progress.dailyStreak||0)+1;
    else progress.dailyStreak = 1;
    progress.lastPlayDate = key;
  }
}
function saveProgress(){ saveJSON(PROGRESS_KEY, progress); updateStats(); }

/* ===== STATS UI ===== */
function updateStats(){
  const set = (id,v)=>{ const el=document.getElementById(id); if(el) el.textContent=v; };
  set("xpStat", progress.xp);
  set("streakStat", progress.streak);
  set("doneStat", progress.completed);
  set("heartsStat", hearts);
  set("xpValue", progress.xp);
  set("doneValue", progress.completed);
  set("correctValue", progress.correct);
  const acc = progress.completed ? Math.round(progress.correct/progress.completed*100) : 0;
  set("accuracyValue", acc + "%");
  set("streakValue", progress.streak + " 🔥");
  set("bestStreakValue", progress.bestStreak);
  const level = Math.floor(progress.xp/500)+1;
  const cur = progress.xp % 500;
  set("levelText", `${levelName(level)} · Level ${level}`);
  const lp = document.getElementById("levelProgress");
  if(lp) lp.style.width = (cur/500*100) + "%";
  set("levelHint", `${500-cur} XP للمستوى التالي`);
  renderWeekChart();
  renderBadges();
}
function levelName(l){
  if(l>=10) return "Clinical Expert";
  if(l>=7) return "Medical Master";
  if(l>=5) return "Advanced Learner";
  if(l>=3) return "Rising Clinician";
  return "Medical Learner";
}
function renderWeekChart(){
  const box = document.getElementById("weekChart");
  if(!box) return;
  const days = [];
  for(let i=6;i>=0;i--){
    const d = new Date(); d.setDate(d.getDate()-i);
    const key = d.toISOString().slice(0,10);
    days.push({ key, label:["أحد","إثن","ثلا","أرب","خمي","جمع","سبت"][d.getDay()],
      count: (progress.history?.[key]?.total) || 0 });
  }
  const max = Math.max(1, ...days.map(d=>d.count));
  box.innerHTML = days.map(d=>{
    const h = Math.round((d.count/max)*100);
    return `<div class="week-bar ${d.count?'has-data':''}" style="height:${Math.max(6,h)}%"><span>${d.label}</span></div>`;
  }).join("");
}
const BADGE_DEFS = [
  { id:"first", icon:"🎯", name:"First Step", test:()=> progress.completed>=1 },
  { id:"ten", icon:"🔟", name:"10 Qs", test:()=> progress.completed>=10 },
  { id:"fifty", icon:"🏅", name:"50 Qs", test:()=> progress.completed>=50 },
  { id:"hundred", icon:"💯", name:"100 Qs", test:()=> progress.completed>=100 },
  { id:"streak5", icon:"🔥", name:"Streak 5", test:()=> progress.bestStreak>=5 },
  { id:"streak10", icon:"⚡", name:"Streak 10", test:()=> progress.bestStreak>=10 },
  { id:"acc80", icon:"🎖️", name:"Accuracy 80", test:()=> progress.completed>=20 && (progress.correct/progress.completed)>=0.8 },
  { id:"level3", icon:"⭐", name:"Level 3", test:()=> Math.floor(progress.xp/500)+1>=3 }
];
function checkBadges(){
  BADGE_DEFS.forEach(b=>{
    if(!progress.badges.includes(b.id) && b.test()){
      progress.badges.push(b.id);
      saveProgress();
    }
  });
}
function renderBadges(){
  const box = document.getElementById("badgesBox");
  if(!box) return;
  box.innerHTML = BADGE_DEFS.map(b=>{
    const un = progress.badges.includes(b.id);
    return `<div class="badge ${un?'unlocked':''}"><span class="badge-icon">${b.icon}</span>${b.name}</div>`;
  }).join("");
}
function resetProgress(){
  if(!confirm("هل تريد مسح كل التقدم؟ لا يمكن التراجع.")) return;
  progress = { xp:0,completed:0,correct:0,streak:0,bestStreak:0,hearts:5,lastPlayDate:null,dailyStreak:0,badges:[],history:{} };
  saveProgress();
  alert("تمت إعادة التعيين.");
}

/* ===== SECTIONS & READ ===== */
function renderChips(containerId, categories, selected, onPick){
  const box = document.getElementById(containerId);
  if(!box) return;
  box.innerHTML = categories.map(c =>
    `<button class="chip ${c===selected?'active':''}" onclick="${onPick}('${c.replace(/'/g,"\\'")}')">${c==='All'?'✨ All':c}</button>`
  ).join("");
}
function renderSections(){
  const cats = ["All", ...new Set(readingPosts.flatMap(p=>p.labels))].slice(0,12);
  renderChips("sectionCategories", cats, selectedSectionCategory, "pickSectionCategory");
  renderSectionGroups();
}
function pickSectionCategory(c){ selectedSectionCategory = c; renderSections(); }
function renderSectionGroups(){
  const box = document.getElementById("sectionGroups");
  if(!box) return;
  const list = readingPosts.filter(p =>
    selectedSectionCategory === "All" || (p.labels||[]).includes(selectedSectionCategory)
  );
  if(!list.length){ box.innerHTML = `<div class="empty">لا توجد أقسام.</div>`; return; }
  const grouped = {};
  list.forEach(p => {
    const t = p.labels[0] || "General";
    (grouped[t] = grouped[t] || []).push(p);
  });
  box.innerHTML = Object.entries(grouped).slice(0,20).map(([topic, posts])=>{
    return `<div class="lesson-card" onclick='openSectionArticle(${JSON.stringify(posts[0].id)})'>
      <div class="lesson-icon">📄</div>
      <div class="lesson-info"><h3>${topic}</h3><p>${posts.length} مقال</p></div>
      <div class="lesson-arrow">➜</div>
    </div>`;
  }).join("");
}
function openSectionArticle(id){
  const p = readingPosts.find(x=>x.id===id);
  if(!p) return;
  const box = document.getElementById("fixedArticleBox");
  box.style.display = "block";
  box.innerHTML = `
    <div class="article-card" style="margin-top:12px">
      <h3 class="article-title">${p.title}</h3>
      <div style="font-size:12px;color:var(--muted);margin-bottom:10px">${p.labels.map(l=>`<span class="tag">${l}</span>`).join("")}</div>
      <div style="font-size:14px;line-height:1.8">${cleanHTML(p.content)}</div>
      <div style="margin-top:14px">
        <a class="read-more-link" href="${p.url}" target="_blank" rel="noopener">فتح في Blogger ↗</a>
        <button class="secondary" style="margin-left:8px" onclick="document.getElementById('fixedArticleBox').style.display='none'">إغلاق</button>
      </div>
    </div>`;
  box.scrollIntoView({behavior:"smooth"});
}
function renderRead(){
  const cats = ["All", ...new Set(readingPosts.flatMap(p=>p.labels))].slice(0,15);
  renderChips("readCategories", cats, selectedReadCategory, "pickReadCategory");
  renderArticleList();
}
function pickReadCategory(c){ selectedReadCategory = c; renderRead(); }
function renderArticleList(){
  const box = document.getElementById("articlesList");
  if(!box) return;
  const list = readingPosts.filter(p =>
    selectedReadCategory === "All" || (p.labels||[]).includes(selectedReadCategory)
  ).slice(0,40);
  if(!list.length){ box.innerHTML = `<div class="empty">لا توجد مقالات.</div>`; return; }
  box.innerHTML = list.map(p => `
    <div class="article-card">
      <div class="article-title">${p.title}</div>
      <div class="article-desc">${p.snippet}</div>
      <div class="article-foot">
        <div>${p.labels.slice(0,3).map(l=>`<span class="tag">${l}</span>`).join("")}</div>
        <a class="read-more-link" href="${p.url}" target="_blank" rel="noopener">Read more ↗</a>
      </div>
    </div>`).join("");
}

/* ===== TABS ===== */
function showTab(tab){
  document.querySelectorAll(".panel").forEach(p=>p.classList.remove("active"));
  document.querySelectorAll(".nav-btn").forEach(b=>b.classList.remove("active"));
  const p = document.getElementById("panel-"+tab);
  if(p) p.classList.add("active");
  const b = document.querySelector(`.nav-btn[data-tab="${tab}"]`);
  if(b) b.classList.add("active");
  window.scrollTo({top:0,behavior:"smooth"});
  trackEvent("tab_open", { tab });
  if(tab === "progress") updateStats();
}

/* ===== INIT ===== */
async function init(){
  applyTheme();
  updateStats();
  updateHeartsUI();
  const sBtn = document.getElementById("soundToggle");
  if(sBtn) sBtn.textContent = soundEnabled ? "🔊" : "🔇";
  if(settings.onboarded) document.getElementById("onboarding").style.display = "none";

  const cached = loadJSON(CACHE_KEY, null);
  if(cached && cached.posts && cached.posts.length) processPosts(cached.posts);

  try{
    const data = await loadFeed();
    const entries = data?.feed?.entry || [];
    const posts = entries.map(normalizePost);
    saveJSON(CACHE_KEY, { ts: Date.now(), posts });
    processPosts(posts);
    trackEvent("feed_loaded", { count: posts.length });
  }catch(err){
    console.error("Feed error:", err);
    if(!cached){
      document.getElementById("mcqList").innerHTML = `<div class="error">تعذر تحميل المحتوى. تحقق من الاتصال ثم أعد التحميل.</div>`;
      document.getElementById("sectionGroups").innerHTML = `<div class="error">تعذر تحميل الأقسام.</div>`;
      document.getElementById("articlesList").innerHTML = `<div class="error">تعذر تحميل المقالات.</div>`;
    }
  }
}

function processPosts(posts){
  allPosts = posts;
  mcqPosts = posts
    .filter(p => p.labels.some(l => /mcq|question|quiz/i.test(l)))
    .map(p => ({ ...p, parsed: parseMCQ(p) }));

  // لو ما فيه وسوم MCQs، حاول parse كل المنشورات
  if(!mcqPosts.length){
    mcqPosts = posts.map(p => ({ ...p, parsed: parseMCQ(p) })).filter(p => p.parsed);
  }

  readingPosts = posts.filter(p => !p.labels.some(l => /mcq|question|quiz/i.test(l)));

  renderMcqCategories();
  renderMcqList();
  renderSections();
  renderRead();
}

/* ===== BOOT ===== */
document.addEventListener("DOMContentLoaded", init);
