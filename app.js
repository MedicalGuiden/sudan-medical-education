const BLOG_ID = "8386237347151322294";
const FEED_URL = `https://www.blogger.com/feeds/${BLOG_ID}/posts/default?alt=json-in-script&max-results=150`;

// متغيرات الحالة
let allPosts = [];
let currentCategory = "";
let currentQuestions = [];
let currentQIndex = 0;
let currentCorrectIndex = 0;
let selectedTopic = "";

// عناصر DOM
const homeScreen = document.getElementById('homeScreen');
const articlesScreen = document.getElementById('articlesScreen');
const quizScreen = document.getElementById('quizScreen');
const homeCategories = document.getElementById('homeCategories');
const articlesList = document.getElementById('articlesList');
const categoryTitle = document.getElementById('categoryTitle');
const questionText = document.getElementById('questionText');
const optionsContainer = document.getElementById('optionsContainer');
const quizProgress = document.getElementById('quizProgress');

// ====== 1. جلب البيانات من Blogger ======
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

// ====== 2. رسم الصفحة الرئيسية (التصنيفات) ======
function renderHomeCategories() {
    // استخراج التصنيفات الفريدة
    let categories = new Set();
    allPosts.forEach(post => {
        if(post.category) post.category.forEach(c => categories.add(c.term));
    });

    // أيقونات لكل تصنيف (تقدر تغيرها)
    const icons = { "MCQs": "❓", "Surgery": "🪡", "Pediatrics": "👶", "Medicine": "💊", "Psychiatry": "🧠" };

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

// ====== 3. فتح تصنيف معين ======
function openCategory(cat) {
    currentCategory = cat;
    categoryTitle.innerText = cat;
    
    // فلترة المقالات حسب التصنيف
    const filtered = allPosts.filter(p => p.category && p.category.some(c => c.term === cat));
    
    articlesList.innerHTML = "";
    
    if (filtered.length === 0) {
        articlesList.innerHTML = "<div class='loading-text'>لا توجد مقالات في هذا التصنيف.</div>";
    }

    filtered.forEach(post => {
        const title = post.title.$t;
        const div = document.createElement('div');
        div.className = 'article-card';
        
        // الرابط الأصلي للمنشور في بلوجر
        const link = post.link.find(l => l.rel === 'alternate').href;

        div.innerHTML = `<h4>${title}</h4><p>اضغط للقراءة أو البدء</p>`;
        
        // منطق الضغط
        div.onclick = () => {
            if (cat === "MCQs") {
                startQuizSession(post); // بدء اللعب
            } else {
                window.open(link, '_blank'); // تحويل إلى بلوجر للمقالات العادية
            }
        };
        articlesList.appendChild(div);
    });

    switchScreen(articlesScreen);
}

// ====== 4. بدء جلسة أسئلة ======
function startQuizSession(post) {
    const contentHTML = post.content.$t; // المحتوى الخام
    
    // استدعاء دالة التحليل الذكية
    currentQuestions = parseMCQsFromHTML(contentHTML);
    
    if (currentQuestions.length === 0) {
        alert("لم نتمكن من قراءة الأسئلة من هذا المنشور. قد يكون التنسيق مختلفاً.");
        return;
    }

    // خلط الأسئلة أو أخذ أول 10
    currentQuestions = currentQuestions.slice(0, 15); 
    currentQIndex = 0;
    
    switchScreen(quizScreen);
    loadQuestion();
}

// ====== 5. الدالة السحرية لاستخراج الأسئلة والإجابات ======
function parseMCQsFromHTML(html) {
    // إنشاء عنصر وهمي لتحليل الـ HTML
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");
    
    let questions = [];
    
    // في مدونتك، الأسئلة غالباً داخل علامات <p> أو <b>
    // سنجمع النص الكامل ونقوم بتحليله بناءً على الصيغة التي أرسلتها
    const textContent = doc.body.textContent || "";
    
    // صيغة السؤال: "Question X" ثم النص ثم "A." "B." "C." "D."
    // سنجد مواقع كلمة "Question" ونقسم النص بناءً عليها
    const blocks = textContent.split(/Question \d+/);
    
    // تجاهل الجزء الأول (المقدمة)
    blocks.shift(); 

    blocks.forEach(block => {
        // البحث عن الخيارات
        // الصيغة: A. النص \n B. النص
        const lines = block.split('\n').map(l => l.trim()).filter(l => l.length > 0);
        
        let qText = "";
        let opts = [];
        let correctIdx = -1;
        
        // استخراج السؤال والخيارات
        lines.forEach(line => {
            if (line.match(/^[A-D]\./)) {
                opts.push(line.substring(2).trim());
            } else if (opts.length === 0 && !line.includes("Show Answer")) {
                qText += line + " ";
            }
        });

        // استخراج الإجابة الصحيحة
        // في مدونتك الإجابة مخفية داخل زر Show Answer.
        // لكن في الـ HTML الخام، قد تكون موجودة في وسم div مخفي أو نص عادي.
        // سأفترض أن الخيار الأول هو الصحيح مؤقتاً (لأننا لا نستطيع رؤية الإجابة المخفية بدون تفاعل).
        // *** ملاحظة هامة: لكي يعمل التطبيق بشكل صحيح، يجب أن تحتوي منشوراتك على "Answer: A" مثلاً ***
        
        // بحث بسيط عن كلمة Answer داخل البلوك (إذا كانت مكتوبة)
        const answerMatch = block.match(/Answer:\s*([A-D])/i);
        if (answerMatch) {
            const letter = answerMatch[1].toUpperCase();
            correctIdx = letter.charCodeAt(0) - 65; // A=0, B=1
        } else {
            // إذا لم نجد إجابة واضحة، نختار عشوائياً أو الأول
            correctIdx = 0; 
        }

        if (qText && opts.length >= 2) {
            questions.push({
                question: qText.trim(),
                options: opts,
                correct: correctIdx
            });
        }
    });

    return questions;
}

// ====== 6. تحميل السؤال الحالي ======
function loadQuestion() {
    if (currentQIndex >= currentQuestions.length) {
        alert("أحسنت! لقد أكملت جميع الأسئلة.");
        exitQuiz();
        return;
    }

    const q = currentQuestions[currentQIndex];
    
    // تحديث شريط التقدم
    const progressPercent = ((currentQIndex) / currentQuestions.length) * 100;
    quizProgress.style.width = `${progressPercent}%`;
    
    // عرض السؤال
    questionText.innerText = q.question;
    
    // عرض الخيارات
    optionsContainer.innerHTML = "";
    const letters = ["A", "B", "C", "D", "E", "F"];
    
    q.options.forEach((opt, index) => {
        const btn = document.createElement('button');
        btn.className = 'option-btn';
        btn.innerText = opt;
        btn.onclick = () => checkAnswer(index, btn);
        optionsContainer.appendChild(btn);
    });
}

// ====== 7. التحقق من الإجابة ======
function checkAnswer(selectedIdx, btnElement) {
    const q = currentQuestions[currentQIndex];
    const allBtns = document.querySelectorAll('.option-btn');
    
    // تعطيل كل الأزرار
    allBtns.forEach(b => b.style.pointerEvents = 'none');

    if (selectedIdx === q.correct) {
        btnElement.classList.add('correct');
    } else {
        btnElement.classList.add('wrong');
        allBtns[q.correct].classList.add('correct'); // إظهار الإجابة الصحيحة
    }

    // الانتقال للسؤال التالي بعد ثانية
    setTimeout(() => {
        currentQIndex++;
        loadQuestion();
    }, 1500);
}

// ====== 8. التنقل بين الشاشات ======
function switchScreen(screenElement) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    screenElement.classList.add('active');
    window.scrollTo(0, 0);
}

function goHome() {
    switchScreen(homeScreen);
}

function exitQuiz() {
    switchScreen(articlesScreen); // العودة لشاشة المقالات
}

// بدء التطبيق
fetchPosts();
