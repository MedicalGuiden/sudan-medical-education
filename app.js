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
// 4. المحرك الخارق (Full Text Parser)
// ==========================================
function startQuizSession(post) {
    const contentHTML = post.content.$t;
    const parser = new DOMParser();
    const doc = parser.parseFromString(contentHTML, "text/html");
    
    // نأخذ النص الكامل ونستبدل كل وسوم <br> و </p> بسطر جديد عشان نفصل الأسطر
    let rawHTML = doc.body.innerHTML;
    rawHTML = rawHTML.replace(/<br\s*[\/]?>/gi, '\n');
    rawHTML = rawHTML.replace(/<\/p>/gi, '\n');
    rawHTML = rawHTML.replace(/<\/h3>/gi, '\n');
    
    // إزالة كل وسوم HTML ليبقى النص فقط
    let plainText = new DOMParser().parseFromString(rawHTML, "text/html").body.innerText;
    
    // تنظيف النص
    plainText = plainText.replace(/\r/g, '');
    
    currentQuestions = [];
    
    // تقسيم النص إلى بلوكات بناءً على "Question 1" أو "Question: 1" أو "سؤال 1"
    const blocks = plainText.split(/(?:Question\s*\d+|سؤال\s*\d+)\s*/i);
    
    // تجاهل الجزء الأول (المقدمة)
    blocks.shift(); 

    blocks.forEach((block, index) => {
        const lines = block.split('\n').map(l => l.trim()).filter(l => l.length > 0);
        
        let qText = "";
        let opts = [];
        let correctIdx = 0;
        let parsingOptions = false;
        let parsingAnswer = false;
        let correctAnswerText = "";

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            
            // هل هذا سطر إجابة؟
            if (line.match(/(Correct answer|Answer|الإجابة الصحيحة|الجواب)\s*[:\-]/i)) {
                parsingAnswer = true;
                parsingOptions = false;
                
                // محاولة استخراج الحرف (A, B, C, D)
                const match = line.match(/([A-D])[\.\s]/i);
                if (match) {
                    correctIdx = match[1].toUpperCase().charCodeAt(0) - 65;
                } else {
                    // لو مفيش حرف، خزن النص عشان نقارنه بالخيارات
                    correctAnswerText = line.replace(/(Correct answer|Answer|الإجابة الصحيحة|الجواب)\s*[:\-]/i, '').trim();
                }
                continue;
            }

            // هل هذا سطر خيارات؟ (يبدأ بـ A. أو A) أو a)
            if (line.match(/^[A-D][\.\)\-]\s+/i)) {
                parsingOptions = true;
                // تقسيم السطر لو فيه أكثر من خيار في نفس السطر (مثال: A. نص B. نص)
                const splitOptions = line.split(/(?=\b[A-D][\.\)\-]\s+)/i);
                splitOptions.forEach(opt => {
                    let cleanOpt = opt.replace(/^[A-D][\.\)\-]\s*/i, '').trim();
                    if(cleanOpt) opts.push(cleanOpt);
                });
                continue;
            }

            // لو ده سطر فيه إجابة مدموجة مع خيار أخير
            if (line.includes("Correct answer:") || line.includes("Answer:")) {
                const parts = line.split(/(?=Correct answer:|Answer:)/i);
                let optionsPart = parts[0];
                let answerPart = parts[1] || "";
                
                const splitOptions = optionsPart.split(/(?=\b[A-D][\.\)\-]\s+)/i);
                splitOptions.forEach(opt => {
                    let cleanOpt = opt.replace(/^[A-D][\.\)\-]\s*/i, '').trim();
                    if(cleanOpt) opts.push(cleanOpt);
                });

                const match = answerPart.match(/([A-D])[\.\s]/i);
                if (match) correctIdx = match[1].toUpperCase().charCodeAt(0) - 65;
                else correctAnswerText = answerPart.replace(/Correct answer:|Answer:/i, '').trim();
                
                parsingAnswer = true;
                continue;
            }

            // لو مش خيار ومش إجابة، يبقى ده نص السؤال (طالما لسه مفيش خيارات)
            if (!parsingOptions && !parsingAnswer && !line.match(/^Show Answer/i)) {
                qText += line + " ";
            }
        }

        // لو ملقاش الحرف، يدور على نص الإجابة في الخيارات
        if (correctAnswerText && opts.length > 0) {
            const foundIdx = opts.findIndex(o => o.toLowerCase().includes(correctAnswerText.toLowerCase().substring(0, 10)));
            if (foundIdx !== -1) correctIdx = foundIdx;
        }

        // لو السؤال والخيارات موجودين، ضيفه
        if (qText.trim().length > 5 && opts.length >= 2) {
            currentQuestions.push({ 
                question: qText.trim(), 
                options: opts, 
                correct: correctIdx 
            });
        }
    });

    if (currentQuestions.length === 0) {
        alert("لم نتمكن من قراءة الأسئلة، يرجى التأكد من التنسيق.");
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
        if(!opt) return;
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
