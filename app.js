const BLOG_ID = "8386237347151322294";
const FEED_URL = `https://www.blogger.com/feeds/${BLOG_ID}/posts/default?alt=json-in-script&max-results=150`;

let allPosts = [];
let currentQuestions = [];
let currentQIndex = 0;

const homeScreen = document.getElementById('homeScreen');
const articlesScreen = document.getElementById('articlesScreen');
const quizScreen = document.getElementById('quizScreen');
const homeCategories = document.getElementById('homeCategories');
const articlesList = document.getElementById('articlesList');
const categoryTitle = document.getElementById('categoryTitle');
const questionText = document.getElementById('questionText');
const optionsContainer = document.getElementById('optionsContainer');
const quizProgress = document.getElementById('quizProgress');
const quizCounter = document.getElementById('quizCounter');

// 1. جلب البيانات
function fetchPosts() {
    const script = document.createElement('script');
    const callback = 'bloggerCallback' + Date.now();
    window[callback] = function(data) {
        allPosts = data.feed.entry || [];
        renderHomeCategories();
        script.remove();
    };
    script.src = `${FEED_URL}&callback=${callback}`;
    document.body.appendChild(script);
}

// 2. رسم التصنيفات
function renderHomeCategories() {
    let categories = new Set();
    allPosts.forEach(post => {
        if(post.category) post.category.forEach(c => categories.add(c.term));
    });

    const icons = { "MCQs": "❓", "Surgery": "🪡", "Pediatrics": "👶", "Medicine": "💊", "Psychiatry": "🧠", "Community": "🌍", "Research": "🔬", "general knowledge": "📚" };

    homeCategories.innerHTML = "";
    categories.forEach(cat => {
        const div = document.createElement('div');
        div.className = 'category-card';
        div.onclick = () => openCategory(cat);
        div.innerHTML = `
            <h3>${cat.toUpperCase()}</h3>
            <div class="icon">${icons[cat] || "📁"}</div>
        `;
        homeCategories.appendChild(div);
    });
}

// 3. فتح تصنيف
function openCategory(cat) {
    categoryTitle.innerText = cat;
    const filtered = allPosts.filter(p => p.category && p.category.some(c => c.term === cat));
    
    articlesList.innerHTML = "";
    filtered.forEach(post => {
        const title = post.title.$t;
        const div = document.createElement('div');
        div.className = 'article-card';
        const link = post.link.find(l => l.rel === 'alternate').href;

        div.innerHTML = `<h4>${title}</h4><span>➜</span>`;
        
        div.onclick = () => {
            if (cat === "MCQs") {
                startQuizSession(post); // فتح وضع اللعب
            } else {
                window.open(link, '_blank'); // فتح بلوجر
            }
        };
        articlesList.appendChild(div);
    });

    switchScreen(articlesScreen);
}

// ==========================================
// 4. المحرك الذكي لاستخراج الأسئلة (Smart Parser)
// ==========================================
function startQuizSession(post) {
    const contentHTML = post.content.$t;
    const parser = new DOMParser();
    const doc = parser.parseFromString(contentHTML, "text/html");
    
    currentQuestions = [];
    
    // --- المحاولة الأولى: التنسيق الجديد (div.smh-question) ---
    let questionBlocks = doc.querySelectorAll('.smh-question');
    
    if (questionBlocks.length > 0) {
        questionBlocks.forEach(div => {
            const pTags = div.querySelectorAll('p');
            let qText = "";
            let opts = [];
            let correctIdx = 0;

            if(pTags.length >= 2) {
                qText = pTags[0].innerText.trim();
                // الخيارات غالباً في الفقرة الثانية مفصولة بـ <br>
                const rawOptions = pTags[1].innerHTML.split('<br>');
                opts = rawOptions.map(o => o.replace(/^[A-D]\.\s*/, '').replace(/<[^>]+>/g, '').trim());
            }

            const answerDiv = div.querySelector('.smh-answer');
            if (answerDiv) {
                const match = answerDiv.innerText.match(/Correct answer:\s*([A-D])/i);
                if (match) correctIdx = match[1].toUpperCase().charCodeAt(0) - 65;
            }

            if (qText && opts.length > 1) {
                currentQuestions.push({ question: qText, options: opts, correct: correctIdx });
            }
        });
    }

    // --- المحاولة الثانية: التنسيقات القديمة (نص عادي بدون كلاسات) ---
    if (currentQuestions.length === 0) {
        const rawText = doc.body.innerText;
        // تقسيم النص بناءً على كلمة Question أو سؤال
        const blocks = rawText.split(/(?:Question \d+|سؤال \d+)/i);
        
        blocks.forEach((block, index) => {
            if (index === 0) return; // تجاهل النص قبل أول سؤال
            
            const lines = block.split('\n').map(l => l.trim()).filter(l => l.length > 0);
            let qText = "";
            let opts = [];
            let correctIdx = 0;

            for (let i = 0; i < lines.length; i++) {
                const line = lines[i];
                // إذا وجدنا خيارات A. B. C. D.
                if (line.match(/^[A-D]\./)) {
                    opts.push(line.substring(2).trim());
                } 
                // إذا وجدنا الإجابة
                else if (line.match(/Correct answer:/i) || line.match(/Answer:/i)) {
                    const match = line.match(/([A-D])/i);
                    if (match) correctIdx = match[1].toUpperCase().charCodeAt(0) - 65;
                }
                // إذا لم نجد خيارات بعد، فهذا نص السؤال
                else if (opts.length === 0) {
                    qText += line + " ";
                }
            }

            if (qText && opts.length > 1) {
                currentQuestions.push({ question: qText.trim(), options: opts, correct: correctIdx });
            }
        });
    }

    if (currentQuestions.length === 0) {
        alert("لم نتمكن من قراءة الأسئلة، يرجى التأكد من تنسيق المنشور.");
        return;
    }

    currentQIndex = 0;
    switchScreen(quizScreen);
    loadQuestion();
}

// 5. تحميل سؤال
function loadQuestion() {
    if (currentQIndex >= currentQuestions.length) {
        alert("أحسنت! لقد أكملت جميع الأسئلة.");
        exitQuiz();
        return;
    }

    const q = currentQuestions[currentQIndex];
    quizProgress.style.width = `${(currentQIndex / currentQuestions.length) * 100}%`;
    quizCounter.innerText = `${currentQIndex + 1} / ${currentQuestions.length}`;
    questionText.innerText = q.question;
    
    optionsContainer.innerHTML = "";
    q.options.forEach((opt, index) => {
        if(!opt) return; // تجاهل الخيارات الفارغة
        const btn = document.createElement('button');
        btn.className = 'option-btn';
        btn.innerText = opt;
        btn.onclick = () => checkAnswer(index, btn);
        optionsContainer.appendChild(btn);
    });
}

// 6. التحقق
function checkAnswer(selectedIdx, btnElement) {
    const q = currentQuestions[currentQIndex];
    const allBtns = document.querySelectorAll('.option-btn');
    allBtns.forEach(b => b.style.pointerEvents = 'none');

    if (selectedIdx === q.correct) {
        btnElement.classList.add('correct');
    } else {
        btnElement.classList.add('wrong');
        if(allBtns[q.correct]) allBtns[q.correct].classList.add('correct');
    }

    setTimeout(() => {
        currentQIndex++;
        loadQuestion();
    }, 1500);
}

// 7. التنقل
function switchScreen(screenElement) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    screenElement.classList.add('active');
    window.scrollTo(0, 0);
}

function goHome() { switchScreen(homeScreen); }
function exitQuiz() { switchScreen(articlesScreen); }

fetchPosts();
