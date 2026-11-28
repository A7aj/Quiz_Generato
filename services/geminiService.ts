
import { Type } from "@google/genai";
import { jsonrepair } from 'jsonrepair';
import type { QuizConfig, ChatMessage, Question } from '../types';
import { questionTypeLabels, QuestionType } from '../types';
import { normalizeMathString } from '../components/MathText';

/**
 * Intelligent background detector for math & scientific content
 */
export const detectMathContent = (text: string, fileName?: string): boolean => {
  const combined = `${fileName || ''} ${text || ''}`.toLowerCase();
  
  // 1. Math & Algebra keywords in Arabic & English
  const mathKeywordPatterns = [
    /رياضيات|الرياضيات|حساب|الحساب|جبر|الجبر|هندسة|الهندسة|تفاضل|تكامل/,
    /معادلة|معادلات|متباينة|متباينات|كسر|كسور|الكسور|مقام|بسط/,
    /جمع|طرح|ضرب|قسمة|عمليات حسابية|مسألة حسابية|مسألة رياضية/,
    /محيط|مساحة|حجم|مثلث|مربع|مستطيل|دائرة|زاوية|زوايا|وتر|نصف القطر|القطر/,
    /نسبة مئوية|احتمال|احتمالات|إحصاء|مصفوفة|مصفوفات|دالة|دوال|متغير|متغيرات/,
    /لوغاريتم|أسس|جذر|جذور|مجموع|متتالية|متتاليات|تناسب/,
    /عوامل|عوامله|العوامل|مقدار|المقدار|مقادير|حد جبري|حدود جبرية|عامل مشترك|تحليل المقدار|تحليل المقادير/,
    /\b(math|mathematics|algebra|geometry|calculus|trigonometry|fraction|equation|polynomial|matrix|derivative|integral|factor|factoring)\b/i
  ];
  
  for (const pattern of mathKeywordPatterns) {
    if (pattern.test(combined)) {
      return true;
    }
  }

  // 2. Math operators & equation symbols density
  const mathSymbolsRegex = /[+\-×÷=≠≈≤≥√^∑∫π°±²³]/g;
  const symbolMatches = text.match(mathSymbolsRegex);
  if (symbolMatches && symbolMatches.length >= 2) {
    return true;
  }

  // 3. Common equation patterns like "x + y = 10", "3/4", "5 * 2 = 10", "6أ + 18أ"
  const equationPattern = /(\b[a-zA-Zxyzأ-ي]\s*[+\-×÷=]\s*\d+)|(\d+\s*[\/÷\+\-×=]\s*\d+\s*=\s*)|(\b\d+\/\d+\b)|([0-9]*[أ-يa-zA-Z]\s*\([^\)]+\))/;
  if (equationPattern.test(text)) {
    return true;
  }

  return false;
};

/**
 * Automatically converts Latin algebraic variables (x, y, a, b, h, etc.)
 * back to standard Arabic curriculum variables (س، ص، أ، ب، هـ، etc.)
 * for Arabic mathematics questions, options, and formulas.
 * Preserves LaTeX keywords (\frac, \sqrt, \div, etc.) and numbers.
 */
export const convertLatinMathVariablesToArabic = (text: string): string => {
  if (!text || typeof text !== 'string') return '';

  const varMap: Record<string, string> = {
    'x': 'س', 'X': 'س',
    'y': 'ص', 'Y': 'ص',
    'z': 'ع', 'Z': 'ع',
    'a': 'أ', 'A': 'أ',
    'b': 'ب', 'B': 'ب',
    'c': 'ج', 'C': 'ج',
    'd': 'د', 'D': 'د',
    'h': 'هـ', 'H': 'هـ',
    'm': 'م', 'M': 'م',
    'n': 'ن', 'N': 'ن',
    'k': 'ك', 'K': 'ك',
    'l': 'ل', 'L': 'ل',
    's': 'س', 'S': 'س',
    't': 'ت', 'T': 'ت',
  };

  let sanitized = text;

  // 1. Temporarily protect LaTeX commands
  const commands: string[] = [];
  sanitized = sanitized.replace(/\\([a-zA-Z]+)/g, (match) => {
    commands.push(match);
    return `__LATEX_CMD_${commands.length - 1}__`;
  });

  // 2. Replace standalone latin letters that are used as math variables (e.g. x, y, a, b)
  sanitized = sanitized.replace(/\b([a-zA-Z])\b/g, (match, letter) => {
    return varMap[letter.toLowerCase()] || match;
  });

  // 3. Replace attached variables like 12x, x^2, x-6, etc.
  sanitized = sanitized.replace(/([0-9\+\-\*\/\=\(\)\^\s])([a-zA-Z])([0-9\+\-\*\/\=\(\)\^\s\:\?\،\.]|$)/g, (match, p1, letter, p3) => {
    return p1 + (varMap[letter.toLowerCase()] || letter) + p3;
  });
  
  sanitized = sanitized.replace(/^([a-zA-Z])([0-9\+\-\*\/\=\(\)\^\s]|$)/g, (match, letter, p2) => {
    return (varMap[letter.toLowerCase()] || letter) + p2;
  });

  // 4. Restore LaTeX commands
  sanitized = sanitized.replace(/__LATEX_CMD_(\d+)__/g, (_, idx) => commands[Number(idx)] || '');
  return sanitized;
};

/**
 * Detects whether the primary language of the text is English or Arabic.
 * Follows strict 95% linguistic text threshold excluding numbers and math formulas.
 */
export const detectDocumentLanguage = (text: string, fileName?: string): 'en' | 'ar' => {
  // 1. If file name contains Arabic letters (e.g. "كتاب الرياضيات.pdf"), it is 100% Arabic
  if (fileName && /[\u0600-\u06FF]/.test(fileName)) {
    return 'ar';
  }

  if (!text) return 'ar';
  
  // 2. Clean internal slide/page markers injected during extraction
  const cleaned = text
    .replace(/---\s*(?:شريحة|صفحة|slide|page)\s*\d+\s*---/gi, '')
    .replace(/\(شريحة تحتوي على رسم أو صورة توضيحية\)/g, '')
    .replace(/--- مستند مسح ضوئي مصور يحتوي على \d+ صفحات ---/g, '')
    .trim();

  if (!cleaned) return 'ar';

  // 3. Strip numbers, LaTeX keywords, math formulas, and isolated variables
  // so numbers and mathematical syntax NEVER count as English text
  const textWithoutMath = cleaned
    .replace(/\d+/g, '') // strip all numbers
    .replace(/\\(?:frac|sqrt|pm|times|div|cdot|approx|neq|le|ge|alpha|beta|theta|pi|sum|int|text|begin|end|sin|cos|tan|log|ln|lim|det)\b/gi, '')
    .replace(/\$\$[\s\S]*?\$\$/g, '')
    .replace(/\$[^\$]+\$/g, '')
    .replace(/\b[a-zA-Z]{1,2}\b/g, '') // strip 1-2 letter math variables (e.g. x, y, a, b, s, sa, sy)
    .replace(/[+\-*\/=≠≈≤≥^∑∫π°±²³()[\]{}<>,;:._~|\\]/g, ' ')
    .trim();

  const arabicMatches = textWithoutMath.match(/[\u0600-\u06FF]/g) || [];
  const englishMatches = textWithoutMath.match(/[a-zA-Z]/g) || [];

  // If there are genuine Arabic words/sentences (>= 10 Arabic characters), it is strictly Arabic
  if (arabicMatches.length >= 10) {
    return 'ar';
  }

  const totalLetters = arabicMatches.length + englishMatches.length;
  if (totalLetters < 20) return 'ar';

  // Strict 95% text rule:
  // English is ONLY chosen if at least 95% of text letters are English
  // and Arabic is virtually absent (< 10 characters and < 5% of total letters)
  const englishRatio = englishMatches.length / totalLetters;
  if (englishRatio >= 0.95 && arabicMatches.length < 10) {
    return 'en';
  }

  // Default to Arabic for all books, curricula, and mixed documents
  return 'ar';
};

