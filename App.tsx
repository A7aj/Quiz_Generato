import React, { useState, useCallback, useEffect } from 'react';
import { GoogleGenAI } from "@google/genai";
import type { Quiz, QuizConfig, Question, UserAnswer, LessonSummary } from './types';
import { QuestionType } from './types';
import QuizSetup from './components/QuizSetup';
import QuizTaker from './components/QuizTaker';
import QuizResults from './components/QuizResults';
import SavedQuizzes from './components/SavedQuizzes';
import SummaryViewer from './components/SummaryViewer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { 
  saveActiveSession, 
  getActiveSession, 
  updateActiveProgress, 
  flushActiveSessionWrite,
  clearActiveSession, 
  type ActiveQuizSession 
} from './services/quizSessionService';
import { 
  generateGradingPrompt, 
  generateSummaryPrompt, 
  generateExamExtractionPrompt, 
  callGeminiWithFallback, 
  isAnswerDirectlyCorrect,
  convertLatinMathVariablesToArabic,
  cleanAndParseJson,
  recursivelyNormalizeMath,
  generateQuizQuestionsInBatches
} from './services/geminiService';
import * as LocalQuizService from './services/localQuizService';
import { 
  HelpCircle, 
  Sparkles, 
  Award, 
  X, 
  Lightbulb, 
  Sun, 
  Moon, 
  Clock, 
  ChevronLeft, 
  RotateCcw, 
  FileText,
  CheckCircle2,
  ExternalLink,
  Maximize2
} from 'lucide-react';

type AppState = 'setup' | 'generating' | 'quiz' | 'grading' | 'results' | 'savedList' | 'summary';