export const generateQuizPrompt = (config: QuizConfig) => {
  const isAutoMode = config.questionTypes.includes(QuestionType.Automatic);
  const detectedLanguage = detectDocumentLanguage(config.documentContent, config.fileName);
  const effectiveLanguage = detectedLanguage;
  const isEnglish = effectiveLanguage === 'en';

  // Arabic labels for the general description
  const selectedLabels = config.questionTypes.map(qt => {
      if (qt === QuestionType.Automatic) return "تلقائي (اختر الأنسب)";
      if (qt === QuestionType.Essay) {
          return "أسئلة مقالية (أكمل الفراغ، علل، عدد، قارن، حل المسألة)";
      }
      return questionTypeLabels[qt];
  }).join('، ');
  
  // If Auto Mode, we allow all types EXCEPT Automatic itself (as it's a meta-type)
  const allowedConcreteTypes = [
      QuestionType.MultipleChoice,
      QuestionType.TrueFalse,
      QuestionType.Definition,
      QuestionType.Term,
      QuestionType.Essay
  ];
  
  const validTypesForSchema = isAutoMode ? allowedConcreteTypes : config.questionTypes;
  const allowedRawTypes = validTypesForSchema.map(t => `"${t}"`).join(', ');
  const isMultiType = !isAutoMode && validTypesForSchema.length > 1;

  let typeInstruction = "";
  if (isAutoMode) {
      typeInstruction = isEnglish ? `
      **Automatic Mode (Auto Mode):**
      - Select the best question type for each concept (multiple-choice, true-false, essay/fill-in-the-blank, definition/term).
      - Maintain variety across questions.
      ` : `
      **الوضع التلقائي (Auto Mode):**
      - أنت الخبير الآن. قم باختيار نوع السؤال الأنسب لكل معلومة.
      - نوّع في الأسئلة (صح وخطأ، اختيار من متعدد، مقالي، مصطلحات) بناءً على طبيعة الفقرة.
      - لا تلتزم بنوع واحد.
      `;
  } else {
      typeInstruction = isEnglish ? `
      **Selected Question Types:**
      - Strictly generate ONLY the following question types: ${validTypesForSchema.join(', ')}.
      ${isMultiType ? `- Distribute the ${config.numQuestions} questions evenly across all selected types (${validTypesForSchema.join(', ')}).` : ''}
      ` : `
      **الوضع اليدوي:**
      - التزم حصراً بالأنواع المطلوبة: ${selectedLabels}.
      ${isMultiType ? `- وزّع الأسئلة (${config.numQuestions} سؤال) بالتساوي تقريباً بين جميع الأنواع المختارة (${selectedLabels}). مثلاً إذا تم اختيار نوعين، اجعل نصف العدد من النوع الأول والنصف الآخر من النوع الثاني.` : ''}
      `;
  }

  // Guidelines for academic, scientific, and medical logic
  const scientificLogicInstructions = isEnglish ? `
    **Golden Rules for Academic & Clinical Questions:**
    1. **Avoid "Reading Comprehension" Questions:** Do NOT test what is written on a specific page. Test the underlying academic concept or clinical principle itself.
       - NEVER use phrases like "According to the passage", "As stated in chapter X", "Which of the following was NOT mentioned in the text".
       - Frame every question as a standalone, objective academic or clinical question.
    2. **Independence:** The question must be answerable through study and comprehension of the subject, without looking at the source document.
    3. **Clinical & Scientific Rigor:** For nursing, medicine, science, and technical fields, maintain exact authentic terminology, drug names, anatomical structures, diagnostic signs, and clinical protocols in English.
  ` : `
    **القاعدة الذهبية لصياغة الأسئلة (Golden Rules):**
    1. **تجنب أسئلة "استيعاب المقروء":** لا تسأل الطالب عما هو مكتوب في الورقة، بل اسأله عن **المعلومة** نفسها.
        - **مرفوض تماماً:** "أي مما يلي لم يذكر في النص؟" أو "ماذا قال الكاتب عن...؟" أو "حسب الفقرة الأولى...".
        - **مرفوض تماماً:** "عدد الأسماء التي ذكرت في النص لـ...".
        - **المطلوب:** صغ السؤال كحقيقة علمية مستقلة. مثال: "من أسماء يوم القيامة: ..." (بدون الإشارة للنص).
    
    2. **الاستقلالية:** يجب أن يكون السؤال قابلاً للحل اعتماداً على الفهم والمذاكرة، وليس اعتماداً على النظر للصفحة المرفقة حالياً.

    3. **في المواد العلمية والرياضيات:**
        - **ممنوع** سؤال الطالب عن بيانات سردية (مثل: "كم تفاحة اشترى أحمد في القصة؟").
        - **المطلوب:** استخرج المفهوم (الجمع/الطرح) وألف مسألة جديدة تحتوي أرقاماً ومعطيات كاملة في نص السؤال.

    4. **تمارين وأسئلة التوصيل والمطابقة (وصل بين العمودين):**
        - إذا كان المرجع أو التدريبات تحتوي على أسئلة "صل بين العمودين" أو مطابقة، قم دائماً بتحويل كل عنصر منها إلى سؤال "اختر الإجابة الصحيحة" (multiple-choice) مستقل بحيث تكون الخيارات هي عناصر العمود المقابل.
  `;

  const mathInstructionArabic = config.isMathMode ? `
    **التنسيق الرياضي والعلمي:**
    ${scientificLogicInstructions}
    4. **قواعد صارمة وإلزامية لتنسيق المقادير الجبرية والتحليل إلى العوامل:**
       - **حصرية المتغيرات العربية (س، ص، ع، أ، ب، هـ):**
         * محظور حظراً قاطعاً ومطلقاً استخدام الأحرف الإنجليزية للمتغيرات (ممنوع نهائياً: x, y, a, b, h, s, z)!
         * المتغيرات يجب أن تكون حصراً بالأحرف العربية المعتمدة في المناهج:
           - س (وليس x أو s)
           - ص (وليس y)
           - ع (وليس z)
           - أ (وليس a)
           - ب (وليس b)
           - هـ (وليس h)
         * أمثلة إلزامية:
           - الصحيح: $أ(س - ص) + ب(س - ص) = (أ + ب)(س - ص)$ أو $(ص - س)ب + (ص - س)أ = (ص - س)(ب + أ)$ | الممنوع: $(y - x)b + (y - x)a$
           - الصحيح: $(14هـ^4 + 6هـ^2) \\div (2هـ^2) = 7هـ^2 + 3$ | الممنوع: $(14h^4 + 6h^2) \\div (2h^2) = 7h^2 + 3$
           - الصحيح: $18أ^2 + 6أ = 6أ(3أ + 1)$ | الممنوع: $18a^2 + 6a = 6a(3a + 1)$

       - **التحليل إلى العوامل الأولية:**
         * عند توليد أسئلة عن "تحليل المقدار الجبري إلى عوامله الأولية"، يجب أن تكون العملية الرياضية دقيقة وصحيحة 100% وفق أساليب المناهج المعتمدة:
           1) إخراج العامل المشترك الأكبر: مثال $18أ^2 + 6أ = 6أ(3أ + 1)$
           2) التحليل بالتجميع: مثال $أ(س - ص) + ب(س - ص) = (أ + ب)(س - ص)$
           3) الفرق بين مربعين: مثال $س^2 - 9 = (س - 3)(س + 3)$
           4) مجموع وفرق مكعبين: مثال $س^3 - 8 = (س - 2)(س^2 + 2س + 4)$
           5) المقدار الثلاثي: مثال $س^2 + 5س + 6 = (س + 2)(س + 3)$
       
       - **منع الخيارات المشوهة والعبثية نهائياً:**
         * محظور حظراً قاطعاً ومطلقاً: اختراع بدائل عشوائية أو دمج الحروف في كلمات مشوهة غير مفهومة مثل "(سأ - صب)" أو "(سب - صأ)" أو "سأ" أو "صب"! هذا مرفوض تماماً.
         * يجب أن تكون جميع الخيارات الأربعة عبارة عن مقادير جبرية حقيقية وصحيحة رياضياً (مضروب أقواس مثل $(أ - ب)(س - ص)$ أو $(أ + ب)(س + ص)$ أو $(أ - ب)(س + ص)$)، بحيث تمثل أخطاء منطقية يقع فيها الطالب (مثل خطأ في إشارة السالب أو تبديل إشارة أو نسيان عامل).

       - **سلامة واتجاه الأقواس:**
         * الأقواس الجبرية يجب أن تفتح وتغلق بصورة صحيحة ومتناظرة دائماً: $(س - ص)$ و $6أ(3أ + 1)$.
         * في حال احتوى النص الأصلي من الكتاب على أقواس مقلوبة ناتجة عن خطوط ملفات الـ PDF (مثل ")ص - س(" أو "س)أ - ص)"):
           يجب عليك استيعاب المقدار الجبري وتصحيح اتجاه الأقواس ليصبح: $(س - ص)$ و $أ(س - ص)$ و $8(4 - 3ب)$.
         * محظور كتابة قوس إغلاق بدون فتح مثل "س)أ - ص)".

       - **إلزامية الحصر بين علامات الدولار $ ... $ للمعادلات فقط:**
         * احصر كل مقدار جبري أو معادلة أو كسر في أسئلة الرياضيات بين علامتي دولار مفردة $...$ مع إبقاء المتغيرات عربية (س، ص، أ، ب).
         * لا تحصر الكلمات العربية العادية أو الخيارات النصية (مثل "لا شيء مما ذكر") بين علامات الدولار!

       - **الأسس والقوى:**
         * اكتب الأسس بصيغة LaTeX القياسية: $18أ^2$ أو $س^2$ أو $14هـ^4$ (باستخدام علامة ^) وليس كأرقام ملتصقة.

    5. **قواعد صارمة وإلزامية لتنسيق الكسور:**
       - كل كسر يجب أن يُكتب حصراً بصيغة LaTeX القياسية داخل أقواس معقوفة: $\\frac{numerator}{denominator}$
       - مثال: كسر 27 على 9 يجب أن يُكتب: $\\frac{27}{9}$
       - مثال: كسر 1 على 3 يجب أن يُكتب: $\\frac{1}{3}$
       - محظور تماماً كتابة \\rac أو \\frac279 أو 27/9.
       - احصر كل كسر أو معادلة بين علامتي دولار مفردة $...$.
       - ضع إشارة السالب (-) دائماً داخل علامتي الدولار ملاصقة للكسر مثل: $-\\frac{1}{7}$ وليس خارجها.
  ` : `
    **تنسيق النصوص والخيارات (مادة نظرية / غير رياضية):**
    ${scientificLogicInstructions}
    5. **منع علامات الدولار ($) و LaTeX في النصوص العادية:**
       - اكتب جميع الأسئلة والخيارات والإجابات والتصحيحات كنص عربي طبيعي ومفهوم مع مسافات واضحة وسليمة بين الكلمات.
       - **ممنوع منعاً باتاً** وضع علامات الدولار $...$ أو تنسيق LaTeX حول الكلمات أو أسماء الأعلام أو الجمل أو الخيارات (مثال مرفوض: "$تقديم الطاعة والبر$"، والمطلوب: "تقديم الطاعة والبر").
  `;

  const mathInstructionEnglish = config.isMathMode ? `
    **Mathematical and Scientific Formatting Rules:**
    ${scientificLogicInstructions}
    1. Every math expression, equation, fraction, or factor MUST be enclosed in single dollar signs $...$ (do NOT wrap plain English prose words in $...$).
    2. Write fractions strictly as $\\frac{numerator}{denominator}$.
    3. For algebraic factoring, each multiple-choice distractor must be a legitimate algebraic expression (e.g. $(a + b)(x - y)$).
  ` : `
    **Academic & Clinical Formatting Rules:**
    ${scientificLogicInstructions}
    4. **Plain Text Formatting (Non-Math Subject):**
       - Write all questions, options, and answers as clean standard plain text with normal word spacing.
       - **NEVER** wrap words, names, phrases, or options in $...$ dollar signs or LaTeX formatting.
  `;

  const mathInstruction = isEnglish ? mathInstructionEnglish : mathInstructionArabic;

  const trueFalseInstruction = isEnglish ? `
  **True/False Instructions:**
  - Options MUST be exactly: ["True", "False"]
  - The answer MUST be either "True" or "False"
  - "correction" field: If "answer" is "False", write a concise, direct factual correction (1 short phrase stating the truth without repeating "Correction:"). If "answer" is "True", leave "correction" empty "".
  ` : `
  **تعليمات خاصة بأسئلة الصواب والخطأ (true-false):**
  - الخيارات: ["صح", "خطأ"].
  - الإجابة: "صح" أو "خطأ".
  - حقل التصحيح العلمي ("correction"):
    * إذا كانت الإجابة "خطأ"، اكتب التصحيح الدقيق باختصار شديد ومباشر (مثال: "الحسنة بعشر أمثالها" وليس جملة طويلة ولا تكتب كلمة "الصواب:").
    * إذا كانت الإجابة "صح"، اترك حقل "correction" فارغاً "".
  `;

  const exclusionInstruction = (config.excludeQuestions && config.excludeQuestions.length > 0)
    ? (isEnglish
        ? `\n  **AVOID DUPLICATION (MANDATORY):** Do NOT repeat or rephrase any of these already-generated questions:\n  ${config.excludeQuestions.slice(-60).map((q, idx) => `${idx + 1}. ${q}`).join('\n  ')}\n`
        : `\n  **منع التكرار (إلزامي جداً):** لا تكرر أو تعيد صياغة أي من الأسئلة التالية التي تم إنشاؤها مسبقاً، واستخرج معلومات ومفاهيم أخرى من النص:\n  ${config.excludeQuestions.slice(-60).map((q, idx) => `${idx + 1}. ${q}`).join('\n  ')}\n`)
    : '';

  const prompt = isEnglish ? `
  You are an expert academic and examination author (specialized in nursing, medical, scientific, and higher education exams).
  Based on the conceptual and factual material in the attached document (Pages ${config.startPage} to ${config.endPage}), construct an exam of ${config.numQuestions} high-quality questions.

  **CRITICAL MANDATORY INSTRUCTIONS:**
  1. **STRICT LANGUAGE RULE:** The source textbook/document is in ENGLISH. All questions, options, answers, and explanations MUST be written in 100% natural, correct academic ENGLISH.
  2. **DO NOT TRANSLATE TO ARABIC:** Do NOT output any Arabic text for this exam. Preserve all clinical, anatomical, pharmacological, nursing, and scientific terms in authentic English.
  3. **SOURCE FIDELITY:** Base questions on the factual content of the attached text, but write standalone questions.
  4. **EMPTY CONTENT CHECK:** If the attached text is empty or unreadable (less than 2 lines), return an empty array [] immediately.
  5. **NUMBER FORMATTING:** Use standard English digits (1, 2, 3).
  6. **QUESTION STRUCTURE:**
     - Avoid phrases like "in the text", "mentioned above", "in paragraph 2".
     - In "Except" questions, ensure the wrong choice is a clear clinical/factual error.
  7. **PAGE NUMBER ACCURACY (sourcePage):**
     - Always fill "sourcePage" with the exact page number digits (e.g. "13") corresponding to the "--- صفحة X ---" / "--- page X ---" section or printed page header/footer where the concept appears.
  ${exclusionInstruction}
  ${typeInstruction}

  **Diagrams & Figures:**
  - If a question requires examining an image, diagram, anatomical illustration, or chart from the document:
    1. Set "hasDiagram": true.
    2. Set "sourcePage" to the exact page/slide number where the figure appears (e.g. "${config.startPage}").
  - If it is a purely textual question, set "hasDiagram": false.

  ${trueFalseInstruction}

  **Essay & Fill-in-the-Blanks:**
  - For fill-in-the-blank questions, use "_______" as the blank placeholder.
  - Set "answerCount" accurately.
  - Separate multiple correct answers with "|".

  ${mathInstruction}

  JSON Output Array:
  - question: string (the complete question statement).
  - type: (${allowedRawTypes}).
  - options: string[] (for multiple-choice: 4 clear choices; for true-false: ["True", "False"]).
  - answer: string (correct answer).
  - correction: string (only when true-false answer is "False": concise factual correction; otherwise "").
  - answerCount: number.
  - sourcePage: string (digits only, e.g. "13").
  - hasDiagram: boolean.

  Source Document Content:
  "${config.documentContent}"
  ` : `
  بناءً على المفاهيم والموضوعات الواردة في المحتوى النصي المرفق (الصفحات ${config.startPage} إلى ${config.endPage})، قم بإنشاء اختبار مكون من ${config.numQuestions} سؤال.

  **قاعدة اللغة الصارمة والإلزامية (STRICT ARABIC LANGUAGE RULE):**
  1. **اللغة العربية الفصحى حصراً:** المرجع والمحتوى باللغة العربية. يجب أن تكون جميع الأسئلة والخيارات والإجابات مكتوبة 100% باللغة العربية الفصحى السليمة حصراً.
  2. **ممنوع منعاً باتاً ومطلقاً:** صياغة الأسئلة أو التعليمات أو الخيارات باللغة الإنجليزية في أي مادة (يُحظر تماماً كتابة نصوص أسئلة مثل: "The expression...", "Simplify the expression...", "What is...", "Which of the following...").
  ${config.isMathMode ? `3. **قاعدة الرموز والمتغيرات الجبرية العربية (صارمة وإلزامية 100%):**
     - جميع المتغيرات والرموز الجبرية في نص السؤال والخيارات والإجابات يجب أن تُكتب حصراً بالأحرف العربية (س، ص، ع، أ، ب، ج، د، هـ).
     - محظور حظراً قاطعاً استبدالها بحروف إنجليزية (ممنوع تماماً كتابة: x, y, z, a, b, c, h, s).
     - الأرقام تُكتب بصيغة الأرقام القياسية (1, 2, 3)، ولكن الصياغة اللغوية والجمل والخيارات والمتغيرات الجبرية عربية بالكامل 100%.` : `3. **الالتزام بالكتابة العربية الواضحة:** اكتب الكلمات والجمل والخيارات والإجابات بمسافات واضحة وسليمة، دون استخدام أي رموز برمجية أو علامات دولار $...$ حول الكلمات العادية.` }

  **قيود صارمة جداً (Strict Constraints):**
  1. **المصدر:** اعتمد على المعلومات الموجودة في النص، ولكن لا تشر إلى النص في أسئلتك.
  2. **التحقق من المحتوى:** إذا كان النص المرفق فارغاً أو غير مفهوم أو قليل جداً (أقل من سطرين):
     - **لا تقم** بتأليف أسئلة من عندك.
     - قم بإرجاع مصفوفة فارغة [] فوراً.
  3. **التخصص:** إذا كان النص المستخرج يتحدث عن موضوع (مثل الرياضيات)، لا تضع أسئلة في (العلوم) أو (اللغة) حتى لو طلب المستخدم ذلك، التزم بالنص.
  4. **تنسيق الأرقام:** استخدم الأرقام الإنجليزية (1, 2, 3) دائماً في نص السؤال والخيارات، ولا تستخدم الأرقام العربية المشرقية (١، ٢، ٣).
  
  5. **هيكلة السؤال (هام جداً):**
     - **محظور:** استخدام عبارات مثل "في النص"، "المذكورة أعلاه"، "كما يلي".
     - صف المشكلة أو المسألة كاملة في نص السؤال.
     - في أسئلة "ما عدا" (Except questions): تأكد أن الخيار المستثنى هو خطأ علمي واضح، وليس مجرد أنه "لم يذكر في النص".
  6. **دقة رقم الصفحة الفعلي (sourcePage):**
     - ضع دائماً رقم الصفحة الفعلي للمعلومة (أرقام فقط مثل "13") مأخوذاً من علامة الصفحة (مثل "--- صفحة 13 ---") أو رقم الصفحة المطبوع داخل محتوى الصفحة.
  ${exclusionInstruction}
  ${typeInstruction}
  
  **تعليمات للأسئلة المرتبطة بالرسومات والصور والمخططات (Diagrams & Images):**
  - في حالات الأسئلة التي تعتمد على صورة أو شكل أو مخطط علمي توضيحي (مثل: أعضاء الجسم، الغدد، أجزاء الخلية، الدوائر، الرسوم البيانية):
    - إذا كان السؤال يتطلب من الطالب النظر إلى صورة أو شكل للإجابة (مثل: "اذكر الأجزاء على الصورة/الشكل" أو "حدد اسم العضو المشار إليه في المخطط"):
      1. ضع "hasDiagram": true.
      2. حدد "sourcePage" بدقة برقم الصفحة أو الشريحة التي تحوي الرسمة (مثال: "5").
    - إذا كان السؤال نظرياً عادياً ولا يحتاج لرؤية صورة، ضع "hasDiagram": false.

  ${trueFalseInstruction}
  
  **تعليمات هيكلة الأسئلة المقالية (Essay):**
  - أنماط مقبولة: حل مسائل، أكمل الفراغ (استخدم "_______")، علل، قارن.
  - حدد "answerCount" بدقة.

  **ملاحظة للإجابة النموذجية (answer):**
  - افصل بين الإجابات المتعددة بالرمز "|".

  ${mathInstruction}

  المخرجات JSON Array:
  - question: نص السؤال (يحتوي على المعطيات كاملة).
  - type: نوع السؤال (${allowedRawTypes}).
  - options: (لـ multiple-choice: 4 خيارات واضحة؛ لـ true-false: ["صح", "خطأ"]).
  - answer: الإجابة الصحيحة.
  - correction: التصحيح العلمي الموجز (يُملأ فقط عندما تكون الإجابة "خطأ" في أسئلة صح وخطأ، مثل: "الحسنة بعشر أمثالها"؛ وإلا يُترك فارغاً "").
  - answerCount: عدد حقول الإجابة.
  - sourcePage: رقم الصفحة الفعلي للمعلومة (أرقام فقط مثل "13").
  - hasDiagram: (boolean) هل السؤال يعتمد على رسم/صورة.

  المحتوى:
  "${config.documentContent}"
  `;

  // Schema definition
  const schema = {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        question: { type: Type.STRING },
        type: { type: Type.STRING, enum: validTypesForSchema },
        options: { type: Type.ARRAY, items: { type: Type.STRING } },
        answer: { type: Type.STRING },
        correction: { type: Type.STRING },
        answerCount: { type: Type.INTEGER },
        sourcePage: { type: Type.STRING },
        hasDiagram: { type: Type.BOOLEAN },
      },
      required: ["question", "type", "answer"],
    },
  };

  return { prompt, schema };
};

/**
 * Helper to detect if a question references an image/diagram/figure
 */
export const isImageQuestion = (text: string): boolean => {
  if (!text) return false;
  return /(الصورة|صورة|الشكل|شكل|المخطط|مخطط|الرسم|رسم|الرسمة|الموضحة|المبينة|المرفقة?|diagram|figure|image|picture|illustration|chart)/i.test(text);
};

export const generateExamExtractionPrompt = (isMathMode: boolean) => {
    // Removed the dependency on 'content' string in the prompt text
    // because now we are relying on the attached images.
    const prompt = `
    أنت خبير في رقمنة الاختبارات (Digitizing Exams).
    لديك صور لصفحات "اختبار مدرسي محلول" أو "ورقة عمل محلولة".
    
    **المهمة (صارمة جداً):**
    1. انظر إلى الصور المرفقة بعناية فائقة.
    2. استخرج الأسئلة الموجودة في الصور **كما هي تماماً**. 
    
    **قواعد هامة جداً:**
    - **تنسيق الأرقام:** يجب تحويل جميع الأرقام فوراً إلى الصيغة الإنجليزية (1, 2, 3) بدلاً من العربية (١, ٢, ٣). هذا ينطبق على نص السؤال، الخيارات، والإجابات.
    - **أسئلة القوائم (ضع إشارة/دائرة):** إذا كان السؤال يطلب اختيار أرقام أو كلمات من مجموعة (مثال: "ضع دائرة حول الأعداد الزوجية: 5, 4, 3, 2")، يجب عليك:
        1. اعتبار نوع السؤال "multiple-choice".
        2. استخراج **جميع** الأرقام/الكلمات الموجودة في السؤال ووضعها في مصفوفة "options".
        3. وضع الأرقام/الكلمات الصحيحة (التي تم اختيارها في الحل) في حقل "answer" مفصولة بـ "|".

    - **تحويل أسئلة التوصيل والمطابقة (صِل بين العمودين / وصل) - قاعدة إلزامية وصارمة:**
      - المنصة لا تدعم التوصيل بالخطوط، لذلك **يُمنع منعاً باتاً إبقاء أسئلة "صِل" كما هي أو تصنيفها كـ 'essay'**.
      - **الحل الإلزامي:** قم بتحويل كل سؤال "صِل" أو مطابقة بين قائمتين/عمودين (العمود أ والعمود ب) إلى أسئلة "اختر الإجابة الصحيحة" ('multiple-choice') مستقلة:
        1. كل بند أو مفهوم من العمود الأول (الأيمن / العمود أ) يصبح سؤالاً مستقلاً من نوع 'multiple-choice'.
        2. حقل "question": اكتب نص السؤال بوضوح ليسأل عما يناسب هذا البند (مثال: "ما يناسب: [نص البند من العمود أ]؟" أو صيغة سؤال مباشرة).
        3. حقل "options": ضع جميع بنود وخيارات العمود المقابل (الأيسر / العمود ب) كاملة كمصفوفة خيارات options.
        4. حقل "answer": ضع البند المقابل الصحيح من العمود الثاني الذي تم وصله في الحل.
        5. حقل "type": يجب أن يكون 'multiple-choice' حصراً لكل بند تم تحويله.

    3. **فصل الإجابة:** بما أن الاختبار في الصور قد يكون محلولاً:
       - قم بانتزاع الإجابة من نص السؤال لتجعله سؤالاً "جديداً" غير محلول.
       - ضع الإجابة التي وجدتها في حقل "answer".

    **قواعد تحديد النوع (Type Rules):**
    - اختر الإجابة / ضع دائرة / ضع إشارة / أسئلة التوصيل (وصل) بعد تحويلها -> 'multiple-choice'
    - صح أم خطأ -> 'true-false' **(ملاحظة هامة: يجب أن تضع ["صح", "خطأ"] في مصفوفة options)**
    - أكمل الفراغ / مسائل / مقالي -> 'essay'

    **تعليمات خاصة:**
    - في أسئلة "اختر الإجابة" (multiple-choice)، استخرج الخيارات (أ، ب، ج، د) أو الأرقام المتاحة للاختيار وضعها في مصفوفة "options".
    - في أسئلة "صح أم خطأ" (true-false)، **يجب** أن يكون حقل "options" هو: ["صح", "خطأ"].
    - **الرياضيات والكسور والرموز (تلقائي):** إذا احتوت الأسئلة أو الصور على معادلات أو كسور أو رموز:
      - استخدم حصراً صيغة الكسر القياسية داخل أقواس معقوفة: $\\frac{بسط}{مقام}$ (مثال: كسر 27 على 9 يُكتب $\\frac{27}{9}$، وممنوع نهائياً \\rac أو \\rac927 أو \\frac279 أو 27/9).
      - **المقادير الجبرية والمتغيرات العربية:** المتغيرات الجبرية يجب أن تُكتب حصراً بالأحرف العربية المعتمدة (س، ص، ع، أ، ب، هـ) وممنوع منعاً باتاً استبدالها بحروف إنجليزية (ممنوع x, y, a, b, h).
      - الأقواس يجب أن تفتح وتغلق بصورة صحيحة ومتناظرة دائماً مثل $6أ(3أ + 1)$ و $(أ + ب)(س - ص)$ أو $(ص - س)(ب + أ)$. ممنوع كتابة أقواس مقلوبة.
      - **منع الخيارات المشوهة:** ممنوع كتابة خيارات عشوائية مثل "سأ - صب"؛ يجب أن تكون جميع الخيارات مقادير جبرية صحيحة تمثل تحليلاً حقيقياً.
      - احصر كل مقدار جبري أو كسر أو رمز بين علامتي دولار مفردة $...$.
      - احرص على وضع إشارة السالب داخل علامتي $ ملاصقة للكسر مثل $-\\frac{1}{2}$.

    تنسيق JSON المطلوب:
    Array of objects:
    - question: نص السؤال (بدون الحل).
    - type: (multiple-choice | true-false | essay).
    - options: (Array of strings). **مهم جداً لأسئلة true-false و multiple-choice**.
    - answer: الإجابة المستخرجة من الملف (نص الحل). افصل الإجابات المتعددة بـ "|".
    `;

    const schema = {
        type: Type.ARRAY,
        items: {
            type: Type.OBJECT,
            properties: {
                question: { type: Type.STRING },
                type: { type: Type.STRING, enum: ["multiple-choice", "true-false", "essay"] },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                answer: { type: Type.STRING },
            },
            required: ["question", "type", "answer"],
        },
    };

    return { prompt, schema };
};