const App: React.FC = () => {
  const [appState, setAppState] = useState<AppState>('setup');
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [userAnswers, setUserAnswers] = useState<UserAnswer[]>([]);
  const [activeQuestionIndex, setActiveQuestionIndex] = useState(0);
  const [activeTimeLeft, setActiveTimeLeft] = useState<number | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [generatingProgress, setGeneratingProgress] = useState<{ done: number; total: number } | null>(null);
  const [studentName, setStudentName] = useState('');
  const [originalFileName, setOriginalFileName] = useState('');
  const [persistedSetup, setPersistedSetup] = useState<{ file: File, startPage: number, endPage: number } | null>(null);
  const [summaryData, setSummaryData] = useState<LessonSummary[] | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  
  // Persistent session recovery
  const [restorableSession, setRestorableSession] = useState<ActiveQuizSession | null>(null);

  // Check for restorable session on mount
  useEffect(() => {
    try {
      const saved = getActiveSession();
      if (saved && saved.quiz && Array.isArray(saved.quiz.questions) && saved.quiz.questions.length > 0) {
        setRestorableSession(recursivelyNormalizeMath(saved));
      }
    } catch (err) {
      console.warn("Could not retrieve active session:", err);
    }
  }, []);

  // Prevent accidental tab closure/reload while taking quiz & flush pending progress writes
  useEffect(() => {
    if (appState !== 'quiz') return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      flushActiveSessionWrite();
      e.preventDefault();
      e.returnValue = '';
    };
    const handlePageHide = () => {
      flushActiveSessionWrite();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushActiveSessionWrite();
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [appState]);

  // State for Help Modal
  const [showHelp, setShowHelp] = useState(false);

  // Dark / Light Mode State
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('theme');
      if (saved) return saved === 'dark';
    }
    return false;
  });

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [isDarkMode]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleQuizGeneration = useCallback(async (config: QuizConfig, file: File) => {
    setAppState('generating');
    setError(null);
    setGeneratingProgress({ done: 0, total: config.numQuestions });
    setStudentName(config.studentName);
    setOriginalFileName(config.fileName);
    setPersistedSetup({ file, startPage: config.startPage, endPage: config.endPage });
    
    try {
      let ai: any = null;
      if (process.env.API_KEY) {
        try {
          ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        } catch {
          // Fall back to server proxy
        }
      }

      const processedQuestions = await generateQuizQuestionsInBatches({
        ai,
        config,
        onProgress: (done, total) => setGeneratingProgress({ done, total }),
      });

      if (!Array.isArray(processedQuestions) || processedQuestions.length === 0) {
        throw new Error("لم يتمكن الذكاء الاصطناعي من إنشاء أسئلة. يرجى المحاولة مرة أخرى.");
      }

      const newQuiz: Quiz = { 
        questions: processedQuestions, 
        durationMinutes: config.durationMinutes, 
        fileName: config.fileName 
      };
      const initialAns = processedQuestions.map(q => ({ question: q.question, answer: '' }));
      const initialSecs = config.durationMinutes > 0 ? config.durationMinutes * 60 : 0;

      setQuiz(newQuiz);
      setUserAnswers(initialAns);
      setActiveQuestionIndex(0);
      setActiveTimeLeft(initialSecs);

      // Persist active session immediately
      saveActiveSession({
        quiz: newQuiz,
        userAnswers: initialAns,
        currentQuestionIndex: 0,
        timeLeft: initialSecs,
        studentName: config.studentName,
        originalFileName: config.fileName,
      });
      setRestorableSession(null);
      setGeneratingProgress(null);
      setAppState('quiz');

    } catch (e) {
      console.error(e);
      setGeneratingProgress(null);
      let errorMessage = e instanceof Error ? e.message : 'حدث خطأ غير متوقع.';
      if (errorMessage.includes('JSON') || errorMessage.includes('Unterminated') || errorMessage.includes('position')) {
          errorMessage = 'فشل تحليل البيانات لأن النص طويل جداً. يرجى تقليل عدد الأسئلة أو عدد الصفحات المختارة.';
      } else if (errorMessage.includes('NOT_FOUND') || errorMessage.includes('404')) {
          errorMessage = 'النموذج المطلوب غير متاح مؤقتاً. يرجى إعادة المحاولة.';
      } else if (errorMessage.includes('API key') || errorMessage.includes('API_KEY_INVALID')) {
          errorMessage = 'مفتاح API غير صالح أو غير مهيأ بالشكل الصحيح.';
      }
      setError(`فشل في إنشاء الاختبار: ${errorMessage}`);
      setAppState('setup');
    }
  }, []);

  const handleExamExtraction = useCallback(async (images: string[], isMathMode: boolean, file: File) => {
    setAppState('generating');
    setError(null);
    setOriginalFileName(file.name);
    setPersistedSetup(prev => prev ? { ...prev, file } : { file, startPage: 1, endPage: 1 });

    try {
        let ai: any = null;
        if (process.env.API_KEY) {
          try {
            ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
          } catch {
            // Fall back to server proxy
          }
        }
        const { prompt, schema } = generateExamExtractionPrompt(isMathMode);

        const parts: any[] = [{ text: prompt }];
        
        images.forEach(base64Image => {
            parts.push({
                inlineData: {
                    mimeType: 'image/jpeg',
                    data: base64Image
                }
            });
        });

        const response = await callGeminiWithFallback(ai, {
            contents: { parts: parts },
            config: {
                responseMimeType: "application/json",
            },
        });

        const extractedQuestions: Question[] = cleanAndParseJson(response.text);

        if (!Array.isArray(extractedQuestions) || extractedQuestions.length === 0) {
            throw new Error("لم يتمكن الذكاء الاصطناعي من قراءة الأسئلة من الصور.");
        }

        const sanitizedExtractedQuestions: Question[] = extractedQuestions.map(q => ({
          ...q,
          question: convertLatinMathVariablesToArabic(q.question),
          answer: convertLatinMathVariablesToArabic(q.answer),
          options: Array.isArray(q.options) ? q.options.map((opt: string) => convertLatinMathVariablesToArabic(opt)) : q.options,
        }));

        const newQuiz: Quiz = { questions: sanitizedExtractedQuestions, durationMinutes: 0, fileName: file.name };
        const initialAns = sanitizedExtractedQuestions.map(q => ({ question: q.question, answer: '' }));

        setQuiz(newQuiz);
        setUserAnswers(initialAns);
        setActiveQuestionIndex(0);
        setActiveTimeLeft(0);

        saveActiveSession({
          quiz: newQuiz,
          userAnswers: initialAns,
          currentQuestionIndex: 0,
          timeLeft: 0,
          studentName: '',
          originalFileName: file.name,
        });
        setRestorableSession(null);
        setAppState('quiz');

    } catch (e) {
        console.error(e);
        setError("فشل في استخراج الاختبار. حاول تقليل عدد الصفحات أو إعادة المحاولة.");
        setAppState('setup');
    }
  }, []);

  const handleSummaryGeneration = useCallback(async (content: string, includeExamples: boolean, file: File, startPage: number, endPage: number, pageImagesMap?: Record<number, string>) => {
    setAppState('generating');
    setError(null);
    setPersistedSetup({ file, startPage, endPage });

    try {
      let ai: any = null;
      if (process.env.API_KEY) {
        try {
          ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        } catch {
          // Fall back to server proxy
        }
      }
      const { prompt, schema } = generateSummaryPrompt(content, includeExamples, file?.name);

      let contents: any = prompt;
      const isScanned = content?.includes('مستند مسح ضوئي مصور');
      if (isScanned && pageImagesMap && Object.keys(pageImagesMap).length > 0) {
        const parts: any[] = [{ text: prompt }];
        Object.entries(pageImagesMap).forEach(([pageNumStr, imgUrl]) => {
          const base64Data = typeof imgUrl === 'string' && imgUrl.includes(',') ? imgUrl.split(',')[1] : imgUrl;
          if (base64Data) {
            parts.push({
              inlineData: {
                mimeType: 'image/jpeg',
                data: base64Data
              }
            });
          }
        });
        contents = { parts };
      }

      const response = await callGeminiWithFallback(ai, {
        contents,
        config: {
          responseMimeType: "application/json",
          temperature: 0.3,
          maxOutputTokens: 8192,
        },
      });

      const summaries: LessonSummary[] = cleanAndParseJson(response.text);

      if (!Array.isArray(summaries) || summaries.length === 0) {
          throw new Error("لم يتمكن الذكاء الاصطناعي من تلخيص المحتوى.");
      }

      setSummaryData(summaries);
      setAppState('summary');

    } catch (e) {
      console.error(e);
      let errorMessage = e instanceof Error ? e.message : 'حدث خطأ غير متوقع أثناء التلخيص.';
      if (errorMessage.includes('JSON') || errorMessage.includes('Unterminated') || errorMessage.includes('position')) {
          errorMessage = 'النص المُلخص طويل جداً وتجاوز الحدود. يرجى محاولة تحديد عدد أقل من الصفحات للتلخيص.';
      } else if (errorMessage.includes('NOT_FOUND') || errorMessage.includes('404')) {
          errorMessage = 'النموذج المطلوب غير متاح مؤقتاً. يرجى إعادة المحاولة.';
      }
      setError(`فشل في التلخيص: ${errorMessage}`);
      setAppState('setup');
    }
  }, []);

  const handleStartSavedQuiz = (savedQuiz: Quiz, name: string) => {
      const cleanQuiz = recursivelyNormalizeMath(savedQuiz);
      setQuiz(cleanQuiz);
      const initialAns = cleanQuiz.questions.map(q => ({ question: q.question, answer: '' }));
      const initialSecs = cleanQuiz.durationMinutes > 0 ? cleanQuiz.durationMinutes * 60 : 0;
      setUserAnswers(initialAns);
      setActiveQuestionIndex(0);
      setActiveTimeLeft(initialSecs);
      setStudentName(name);
      setOriginalFileName(cleanQuiz.fileName || 'اختبار محفوظ');

      saveActiveSession({
        quiz: cleanQuiz,
        userAnswers: initialAns,
        currentQuestionIndex: 0,
        timeLeft: initialSecs,
        studentName: name,
        originalFileName: cleanQuiz.fileName || 'اختبار محفوظ',
      });
      setRestorableSession(null);
      setAppState('quiz');
  };

  // Progress update from QuizTaker (writes to cached session without re-rendering root App)
  const handleProgressUpdate = useCallback((answers: UserAnswer[], currentIndex: number, timeLeft: number) => {
    updateActiveProgress(answers, currentIndex, timeLeft);
  }, []);

  // Safe Exit and Pause
  const handleExitAndSave = useCallback(() => {
    flushActiveSessionWrite();
    const saved = getActiveSession();
    if (saved) {
      setUserAnswers(saved.userAnswers);
      setActiveQuestionIndex(saved.currentQuestionIndex || 0);
      setActiveTimeLeft(saved.timeLeft);
      setRestorableSession(recursivelyNormalizeMath(saved));
    }
    showToast('تم حفظ تقدمك بنجاح. يمكنك استئناف الاختبار في أي وقت.');
    setAppState('setup');
  }, []);

  // Resume saved session
  const handleResumeSavedSession = () => {
    if (!restorableSession) return;
    const cleanSession = recursivelyNormalizeMath(restorableSession);
    setQuiz(cleanSession.quiz);
    setUserAnswers(cleanSession.userAnswers);
    setActiveQuestionIndex(cleanSession.currentQuestionIndex || 0);
    setActiveTimeLeft(cleanSession.timeLeft);
    setStudentName(cleanSession.studentName || '');
    setOriginalFileName(cleanSession.originalFileName || '');
    setRestorableSession(null);
    setAppState('quiz');
  };

  // Discard saved session
  const handleDiscardSavedSession = () => {
    clearActiveSession();
    setRestorableSession(null);
  };

  const handleQuizSubmit = async (answers: UserAnswer[]) => {
    if (!quiz) return;
    setUserAnswers(answers);
    
    // Clear active ongoing session once submitted
    clearActiveSession();
    setRestorableSession(null);
    
    // Step 1: Pre-grade all answers using deterministic Arabic/English normalization and direct comparison.
    // If the student answer directly matches the model answer (or any valid pipe alternative, e.g. "المادة الوراثية"),
    // it is IMMEDIATELY marked correct (isCorrect = true), with zero chance of false-negatives or AI hallucinations.
    const evaluatedAnswers: UserAnswer[] = answers.map((ans, index) => {
      const question = quiz.questions[index];
      const directlyCorrect = isAnswerDirectlyCorrect(ans.answer, question.answer, question.options);
      return {
        ...ans,
        isCorrect: directlyCorrect ? true : undefined,
      };
    });

    // Step 2: Identify open-ended questions (Definition, Term, Essay) that:
    // - Have NOT already been proven correct by direct match
    // - AND the student actually typed an answer (non-empty)
    const openEndedTypes = [QuestionType.Definition, QuestionType.Term, QuestionType.Essay];
    const essayQuestionsToGrade = quiz.questions
      .map((q, index) => ({ q, index }))
      .filter(({ q, index }) => {
        const studentText = (answers[index]?.answer || '').trim();
        const isOpenEnded = openEndedTypes.includes(q.type);
        const alreadyMatched = evaluatedAnswers[index]?.isCorrect === true;
        return isOpenEnded && !alreadyMatched && studentText.length > 0;
      })
      .map(({ q, index }) => ({
        index,
        question: q.question,
        correctAnswer: q.answer,
        userAnswer: answers[index]?.answer || '',
      }));

    if (essayQuestionsToGrade.length > 0) {
      setAppState('grading');
      try {
        const ai = process.env.API_KEY ? new GoogleGenAI({ apiKey: process.env.API_KEY }) : null;
        const { prompt, schema } = generateGradingPrompt(essayQuestionsToGrade);

        const response = await callGeminiWithFallback(ai, {
          contents: prompt,
          config: {
            responseMimeType: "application/json",
          },
        });
        
        const gradingResults: { index: number, isCorrect: boolean }[] = cleanAndParseJson(response.text);
        
        if (Array.isArray(gradingResults)) {
          gradingResults.forEach((result, rIdx) => {
            let targetIndex = result.index;
            // Guard against AI re-indexing from 0 or 1 instead of preserving original quiz question index
            const isOriginalIndex = essayQuestionsToGrade.some(item => item.index === targetIndex);
            if (!isOriginalIndex) {
              if (essayQuestionsToGrade[targetIndex]) {
                targetIndex = essayQuestionsToGrade[targetIndex].index;
              } else if (essayQuestionsToGrade[rIdx]) {
                targetIndex = essayQuestionsToGrade[rIdx].index;
              }
            }

            if (evaluatedAnswers[targetIndex] && evaluatedAnswers[targetIndex].isCorrect !== true) {
              evaluatedAnswers[targetIndex].isCorrect = Boolean(result.isCorrect);
            }
          });
        }
      } catch (e) {
        console.error("Error during AI grading:", e);
      }
    }

    // Step 3: Final deterministic safety net pass.
    // Guarantees:
    // 1. If student answer matches model answer directly -> ALWAYS TRUE.
    // 2. If AI graded it -> use AI result.
    // 3. Otherwise -> check direct correctness.
    const finalAnswers = evaluatedAnswers.map((ans, index) => {
      const question = quiz.questions[index];
      const directlyCorrect = isAnswerDirectlyCorrect(ans.answer, question.answer, question.options);
      if (directlyCorrect) {
        return { ...ans, isCorrect: true };
      }
      return {
        ...ans,
        isCorrect: ans.isCorrect !== undefined ? ans.isCorrect : false,
      };
    });

    setUserAnswers(finalAnswers);
    setAppState('results');
  };

  const handleRestart = () => {
    clearActiveSession();
    setRestorableSession(null);
    setQuiz(null);
    setUserAnswers([]);
    setError(null);
    setStudentName('');
    setOriginalFileName('');
    setSummaryData(null);
    setAppState('setup');
  };

  const handleRetakeWrong = useCallback(() => {
    if (!quiz || userAnswers.length === 0) return;
    
    const wrongQuestions = quiz.questions.filter((_, index) => !userAnswers[index].isCorrect);
    if (wrongQuestions.length === 0) return;

    const retakeQuiz: Quiz = { ...quiz, questions: wrongQuestions, id: undefined };
    const initialAns = wrongQuestions.map(q => ({ question: q.question, answer: '' }));

    setQuiz(retakeQuiz);
    setUserAnswers(initialAns);
    setActiveQuestionIndex(0);
    setActiveTimeLeft(retakeQuiz.durationMinutes > 0 ? retakeQuiz.durationMinutes * 60 : 0);
    
    saveActiveSession({
      quiz: retakeQuiz,
      userAnswers: initialAns,
      currentQuestionIndex: 0,
      timeLeft: retakeQuiz.durationMinutes > 0 ? retakeQuiz.durationMinutes * 60 : 0,
      studentName,
      originalFileName,
    });
    setAppState('quiz');
  }, [quiz, userAnswers, studentName, originalFileName]);
  
  const handleSaveResult = useCallback((score: number, total: number) => {
      try {
          const nameToSave = studentName.trim() || 'طالب';
          LocalQuizService.saveResult(nameToSave, score, total, originalFileName);
          showToast('تم حفظ نتيجة الاختبار محلياً بنجاح!');
      } catch (e) {
          console.error("Failed to save result locally:", e);
          setError("فشل في حفظ النتيجة محلياً.");
      }
  }, [studentName, originalFileName]);

  const handleSaveQuiz = useCallback(async () => {
    if (!quiz) return;
    try {
        const newQuizId = LocalQuizService.saveQuiz(quiz);
        setQuiz(prev => prev ? { ...prev, id: newQuizId } : null);
        showToast('تم حفظ الاختبار بنجاح في متصفحك!');
    } catch (e) {
        console.error("Failed to save quiz locally:", e);
        setError("فشل في حفظ الاختبار محلياً.");
    }
  }, [quiz]);

  const renderContent = () => {
    switch (appState) {
      case 'generating':
        return (
          <div className="flex flex-col items-center justify-center text-center h-full min-h-[440px] p-8">
            <div className="relative flex items-center justify-center mb-6">
              <div className="w-20 h-20 rounded-full border-4 border-indigo-100 dark:border-indigo-950 border-t-indigo-600 animate-spin"></div>
              <div className="absolute w-12 h-12 rounded-full bg-indigo-50 dark:bg-indigo-900/50 flex items-center justify-center text-indigo-600 dark:text-indigo-300">
                <Sparkles className="w-6 h-6 animate-pulse" />
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-900 mb-3">
              <span className="w-2 h-2 rounded-full bg-indigo-500 animate-ping"></span>
              معالجة فائقة الذكاء
            </span>
            <h2 className="text-2xl font-extrabold text-slate-800 dark:text-slate-100 tracking-tight">جاري صياغة المحتوى الذكي...</h2>
            <p className="mt-2 text-slate-500 dark:text-slate-400 max-w-sm text-sm leading-relaxed">
              يقوم الذكاء الاصطناعي باستخراج المفاهيم العلمية وتحويلها إلى أسئلة دقيقة واختبارات تفاعلية.
            </p>
            {generatingProgress && generatingProgress.total > 20 && (
              <div className="mt-4 px-4 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                تم تجهيز {generatingProgress.done} من أصل {generatingProgress.total} سؤالاً...
              </div>
            )}
          </div>
        );
      case 'grading':
        return (
          <div className="flex flex-col items-center justify-center text-center h-full min-h-[440px] p-8">
            <div className="relative flex items-center justify-center mb-6">
              <div className="w-20 h-20 rounded-full border-4 border-emerald-100 dark:border-emerald-950 border-t-emerald-600 animate-spin"></div>
              <div className="absolute w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-900/50 flex items-center justify-center text-emerald-600 dark:text-emerald-300">
                <Award className="w-6 h-6 animate-bounce" />
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-100 dark:border-emerald-900 mb-3">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>
              تصحيح فوري وتحليل منطقي
            </span>
            <h2 className="text-2xl font-extrabold text-slate-800 dark:text-slate-100 tracking-tight">جاري تقييم إجاباتك ووضع الدرجات...</h2>
            <p className="mt-2 text-slate-500 dark:text-slate-400 max-w-sm text-sm leading-relaxed">
              يقوم المعلم الذكي بمراجعة كل إجابة وتقديم شروحات تعليمية دقيقة ومفصلة.
            </p>
          </div>
        );
      case 'quiz':
        if (quiz) {
          return (
            <ErrorBoundary 
              fallbackTitle="حدث تنبيه أثناء عرض الاختبار" 
              onReset={() => {
                flushActiveSessionWrite();
                const saved = getActiveSession();
                if (saved) setRestorableSession(saved);
                setAppState('setup');
              }}
            >
              <QuizTaker 
                quiz={quiz} 
                initialAnswers={userAnswers}
                initialQuestionIndex={activeQuestionIndex}
                initialTimeLeft={activeTimeLeft}
                onSubmit={handleQuizSubmit} 
                onProgressUpdate={handleProgressUpdate}
                onExitAndSave={handleExitAndSave}
              />
            </ErrorBoundary>
          );
        }
        return null;
      case 'results':
        if (quiz && userAnswers.length > 0) {
          return (
            <ErrorBoundary fallbackTitle="حدث تنبيه أثناء عرض النتيجة" onReset={handleRestart}>
              <QuizResults 
                quiz={quiz} 
                userAnswers={userAnswers} 
                onRestart={handleRestart} 
                onRetakeWrong={handleRetakeWrong} 
                onSaveResult={handleSaveResult} 
                onSaveQuiz={handleSaveQuiz} 
              />
            </ErrorBoundary>
          );
        }
        return null;
      case 'savedList':
          return <SavedQuizzes onStartQuiz={handleStartSavedQuiz} onBack={handleRestart} />;
      case 'summary':
          if (summaryData) {
            return <SummaryViewer summaryData={summaryData} onBack={handleRestart} />;
          }
          return null;
      case 'setup':
      default:
        return (
          <div className="flex flex-col">
            {/* Active Quiz Recovery Banner */}
            {restorableSession && (
              <div className="m-4 sm:m-6 p-4 sm:p-5 rounded-2xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-950 dark:text-amber-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm animate-in fade-in duration-200">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center flex-shrink-0 mt-0.5">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-sm sm:text-base flex items-center gap-2">
                      <span>استئناف الاختبار المحفوظ تلقائياً</span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-200/80 dark:bg-amber-900/60 font-semibold">قيد الحل</span>
                    </h4>
                    <p className="text-xs sm:text-sm text-amber-800 dark:text-amber-200 mt-1">
                      لديك اختبار لم ينتهِ: <span className="font-bold">{restorableSession.originalFileName || 'اختبار سابق'}</span> (وصلت إلى السؤال {restorableSession.currentQuestionIndex + 1} من أصل {restorableSession.quiz.questions.length})
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={handleResumeSavedSession}
                    className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs sm:text-sm rounded-xl shadow-xs transition flex items-center gap-1.5"
                  >
                    <span>متابعة الحل الآن</span>
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleDiscardSavedSession}
                    className="px-3 py-2 bg-white/80 dark:bg-slate-800 hover:bg-white text-slate-600 dark:text-slate-300 font-semibold text-xs rounded-xl border border-amber-200 dark:border-slate-700 transition"
                  >
                    تجاهل وبدء جديد
                  </button>
                </div>
              </div>
            )}

            <QuizSetup 
              onGenerateQuiz={handleQuizGeneration} 
              onGenerateSummary={handleSummaryGeneration}
              onExtractExam={handleExamExtraction}
              error={error} 
              onShowSavedQuizzes={() => setAppState('savedList')}
              persistedFile={persistedSetup?.file}
              persistedStartPage={persistedSetup?.startPage}
              persistedEndPage={persistedSetup?.endPage}
            />
          </div>
        );
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 relative flex flex-col justify-between p-3 sm:p-6 md:p-8 font-sans antialiased text-slate-800 dark:text-slate-100 transition-colors duration-200">
      
      {/* Ambient background decoration */}
      <div className="fixed inset-0 pointer-events-none -z-10 bg-[radial-gradient(ellipse_80%_60%_at_50%_-15%,rgba(99,102,241,0.12),rgba(255,255,255,0))] dark:bg-[radial-gradient(ellipse_80%_60%_at_50%_-15%,rgba(99,102,241,0.25),rgba(0,0,0,0))]"></div>
      <div className="fixed top-0 left-1/4 w-96 h-96 bg-blue-100/40 dark:bg-indigo-900/20 rounded-full blur-3xl pointer-events-none -z-10"></div>
      <div className="fixed top-20 right-1/4 w-80 h-80 bg-teal-100/40 dark:bg-teal-900/15 rounded-full blur-3xl pointer-events-none -z-10"></div>

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed top-6 right-1/2 translate-x-1/2 z-[110] bg-slate-900/95 dark:bg-white/95 text-white dark:text-slate-900 text-xs sm:text-sm font-bold px-5 py-2.5 rounded-2xl shadow-xl flex items-center gap-2 border border-slate-700/50 backdrop-blur-md animate-in fade-in slide-in-from-top-4">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 dark:text-emerald-600 flex-shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Floating Action Controls */}
      <div className="w-full max-w-5xl mx-auto flex items-center justify-between py-2 mb-4">
        <div className="flex items-center gap-2">
          {/* Help Button */}
          <button
            onClick={() => setShowHelp(true)}
            className="group flex items-center gap-2 px-3.5 py-1.5 bg-white/90 dark:bg-slate-900/90 hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 hover:text-amber-600 dark:hover:text-amber-400 rounded-full border border-slate-200/80 dark:border-slate-800 shadow-xs hover:shadow transition-all duration-200 text-xs font-semibold backdrop-blur-md"
            title="دليل الاستخدام والإرشادات"
          >
            <span className="w-6 h-6 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center group-hover:bg-amber-500 group-hover:text-white transition-colors">
              <HelpCircle className="w-3.5 h-3.5" />
            </span>
            <span>دليل الاستخدام</span>
          </button>

          {/* Full Screen Icon Button */}
          <a
            href={typeof window !== 'undefined' ? window.location.href : 'https://ais-dev-dqze7ftkvsu5vfrxjxktmv-29901859579.europe-west1.run.app'}
            target="_blank"
            rel="noopener noreferrer"
            className="w-9 h-9 flex items-center justify-center bg-white/90 dark:bg-slate-900/90 hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-400 rounded-full border border-slate-200/80 dark:border-slate-800 shadow-xs hover:shadow transition-all duration-200 backdrop-blur-md"
            title="ملء الشاشة"
            aria-label="ملء الشاشة"
          >
            <Maximize2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </a>
        </div>

        {/* Theme Toggle Button */}
        <button
          type="button"
          onClick={() => setIsDarkMode(prev => !prev)}
          className="w-9 h-9 flex items-center justify-center bg-white/90 dark:bg-slate-900/90 hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-full border border-slate-200/80 dark:border-slate-800 shadow-xs hover:shadow transition-all duration-200 backdrop-blur-md focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          aria-label={isDarkMode ? "التبديل إلى الوضع النهاري" : "التبديل إلى الوضع الليلي"}
          title={isDarkMode ? "الوضع النهاري" : "الوضع الليلي"}
        >
          {isDarkMode ? (
            <Sun className="w-4 h-4 text-amber-400 hover:rotate-90 transition-transform duration-300" />
          ) : (
            <Moon className="w-4 h-4 text-indigo-600 hover:-rotate-12 transition-transform duration-300" />
          )}
        </button>
      </div>

      {/* Help Modal */}
      {showHelp && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm transition-opacity">
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-100 dark:border-slate-800 animate-fade-in-scale">
            <div className="bg-gradient-to-r from-indigo-600 to-violet-600 p-5 text-white flex justify-between items-center">
               <div className="flex items-center gap-3">
                 <div className="w-10 h-10 rounded-2xl bg-white/10 flex items-center justify-center backdrop-blur-md border border-white/20">
                   <Lightbulb className="w-5 h-5 text-amber-300" />
                 </div>
                 <div>
                   <h3 className="text-lg font-bold">دليل صانع الاختبارات والملخصات</h3>
                   <p className="text-xs text-indigo-100">كل ما تحتاج لمعرفته لتحقيق أقصى استفادة</p>
                 </div>
               </div>
               <button 
                 onClick={() => setShowHelp(false)} 
                 className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors"
               >
                 <X className="w-4 h-4" />
               </button>
            </div>
            
            <div className="p-6 overflow-y-auto max-h-[75vh] text-right space-y-4">
               {/* Section for Student */}
               <div className="bg-indigo-50/70 dark:bg-indigo-950/40 rounded-2xl p-4 border border-indigo-100/80 dark:border-indigo-900/40">
                  <div className="flex items-center gap-2 mb-2 text-indigo-900 dark:text-indigo-200 font-bold">
                    <span className="text-lg">🎯</span>
                    <h4>أهلاً بك يا بطل المستقبل!</h4>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-xs sm:text-sm">
                    تطبيقك الذكي المخصص لتحويل مذاكرتك إلى تجربة ممتعة وفعّالة:
                  </p>
                  <ul className="list-disc list-inside mt-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300 space-y-1">
                     <li>مراجعة الدروس واختبار مدى استيعابك بأسلوب تفاعلي.</li>
                     <li>كشف وحل معادلات الرياضيات والرموز العلمية تلقائياً دون تشويه للكسور.</li>
                     <li>حفظ تلقائي للحل مع إمكانية استئناف الاختبار حتى عند إغلاق المتصفح أو انقطاع الاتصال.</li>
                     <li>الحصول على شروحات فورية من "المعلم الذكي" لكل خطأ.</li>
                  </ul>
               </div>

               {/* Section for Parent & Teacher */}
               <div className="bg-emerald-50/70 dark:bg-emerald-950/40 rounded-2xl p-4 border border-emerald-100/80 dark:border-emerald-900/40">
                  <div className="flex items-center gap-2 mb-2 text-emerald-900 dark:text-emerald-200 font-bold">
                    <span className="text-lg">👨‍🏫</span>
                    <h4>عزيزي المعلم / ولي الأمر</h4>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-xs sm:text-sm">
                    خطوات سريعة لإعداد أفضل تجربة تعليمية لأبنائك وطلابك:
                  </p>
                  <ol className="list-decimal list-inside mt-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300 space-y-1.5">
                     <li><strong className="text-slate-800 dark:text-slate-100">ارفع الكتاب:</strong> اختر أو اسحب ملف الـ PDF.</li>
                     <li><strong className="text-slate-800 dark:text-slate-100">حدد الصفحات:</strong> حدد مجال الصفحات بدقة وسهولة.</li>
                     <li><strong className="text-slate-800 dark:text-slate-100">أنشئ الاختبار:</strong> اختر أنواع الأسئلة أو اتركها على الوضع التلقائي الذكي.</li>
                     <li><strong className="text-slate-800 dark:text-slate-100">التلخيص الذكي:</strong> انقر زر التلخيص للحصول على ملخص منظم مع أمثلة.</li>
                     <li><strong className="text-slate-800 dark:text-slate-100">رقمنة اختبار محلول:</strong> حوّل أي نموذج ورقي محلول إلى اختبار رقمي تفاعلي.</li>
                  </ol>
               </div>
               
               <div className="text-center pt-2">
                 <button 
                   onClick={() => setShowHelp(false)} 
                   className="w-full py-2.5 px-4 bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-700 text-white rounded-xl transition text-sm font-bold shadow-xs"
                 >
                   فهمت، لنبدأ الآن!
                 </button>
               </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className={`container mx-auto w-full flex-grow flex flex-col justify-center ${appState === 'summary' ? 'max-w-6xl' : 'max-w-4xl'}`}>
        
        {/* Modern Header */}
        <header className="text-center mb-6 sm:mb-8 pt-2">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 shadow-xs mb-3 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <span className="w-2 h-2 rounded-full bg-gradient-to-r from-indigo-500 to-teal-400 animate-pulse"></span>
            منصة المذاكرة التفاعلية بالذكاء الاصطناعي
          </div>
          
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
            صانع الاختبارات <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 via-blue-600 to-teal-500">الذكي</span>
          </h1>
          <p className="mt-2.5 text-sm sm:text-base text-slate-500 dark:text-slate-400 max-w-xl mx-auto leading-relaxed">
            حوّل مناهجك وكتبك الدراسية إلى اختبارات تفاعلية، ملخصات مركزة، وتجارب تعليمية متكاملة
          </p>
        </header>

        {/* Main Content Card */}
        <main className="bg-white dark:bg-slate-900 rounded-3xl shadow-xl shadow-slate-200/50 dark:shadow-black/50 border border-slate-200/80 dark:border-slate-800 w-full min-h-[520px] flex flex-col overflow-hidden transition-colors duration-200">
          {renderContent()}
        </main>

        {/* Refined Footer */}
        <footer className="text-center py-6 text-slate-400 dark:text-slate-500 text-xs">
          <a 
            href="https://wa.me/97471129145" 
            target="_blank" 
            rel="noopener noreferrer"
            className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors inline-flex items-center gap-1 font-medium"
          >
            <span>برمجة وتصميم م. عبدالله الحاج</span>
          </a>
        </footer>
      </div>
    </div>
  );
};

export default App;