/**
 * Normalizes text for fair and exact matching (Arabic & English).
 * Removes diacritics, tatweel, unifies Alef/Taa-marbouta/Alef-maksura, ignores punctuation and case.
 */
export const normalizeAnswerText = (text: string): string => {
  if (!text) return '';
  return text
    // Replace non-breaking spaces, zero-width chars, tabs, newlines with space
    .replace(/[\u00A0\u200B\u200C\u200D\uFEFF\r\n\t]/g, ' ')
    // Remove Arabic diacritics / Tashkeel
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    // Remove tatweel (kashida)
    .replace(/\u0640/g, '')
    // Normalize Alef forms: أ, إ, آ, ٱ -> ا
    .replace(/[أإآٱ]/g, 'ا')
    // Normalize Taa Marbouta to Haa: ة -> ه
    .replace(/ة/g, 'ه')
    // Normalize Alef Maksura to Yaa: ى -> ي
    .replace(/ى/g, 'ي')
    // Normalize Persian/Urdu variants
    .replace(/[\u06CC]/g, 'ي')
    .replace(/[\u06A9]/g, 'ك')
    // Remove punctuation marks and symbols
    .replace(/[.,،:;!؟?"'()\[\]{}\-_/\\«»*~`^#$@%&+=|]/g, ' ')
    // Lowercase English
    .toLowerCase()
    // Collapse whitespace
    .replace(/\s+/g, ' ')
    .trim();
};

/**
 * Strips Arabic definite article 'ال' from each word in a string
 * e.g. "الماده الوراثيه" -> "ماده وراثيه"
 */
export const stripArabicDefiniteArticles = (text: string): string => {
  const words = text.split(' ').filter(Boolean);
  return words
    .map(w => (w.startsWith('ال') && w.length > 3 ? w.substring(2) : w))
    .join(' ');
};

/**
 * Strips common conversational introductory prefixes in Arabic student answers
 * e.g. "هي المادة الوراثية" -> "المادة الوراثية"
 */
export const stripConversationalPrefixes = (text: string): string => {
  return text
    .replace(/^(هو|هي|هما|هم|هن|عباره عن|يعرف بانه|تعرف بانها|المقصود هو|المصطلح هو|الاجابه هي|يسمى|تسمى)\s+/, '')
    .trim();
};

/**
 * Determines whether a student's answer is directly equivalent to the model/correct answer,
 * considering Arabic and English synonyms, diacritics, alternative options (pipe |),
 * true/false variations, and multiple choice options.
 */
export const isAnswerDirectlyCorrect = (
  userAnswer: string | undefined | null,
  correctAnswer: string | undefined | null,
  options?: string[]
): boolean => {
  if (!userAnswer || !correctAnswer) return false;

  const rawUser = userAnswer.trim();
  const rawModel = correctAnswer.trim();
  if (!rawUser || !rawModel) return false;

  // 1. Literal match
  if (rawUser.toLowerCase() === rawModel.toLowerCase()) return true;

  // Math & Algebra match (strip $ and whitespace)
  const cleanMath = (s: string) => s.replace(/^\$|\$$/g, '').replace(/[\s\u200B-\u200D\uFEFF]/g, '').toLowerCase();
  if (cleanMath(rawUser) === cleanMath(rawModel)) return true;

  const normUser = normalizeAnswerText(rawUser);
  const normModel = normalizeAnswerText(rawModel);

  if (normUser === normModel) return true;

  // 2. True / False normalization
  const trueTokens = ['صح', 'ص', 'صحيح', 'نعم', 'true', 't', 'yes', '1', 'right', 'correct'];
  const falseTokens = ['خطا', 'خطأ', 'خ', 'خاطي', 'خاطئ', 'لا', 'false', 'f', 'no', '0', 'wrong', 'incorrect'];

  const isUserTrue = trueTokens.includes(normUser);
  const isUserFalse = falseTokens.includes(normUser);
  const isModelTrue = trueTokens.includes(normModel);
  const isModelFalse = falseTokens.includes(normModel);

  if ((isUserTrue && isModelTrue) || (isUserFalse && isModelFalse)) {
    return true;
  }

  // 3. Extract multiple alternative answers from correctAnswer (split by |, /, newline, or commas)
  const candidateParts = rawModel
    .split(/[|\n\/]/)
    .map(p => p.trim())
    .filter(Boolean);

  // Also include the full model answer
  if (!candidateParts.includes(rawModel)) {
    candidateParts.push(rawModel);
  }

  // Also extract text inside and outside parentheses, e.g. "المادة الوراثية (DNA)" -> "المادة الوراثية", "DNA"
  const expandedCandidates: string[] = [];
  candidateParts.forEach(p => {
    expandedCandidates.push(p);
    const withoutParens = p.replace(/\([^)]*\)/g, ' ').trim();
    if (withoutParens && withoutParens !== p) expandedCandidates.push(withoutParens);
    const inParensMatches = p.match(/\(([^)]+)\)/g);
    if (inParensMatches) {
      inParensMatches.forEach(m => {
        const inside = m.replace(/[()]/g, '').trim();
        if (inside) expandedCandidates.push(inside);
      });
    }
  });

  const normUserStripped = stripArabicDefiniteArticles(normUser);
  const normUserNoPrefix = stripConversationalPrefixes(normUser);
  const normUserNoPrefixStripped = stripArabicDefiniteArticles(normUserNoPrefix);

  for (const cand of expandedCandidates) {
    const normCand = normalizeAnswerText(cand);
    if (!normCand) continue;

    // Direct normalized comparison
    if (normUser === normCand) return true;
    if (normUserNoPrefix === normCand) return true;

    // Definite articles stripped comparison
    const normCandStripped = stripArabicDefiniteArticles(normCand);
    if (normUserStripped === normCandStripped) return true;
    if (normUserNoPrefixStripped === normCandStripped) return true;

    // Check if one contains the other if reasonable length
    if (normCand.length >= 6 && normUser.length >= 6) {
      if (normUser === normCand || normUser.includes(normCand) || normCand.includes(normUser)) {
        if (Math.abs(normUser.length - normCand.length) <= 4) {
          return true;
        }
      }
    }

    // 50%+ Concept / Word Overlap Rule:
    // If student mentions 50% or more of the significant words of the concept/model answer
    const arabicStopwords = new Set([
      'في', 'من', 'على', 'إلى', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك', 'التي', 'الذي', 'الذين',
      'هو', 'هي', 'هم', 'هن', 'هما', 'ان', 'أن', 'إن', 'كان', 'كانت', 'يكون', 'تكون', 'ما', 'لا',
      'لم', 'لن', 'او', 'أو', 'ثم', 'حيث', 'كل', 'بعض', 'غير', 'اي', 'أي'
    ]);
    const englishStopwords = new Set([
      'the', 'a', 'an', 'in', 'on', 'at', 'to', 'for', 'of', 'and', 'or', 'is', 'are', 'was', 'were',
      'be', 'been', 'it', 'this', 'that', 'which', 'who', 'by', 'with', 'as'
    ]);

    const getSigWords = (s: string) => {
      return s.split(' ')
        .map(w => stripArabicDefiniteArticles(w))
        .filter(w => w.length > 1 && !arabicStopwords.has(w) && !englishStopwords.has(w));
    };

    const candSigWords = getSigWords(normCand);
    const userSigWords = getSigWords(normUser);

    if (candSigWords.length > 0 && userSigWords.length > 0) {
      const matchCount = candSigWords.filter(cw => 
        userSigWords.some(uw => uw === cw || (cw.length >= 4 && (uw.includes(cw) || cw.includes(uw))))
      ).length;

      const candCoverage = matchCount / candSigWords.length;
      const userCoverage = matchCount / userSigWords.length;

      // If at least 50% of the key words are matched, credit as correct
      if (candCoverage >= 0.5 || (userCoverage >= 0.5 && candCoverage >= 0.33)) {
        return true;
      }
    }
  }

  // 4. Multiple Choice Option letter/text matching
  if (options && Array.isArray(options) && options.length > 0) {
    const optionLetters = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'a', 'b', 'c', 'd', 'e', 'f'];
    
    let modelOptIndex = -1;
    options.forEach((opt, idx) => {
      const normOpt = normalizeAnswerText(opt);
      if (normOpt === normModel || expandedCandidates.some(c => normalizeAnswerText(c) === normOpt)) {
        modelOptIndex = idx;
      }
    });

    if (modelOptIndex !== -1) {
      const correctLetter = optionLetters[modelOptIndex];
      const correctOptText = options[modelOptIndex];
      const normCorrectOptText = normalizeAnswerText(correctOptText);

      // Did user provide the letter (e.g. 'أ' or 'A')?
      if (normUser === normalizeAnswerText(correctLetter)) return true;
      // Did user provide the option text?
      if (normUser === normCorrectOptText) return true;
      if (stripArabicDefiniteArticles(normUser) === stripArabicDefiniteArticles(normCorrectOptText)) return true;
    }
  }

  return false;
};

export const generateGradingPrompt = (questions: { index: number, question: string, correctAnswer: string, userAnswer: string }[]) => {
    const prompt = `
    You are an expert, fair, and encouraging academic evaluator suitable for all educational levels (from school students to university students in nursing, medicine, science, and humanities).
    Your task is to accurately, generously, and flexibly grade the student's answers against the correct model answers.

    Questions and Answers to Grade:
    ${JSON.stringify(questions)}

    Grading Rules:
    1. **50%+ Conceptual Coverage Rule (CRITICAL):**
       - If the student's answer captures 50% or more of the concept, definition, core meaning, or key terms, you MUST evaluate it as TRUE (isCorrect: true).
       - DO NOT require word-for-word memorization or 100% textbook phrasing.
       - If the student expresses the same scientific meaning or uses valid synonyms, mark it as TRUE (isCorrect: true).
       - Example: "المادة الوراثية" matches "المادة الوراثية" or "مادة وراثية" or "DNA" or "الحمض النووي".
    2. **Core Meaning Over Exact Wording:** Credit the student if the fundamental scientific or conceptual meaning is correct, even if phrased differently or using synonyms.
    3. **Bilingual & Case Insensitive:**
       - Support answers in English or Arabic.
       - Case-insensitive (e.g. "hypertension" matches "Hypertension" or "HTN").
       - For True/False: "True", "true", "T", "t", "صح", "ص" are equivalent.
       - For True/False: "False", "false", "F", "f", "خطأ", "خ" are equivalent.
    4. **Multiple Answers (|):** The symbol "|" indicates multiple valid alternative answers or list items. If the student gave ANY of the valid alternatives, mark TRUE.
    5. **Spelling & Minor Typos:** Overlook minor spelling or typing mistakes unless it changes the scientific meaning to a completely different concept.
    6. **Preserve Exact Index:**
       - Return the EXACT question index provided in each item's 'index' property. Do NOT re-index from 0 or 1.

    Return ONLY a JSON array:
    [
      { "index": <exact index from input>, "isCorrect": true/false }
    ]
    `;
    
    const schema = {
        type: Type.ARRAY,
        items: {
            type: Type.OBJECT,
            properties: {
                index: { type: Type.INTEGER },
                isCorrect: { type: Type.BOOLEAN },
            },
            required: ["index", "isCorrect"],
        },
    };
    
    return { prompt, schema };
};

export const generateSummaryPrompt = (content: string, includeExamples: boolean, fileName?: string) => {
    const isEnglish = detectDocumentLanguage(content, fileName) === 'en';
    let modeInstructions = '';
    let topicRequired = ["summary"];

    if (includeExamples) {
        topicRequired = ["summary", "explanation", "example"];
        modeInstructions = isEnglish ? `
        **Mode: Concise High-Yield Capsules with Brief Explanation & Example**
        - You MUST provide "explanation" and "example" for each point.
        - 3 to 5 high-yield points per lesson/topic.
        - "summary": Core concept in one concise sentence.
        - "explanation": Clear, direct explanation in one sentence.
        - "example": One practical/clinical example in one sentence.
        ` : `
        **الوضع: كبسولات مركزة جداً مع شرح ومثال بسيط (Concise Capsules Mode)**
        لقد طلب الطالب تحديد خيار "شرح وأمثلة". هذا يعني أنك **يجب** أن تملأ حقل "explanation" وحقل "example" لكل نقطة بشكل إلزامي.
        
        **شروط صارمة للغاية لضمان الاختصار وعدم التكرار:**
        1. قدم لكل درس **من 3 إلى 5 نقاط رئيسية (كبسولات)** كحد أقصى بغض النظر عن طول النص.
        2. ممنوع تماماً تكرار الجمل أو العبارات أو إطالة الكلام.
        3. **حقل "summary":** الفكرة الرئيسية باختصار شديد (في سطر واحد).
        4. **حقل "explanation":** شرح مبسط ومباشر جداً (في سطر واحد).
        5. **حقل "example":** مثال عملي واحد وبسيط للغاية (في سطر واحد).
        `;
    } else {
        topicRequired = ["summary"];
        modeInstructions = isEnglish ? `
        **Mode: Fast Revision Capsules (Bullet Points Only)**
        - 3 to 5 high-yield revision bullet points per topic.
        - "summary": Core concise point.
        - "explanation": Leave empty ("").
        - "example": Leave empty ("").
        ` : `
        **الوضع: كبسولات مراجعة سريعة (Fast Review Mode)**
        الهدف هو التلخيص والحفظ السريع المباشر بدون شرح مطول أو أمثلة.
        - ممنوع أي تكرار.
        - قدم من 3 إلى 5 رؤوس أقلام مختصرة لكل درس.
        1. **حقل "summary":** رؤوس أقلام مختصرة جداً.
        2. **حقل "explanation":** اتركه فارغاً ("").
        3. **حقل "example":** اتركه فارغاً ("").
        `;
    }

    const prompt = isEnglish ? `
    You are an expert academic educator. Analyze the attached text and extract an ultra-concise, structured, and clear study summary.

    **Strict Requirements:**
    - Absolutely no unnecessary repetition or filler text.
    - Keep to 3-5 high-yield points per lesson/chapter.
    - If the text is empty or unreadable, return [].
    - Write in clean, professional academic English, keeping all clinical and technical terms intact.

    Content to summarize:
    "${content}"
    
    ${modeInstructions}

    Required JSON format:
    [
      {
        "lessonTitle": "Chapter / Topic Title",
        "topics": [
          { 
            "summary": "Core point in one sentence", 
            "explanation": "Brief explanation in one sentence", 
            "example": "Simple example in one sentence" 
          }
        ]
      }
    ]
    ` : `
    أنت خبير تعليمي وتربوي. قم بتحليل النص المرفق واستخراج ملخص دراسي **مختصر جداً، مرتب، جذاب، وخالي تماماً من التكرار أو الإسهاب**.

    **شروط صارمة جداً:**
    - ممنوع منعاً باتاً تكرار العبارات أو الدخول في حلقات مفرغة.
    - التزم بعدد قليل من النقاط لكل درس (3 إلى 5 نقاط كحد أقصى).
    - إذا كان النص المرفق فارغاً أو غير مقروء، أرجع مصفوفة فارغة [].

    المحتوى المراد تلخيصه:
    "${content}"
    
    ${modeInstructions}
    
    **قواعد عامة:**
    - لغة عربية سليمة ومبسطة.

    تنسيق JSON المطلوب:
    [
      {
        "lessonTitle": "عنوان الدرس",
        "topics": [
          { 
            "summary": "الفكرة الرئيسية", 
            "explanation": "شرح مبسط في سطر",
            "example": "مثال بسيط في سطر" 
          }
        ]
      }
    ]
    `;

    const schema = {
        type: Type.ARRAY,
        items: {
            type: Type.OBJECT,
            properties: {
                lessonTitle: { type: Type.STRING },
                topics: {
                    type: Type.ARRAY,
                    items: {
                        type: Type.OBJECT,
                        properties: {
                            summary: { type: Type.STRING },
                            explanation: { type: Type.STRING },
                            example: { type: Type.STRING }
                        },
                        required: topicRequired
                    }
                }
            },
            required: ["lessonTitle", "topics"]
        }
    };

    return { prompt, schema };
}

export const generateTeacherChatResponse = (history: ChatMessage[], newMessage: string, summaryContext: string) => {
  const historyText = history.map(msg => `${msg.role === 'user' ? 'الطالب' : 'المعلم'}: ${msg.text}`).join('\n');
  
  const prompt = `
  أنت معلم خصوصي ودود وصبور جداً.
  
  **سياق الدرس:**
  ${summaryContext}

  **تاريخ المحادثة:**
  ${historyText}

  **سؤال الطالب:**
  ${newMessage}

  **المطلوب:**
  أجب بوضوح وبساطة. إذا كانت مسألة رياضية، اشرح خطوات الحل.
  `;

  return { prompt };
};

/**
 * Models list in order of priority.
 * If a model returns 404 (Not Found in region/project), 503, or other model errors,
 * the fallback chain will automatically try the next supported model.
 */
export const GEMINI_CANDIDATE_MODELS = [
  'gemini-flash-latest',
  'gemini-3.8-flash',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
];

export async function callGeminiWithFallback(
  ai: any,
  params: {
    contents: any;
    config?: any;
    preferredModel?: string;
  }
) {
  // 1. Primary path: Call the server-side Gemini API endpoint
  try {
    const res = await fetch('/api/gemini/generate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: params.contents,
        config: params.config,
        preferredModel: params.preferredModel,
      }),
    });

    if (res.ok) {
      const data = await res.json();
      return {
        text: data.text || '',
        candidates: data.candidates,
      };
    } else {
      const errorJson = await res.json().catch(() => ({}));
      console.warn('[Gemini Server Proxy] Server returned error:', res.status, errorJson);
      // If server returned an explicit error message, check if we should fall back or throw
      if (res.status !== 404 && res.status !== 502) {
        throw new Error(errorJson.error || `Server call failed with status ${res.status}`);
      }
    }
  } catch (proxyErr: any) {
    console.warn('[Gemini Proxy] Fallback to direct client call due to:', proxyErr?.message || proxyErr);
    // If it's a genuine application error from server, propagate it
    if (proxyErr?.message && !proxyErr.message.includes('Failed to fetch') && !proxyErr.message.includes('404')) {
      throw proxyErr;
    }
  }

  // 2. Direct client fallback (if server endpoint is unavailable during build/preview)
  if (ai && ai.models) {
    const models = params.preferredModel
      ? [params.preferredModel, ...GEMINI_CANDIDATE_MODELS.filter(m => m !== params.preferredModel)]
      : GEMINI_CANDIDATE_MODELS;

    let lastError: any = null;

    for (let i = 0; i < models.length; i++) {
      const model = models[i];
      try {
        const response = await ai.models.generateContent({
          model,
          contents: params.contents,
          config: params.config,
        });
        return response;
      } catch (err: any) {
        console.warn(`[Gemini API] Direct call with model "${model}" failed:`, err);
        lastError = err;

        // Try next candidate model if available
        if (i < models.length - 1) {
          continue;
        }
      }
    }

    throw lastError;
  }

  throw new Error('فشل الاتصال بالذكاء الاصطناعي. يرجى إعادة المحاولة.');
}

/**
 * Detects if a question is written completely in English (for English subjects).
 * Returns false if it contains Arabic characters or is primarily Arabic/Math.
 */
export const isEnglishQuestion = (text: string): boolean => {
  if (!text) return false;
  
  // Remove markdown, math tokens, placeholders, numbers, punctuation
  const stripped = text
    .replace(/\$\$[\s\S]*?\$\$/g, '')
    .replace(/\$[\s\S]*?\$/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/_+/g, '')
    .replace(/[\d\s.,!?:;'"_()\\[\]{}+=*/\\-]/g, '');

  if (!stripped) return false;

  const arabicChars = (stripped.match(/[\u0600-\u06FF]/g) || []).length;
  const englishChars = (stripped.match(/[a-zA-Z]/g) || []).length;

  // Must have 0 Arabic characters and at least 5 English letters
  return arabicChars === 0 && englishChars >= 5;
};

/**
 * Translates an English question to Arabic using Gemini
 */
export const translateQuestionToArabic = async (englishText: string): Promise<string> => {
  const prompt = `Translate the following English school/exam question into natural, concise, and accurate Arabic for an Arabic-speaking student.
Important: Return ONLY the direct Arabic translation of the question text without any explanations, notes, or quotation marks.

Question:
${englishText}`;

  let ai: any = null;
  const apiKey = (process.env as any).API_KEY || (process.env as any).GEMINI_API_KEY;
  if (apiKey) {
    try {
      const { GoogleGenAI } = await import('@google/genai');
      ai = new GoogleGenAI({ apiKey });
    } catch {
      // Ignore client instantiation error
    }
  }

  const response = await callGeminiWithFallback(ai, {
    contents: prompt,
    preferredModel: 'gemini-flash-latest',
  });

  return response.text ? response.text.trim() : '';
};

const sanitizeQuizForArabicMath = <T extends any>(data: T): T => {
  if (!data) return data;
  const quizObj = (data as any).quiz || data;
  if (quizObj && Array.isArray(quizObj.questions)) {
    const isArabic = quizObj.questions.some((q: any) => /[\u0600-\u06FF]/.test(q?.question || ''));
    if (isArabic) {
      quizObj.questions = quizObj.questions.map((q: any) => ({
        ...q,
        question: convertLatinMathVariablesToArabic(q.question),
        answer: convertLatinMathVariablesToArabic(q.answer),
        correction: q.correction ? convertLatinMathVariablesToArabic(q.correction) : q.correction,
        options: Array.isArray(q.options) ? q.options.map((opt: string) => convertLatinMathVariablesToArabic(opt)) : q.options,
      }));
    }
  }
  return data;
};

export const recursivelyNormalizeMath = (obj: any): any => {
  if (typeof obj === 'string') {
    return normalizeMathString(obj);
  }
  if (Array.isArray(obj)) {
    return obj.map(recursivelyNormalizeMath);
  }
  if (obj !== null && typeof obj === 'object') {
    const res: Record<string, any> = {};
    for (const key of Object.keys(obj)) {
      res[key] = recursivelyNormalizeMath(obj[key]);
    }
    return sanitizeQuizForArabicMath(res);
  }
  return obj;
};

/**
 * Cleans, repairs, and parses JSON responses containing LaTeX and Arabic text.
 */
export const cleanAndParseJson = (responseVal: string) => {
  let text = (responseVal || '').trim();

  // Remove Markdown code blocks if present
  if (text.startsWith('```')) {
    const lines = text.split('\n');
    if (lines[0].trim().startsWith('```')) lines.shift();
    if (lines.length > 0 && lines[lines.length - 1].trim().startsWith('```')) lines.pop();
    text = lines.join('\n').trim();
  }

  // Repair malformed fractions directly in raw JSON string
  text = text.replace(/\\*rac927\b/g, '\\\\frac{27}{9}');
  text = text.replace(/\\*frac927\b/g, '\\\\frac{27}{9}');
  text = text.replace(/\\*rac279\b/g, '\\\\frac{27}{9}');
  text = text.replace(/\\*frac279\b/g, '\\\\frac{27}{9}');

  text = text.replace(/\\+f\s*\\*f?rac\s*\{/g, '\\\\frac{');
  text = text.replace(/[\x0c\u000c]\s*rac\s*\{/g, '\\\\frac{');
  text = text.replace(/\\*rac\s*\{/g, '\\\\frac{');

  text = text.replace(/\\*(?:frac|rac)\s+(\d+)\s+([0-9]+)/g, '\\\\frac{$1}{$2}');
  text = text.replace(/\\*(?:frac|rac)\s+(\d+)\/([0-9]+)/g, '\\\\frac{$1}{$2}');

  text = text.replace(/\\\\rac\b/g, '\\\\frac');
  text = text.replace(/(?<!\\)\\rac\b/g, '\\\\frac');
  text = text.replace(/(?<!\\)\\frac\b/g, '\\\\frac');
  text = text.replace(/(?<!\\)\\sqrt\b/g, '\\\\sqrt');
  text = text.replace(/(?<!\\)\\pm\b/g, '\\\\pm');
  text = text.replace(/(?<!\\)\\times\b/g, '\\\\times');
  text = text.replace(/(?<!\\)\\div\b/g, '\\\\div');
  text = text.replace(/(?<!\\)\\cdot\b/g, '\\\\cdot');

  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    try {
      parsed = JSON.parse(jsonrepair(text));
    } catch {
      // Fall through to smart scanner
    }

    if (!parsed && text.startsWith('[')) {
      let balance = 0;
      let inString = false;
      let isEscaped = false;
      let lastValidIndex = -1;

      for (let i = 1; i < text.length; i++) {
        const char = text[i];
        if (isEscaped) {
          isEscaped = false;
          continue;
        }
        if (char === '\\') {
          isEscaped = true;
          continue;
        }
        if (char === '"') {
          inString = !inString;
          continue;
        }
        if (!inString) {
          if (char === '{') {
            balance++;
          } else if (char === '}') {
            balance--;
            if (balance === 0) {
              lastValidIndex = i;
            }
          }
        }
      }

      if (lastValidIndex > 0) {
        const repaired = text.substring(0, lastValidIndex + 1) + ']';
        try {
          parsed = JSON.parse(repaired);
        } catch {
          // Ignore
        }
      }

      if (!parsed) {
        const lastCommaObj = text.lastIndexOf('},');
        if (lastCommaObj > -1) {
          const repaired = text.substring(0, lastCommaObj + 1) + ']';
          try {
            parsed = JSON.parse(repaired);
          } catch {
            // Ignore
          }
        }
      }

      if (!parsed) {
        const lastObjectEnd = text.lastIndexOf('}');
        if (lastObjectEnd > -1) {
          const repaired = text.substring(0, lastObjectEnd + 1) + ']';
          try {
            parsed = JSON.parse(repaired);
          } catch {
            throw e;
          }
        }
      }
    }

    if (!parsed) {
      throw e;
    }
  }

  return recursivelyNormalizeMath(parsed);
};

/**
 * Generates any requested number of quiz questions (even 50, 70, 100, 140+)
 * by automatically splitting large requests across document page slices in batches,
 * preventing JSON truncation and guaranteeing balanced coverage & deduplication.
 */
export async function generateQuizQuestionsInBatches({
  ai,
  config,
  onProgress,
}: {
  ai: any;
  config: QuizConfig;
  onProgress?: (generatedCount: number, totalRequested: number) => void;
}): Promise<Question[]> {
  const BATCH_SIZE = 20;
  const totalRequested = Math.max(1, config.numQuestions);
  const isScanned = Boolean(config.documentContent?.includes('مستند مسح ضوئي مصور'));
  const isArabicQuiz = detectDocumentLanguage(config.documentContent, config.fileName) === 'ar';

  // Split document content into individual page/slide chunks if markers exist
  const rawChunks = (config.documentContent || '')
    .split(/(?=---\s*(?:صفحة|شريحة|page|slide)\s*\d+\s*---)/gi)
    .map(c => c.trim())
    .filter(c => c.length > 0);
  const pageChunks = rawChunks.length > 1 ? rawChunks : [config.documentContent];

  const sortedImageEntries = config.pageImagesMap
    ? Object.entries(config.pageImagesMap)
        .map(([p, url]) => [Number(p), url] as [number, string])
        .sort((a, b) => a[0] - b[0])
    : [];

  const accumulated: Question[] = [];
  const seenKeys = new Set<string>();
  const numPlannedBatches = Math.ceil(totalRequested / BATCH_SIZE);
  const maxAttempts = numPlannedBatches + 2;

  for (let batchIdx = 0; batchIdx < maxAttempts && accumulated.length < totalRequested; batchIdx++) {
    const remaining = totalRequested - accumulated.length;
    const batchCount = Math.min(BATCH_SIZE, remaining);

    // Select a focused page slice for this batch
    let batchContent = config.documentContent;
    let batchStartPage = config.startPage;
    let batchEndPage = config.endPage;

    if (!isScanned && pageChunks.length > 1) {
      const sliceIndex = batchIdx % numPlannedBatches;
      const chunkStart = Math.floor((sliceIndex * pageChunks.length) / numPlannedBatches);
      const chunkEnd = Math.max(
        chunkStart + 1,
        Math.floor(((sliceIndex + 1) * pageChunks.length) / numPlannedBatches)
      );
      const sliceChunks = pageChunks.slice(chunkStart, chunkEnd);
      if (sliceChunks.length > 0) {
        batchContent = sliceChunks.join('\n\n');
        const firstMatch = sliceChunks[0].match(/---\s*(?:صفحة|شريحة|page|slide)\s*(\d+)\s*---/i);
        const lastMatch = sliceChunks[sliceChunks.length - 1].match(/---\s*(?:صفحة|شريحة|page|slide)\s*(\d+)\s*---/i);
        if (firstMatch) batchStartPage = Number(firstMatch[1]);
        if (lastMatch) batchEndPage = Number(lastMatch[1]);
      }
    }

    const batchConfig: QuizConfig = {
      ...config,
      documentContent: batchContent,
      startPage: batchStartPage,
      endPage: batchEndPage,
      numQuestions: batchCount,
      excludeQuestions: accumulated.map(q => q.question),
    };

    const { prompt } = generateQuizPrompt(batchConfig);

    let contents: any = prompt;
    if (isScanned && sortedImageEntries.length > 0) {
      const sliceIndex = batchIdx % numPlannedBatches;
      const imgStart = Math.floor((sliceIndex * sortedImageEntries.length) / numPlannedBatches);
      const imgEnd = Math.max(
        imgStart + 1,
        Math.floor(((sliceIndex + 1) * sortedImageEntries.length) / numPlannedBatches)
      );
      const sliceImages = sortedImageEntries.slice(imgStart, imgEnd);
      const parts: any[] = [{ text: prompt }];
      sliceImages.forEach(([, imgUrl]) => {
        const base64Data = typeof imgUrl === 'string' && imgUrl.includes(',') ? imgUrl.split(',')[1] : imgUrl;
        if (base64Data) {
          parts.push({
            inlineData: {
              mimeType: 'image/jpeg',
              data: base64Data,
            },
          });
        }
      });
      contents = { parts };
    }

    const response = await callGeminiWithFallback(ai, {
      contents,
      config: {
        responseMimeType: "application/json",
      },
      preferredModel: 'gemini-flash-latest',
    });

    const parsedQuestions: Question[] = cleanAndParseJson(response.text);
    if (!Array.isArray(parsedQuestions) || parsedQuestions.length === 0) {
      if (accumulated.length === 0) {
        throw new Error("لم يتمكن الذكاء الاصطناعي من إنشاء أسئلة من المحتوى المرفق.");
      }
      break;
    }

    let addedInBatch = 0;
    for (const rawQ of parsedQuestions) {
      if (!rawQ || !rawQ.question) continue;
      const q: Question = isArabicQuiz
        ? {
            ...rawQ,
            question: convertLatinMathVariablesToArabic(rawQ.question),
            answer: convertLatinMathVariablesToArabic(rawQ.answer),
            correction: rawQ.correction ? convertLatinMathVariablesToArabic(rawQ.correction) : '',
            options: Array.isArray(rawQ.options)
              ? rawQ.options.map((opt: string) => convertLatinMathVariablesToArabic(opt))
              : rawQ.options,
          }
        : {
            ...rawQ,
            correction: rawQ.correction || '',
          };

      const normKey = normalizeAnswerText(q.question);
      if (normKey && seenKeys.has(normKey)) {
        continue;
      }
      if (normKey) seenKeys.add(normKey);

      const pageNum = parseInt(q.sourcePage || '', 10);
      const needsImage = Boolean(q.hasDiagram || isImageQuestion(q.question));
      if (needsImage && config.pageImagesMap) {
        const img =
          (pageNum && config.pageImagesMap[pageNum]) ||
          config.pageImagesMap[batchStartPage] ||
          config.pageImagesMap[config.startPage] ||
          Object.values(config.pageImagesMap)[0];
        if (img) {
          q.image = img;
        }
      }

      accumulated.push(q);
      addedInBatch++;
      if (accumulated.length >= totalRequested) break;
    }

    onProgress?.(Math.min(accumulated.length, totalRequested), totalRequested);

    if (addedInBatch === 0) {
      break;
    }
  }

  return sortQuestionsByType(accumulated.slice(0, totalRequested));
}

const QUESTION_TYPE_ORDER: Record<string, number> = {
  [QuestionType.TrueFalse]: 1,
  [QuestionType.MultipleChoice]: 2,
  [QuestionType.Definition]: 3,
  [QuestionType.Term]: 4,
  [QuestionType.Essay]: 5,
};

/**
 * Sorts questions cleanly by type while preserving relative order within each type:
 * True/False -> Multiple Choice -> Definition -> Term -> Essay
 */
export const sortQuestionsByType = (questions: Question[]): Question[] => {
  return [...questions].sort((a, b) => {
    const orderA = QUESTION_TYPE_ORDER[a.type] ?? 99;
    const orderB = QUESTION_TYPE_ORDER[b.type] ?? 99;
    return orderA - orderB;
  });
};
