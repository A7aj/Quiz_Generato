
import React, { useState, useEffect, useRef } from 'react';
import type { Quiz, UserAnswer } from '../types';
import { 
  CheckCircle2, 
  XCircle, 
  Bookmark, 
  RotateCcw, 
  Trophy, 
  Sparkles, 
  BookOpen, 
  Check, 
  Award,
  Loader2,
  Image as ImageIcon,
  Maximize2,
  X
} from 'lucide-react';
import { MathText } from './MathText';
import { isEnglishQuestion, translateQuestionToArabic } from '../services/geminiService';

interface QuizResultsProps {
  quiz: Quiz;
  userAnswers: UserAnswer[];
  onRestart: () => void;
  onRetakeWrong: () => void;
  onSaveResult: (score: number, total: number) => void;
  onSaveQuiz: () => Promise<void>;
}

const QuizResults: React.FC<QuizResultsProps> = ({ 
  quiz, 
  userAnswers, 
  onRestart, 
  onRetakeWrong, 
  onSaveResult, 
  onSaveQuiz 
}) => {
  const [isSaving, setIsSaving] = useState(false);
  const hasSavedRef = useRef(false);
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);

  // Translation state for English questions in results review
  const [translatedQuestions, setTranslatedQuestions] = useState<Record<number, string>>({});
  const [translatingIndex, setTranslatingIndex] = useState<number | null>(null);
  const [showTranslationMap, setShowTranslationMap] = useState<Record<number, boolean>>({});

  const handleToggleTranslation = async (qIndex: number, qText: string) => {
    if (showTranslationMap[qIndex]) {
      setShowTranslationMap(prev => ({ ...prev, [qIndex]: false }));
      return;
    }

    if (translatedQuestions[qIndex]) {
      setShowTranslationMap(prev => ({ ...prev, [qIndex]: true }));
      return;
    }

    setTranslatingIndex(qIndex);
    try {
      const arabicText = await translateQuestionToArabic(qText);
      if (arabicText) {
        setTranslatedQuestions(prev => ({ ...prev, [qIndex]: arabicText }));
        setShowTranslationMap(prev => ({ ...prev, [qIndex]: true }));
      }
    } catch (err) {
      console.error('Translation error:', err);
    } finally {
      setTranslatingIndex(null);
    }
  };

  const calculateScore = () => {
    return userAnswers.reduce((score, answer) => {
      return answer.isCorrect ? score + 1 : score;
    }, 0);
  };

  const score = calculateScore();
  const totalQuestions = quiz.questions.length;
  const wrongCount = totalQuestions - score;
  const percentage = Math.round((score / totalQuestions) * 100);

  useEffect(() => {
    if (!hasSavedRef.current) {
      hasSavedRef.current = true;
      onSaveResult(score, totalQuestions);
    }
  }, [onSaveResult, score, totalQuestions]);

  const handleSaveQuiz = async () => {
    setIsSaving(true);
    await onSaveQuiz();
    setIsSaving(false);
  };

  const isQuizSaved = !!quiz.id;

  const getEvaluation = () => {
    if (percentage >= 90) return { title: 'أداء استثنائي وممتاز!', desc: 'أتقنت المفاهيم بنجاح باهر.', color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' };
    if (percentage >= 75) return { title: 'أداء جيد جداً!', desc: 'لديك استيعاب قوي لمعظم موضوعات الاختبار.', color: 'text-indigo-600', bg: 'bg-indigo-50', border: 'border-indigo-200' };
    if (percentage >= 50) return { title: 'بداية موفقة وجيدة!', desc: 'راجع الإجابات التي لم توفق فيها لتعزيز المعرفة.', color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200' };
    return { title: 'فرصة رائعة للمراجعة والتعلم', desc: 'استفد من تصحيح الأخطاء أدناه وحاول مرة أخرى.', color: 'text-rose-600', bg: 'bg-rose-50', border: 'border-rose-200' };
  };

  const evalInfo = getEvaluation();

  return (
    <div className="p-4 sm:p-8 md:p-10 flex flex-col flex-grow">
      
      {/* Score Showcase Hero */}
      <div className="text-center mb-10 bg-gradient-to-b from-slate-50 to-white p-6 sm:p-10 rounded-3xl border border-slate-200/80 shadow-xs relative overflow-hidden">
         <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-bold bg-white text-indigo-700 border border-indigo-100 shadow-xs mb-4">
            <Trophy className="w-4 h-4 text-amber-500" />
            <span>ملخص النتيجة</span>
         </div>

         <div className="flex flex-col items-center justify-center my-3">
             <div className="relative">
                <span className="text-6xl sm:text-7xl font-extrabold tracking-tight bg-gradient-to-r from-indigo-600 via-blue-600 to-indigo-700 bg-clip-text text-transparent font-sans">
                  {percentage}%
                </span>
             </div>
             
             <h3 className={`text-xl sm:text-2xl font-bold mt-3 ${evalInfo.color}`}>
                {evalInfo.title}
             </h3>
             <p className="text-sm text-slate-500 mt-1 max-w-md">
                {evalInfo.desc}
             </p>
         </div>

         {/* Stat Badges */}
         <div className="grid grid-cols-3 gap-3 max-w-lg mx-auto mt-6 pt-6 border-t border-slate-100">
            <div className="p-3 bg-white rounded-2xl border border-slate-100 shadow-xs">
              <span className="block text-xs font-bold text-slate-400 mb-0.5">مجموع الأسئلة</span>
              <span className="text-lg sm:text-xl font-extrabold text-slate-800">{totalQuestions}</span>
            </div>
            <div className="p-3 bg-emerald-50/50 rounded-2xl border border-emerald-100/70 shadow-xs">
              <span className="block text-xs font-bold text-emerald-600 mb-0.5">إجابات صحيحة</span>
              <span className="text-lg sm:text-xl font-extrabold text-emerald-700">{score}</span>
            </div>
            <div className="p-3 bg-rose-50/50 rounded-2xl border border-rose-100/70 shadow-xs">
              <span className="block text-xs font-bold text-rose-600 mb-0.5">تحتاج مراجعة</span>
              <span className="text-lg sm:text-xl font-extrabold text-rose-700">{wrongCount}</span>
            </div>
         </div>
         
         {/* Top Action Buttons */}
         <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleSaveQuiz}
              disabled={isSaving || isQuizSaved}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition-all duration-150 ${
                isQuizSaved 
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default' 
                  : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 shadow-xs'
              }`}
            >
                {isQuizSaved ? <Check className="w-4 h-4 text-emerald-600" /> : <Bookmark className="w-4 h-4 text-indigo-600" />}
                <span>{isQuizSaved ? 'تم حفظ الاختبار في سجلك' : (isSaving ? 'جاري الحفظ...' : 'حفظ الاختبار للمراجعة')}</span>
            </button>

            <button
              type="button"
              onClick={onRestart}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 shadow-xs transition-all"
            >
              <RotateCcw className="w-4 h-4 text-slate-500" />
              <span>اختبار جديد</span>
            </button>
            {wrongCount > 0 && (
              <button
                type="button"
                onClick={onRetakeWrong}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 shadow-xs transition-all"
              >
                <RotateCcw className="w-4 h-4 text-rose-500" />
                <span>اختبر بالأخطاء</span>
              </button>
            )}
         </div>
      </div>

      {/* Answers Detailed Breakdown */}
      <div className="space-y-4 mb-8">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-indigo-600" />
            <h3 className="text-lg sm:text-xl font-bold text-slate-800">تحليل الأسئلة ومراجعة الإجابات</h3>
          </div>
          <span className="text-xs font-bold text-slate-400">
            {score} من {totalQuestions} صحيحة
          </span>
        </div>

        {quiz.questions.map((question, index) => {
          const userAnswer = userAnswers[index];
          const isCorrect = userAnswer.isCorrect; 

          return (
            <div 
              key={index} 
              className={`p-4 sm:p-6 rounded-2xl border transition-all ${
                isCorrect 
                  ? 'bg-white border-slate-200/80 shadow-xs' 
                  : 'bg-rose-50/20 border-rose-200/70 shadow-xs'
              }`}
            >
              <div className="flex items-start gap-3.5">
                <span className="mt-0.5 flex-shrink-0">
                  {isCorrect ? (
                    <div className="w-7 h-7 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center">
                      <CheckCircle2 className="w-4 h-4" />
                    </div>
                  ) : (
                    <div className="w-7 h-7 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center">
                      <XCircle className="w-4 h-4" />
                    </div>
                  )}
                </span>
                
                <div className="flex-grow space-y-3">
                   <div className="flex flex-wrap items-center justify-between gap-2">
                       <div className="flex flex-wrap items-center gap-2">
                         <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
                           سؤال {index + 1}
                         </span>
                         <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${isCorrect ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                           {isCorrect ? 'إجابة صحيحة' : 'تحتاج مراجعة'}
                         </span>
                       </div>

                       {/* Small T button for English questions */}
                       {isEnglishQuestion(question.question) && (
                         <button
                           type="button"
                           onClick={() => handleToggleTranslation(index, question.question)}
                           disabled={translatingIndex === index}
                           className={`inline-flex items-center justify-center w-6 h-6 rounded-md text-xs font-black transition-all border shadow-2xs select-none ${
                             showTranslationMap[index]
                               ? 'bg-amber-500 text-white border-amber-600 shadow-amber-500/20 ring-1 ring-amber-300'
                               : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-400'
                           }`}
                           title={showTranslationMap[index] ? 'إخفاء ترجمة السؤال' : 'ترجمة السؤال إلى العربية (T)'}
                           aria-label="ترجمة السؤال إلى العربية"
                         >
                           {translatingIndex === index ? (
                             <Loader2 className="w-3 h-3 animate-spin text-amber-600 dark:text-amber-400" />
                           ) : (
                             <span>T</span>
                           )}
                         </button>
                       )}
                   </div>

                   <h4 className="text-base sm:text-lg font-bold text-slate-800 leading-relaxed" dir={isEnglishQuestion(question.question) ? 'ltr' : 'auto'}>
                      <MathText text={question.question} />
                   </h4>

                   {/* Small Translation display in results */}
                   {isEnglishQuestion(question.question) && showTranslationMap[index] && translatedQuestions[index] && (
                     <div 
                       className="p-2.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/90 dark:border-amber-900/60 text-amber-950 dark:text-amber-100 text-xs sm:text-sm font-medium leading-relaxed flex items-start gap-2 animate-in fade-in zoom-in-95 duration-150 text-right"
                       dir="rtl"
                     >
                       <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-200/80 dark:bg-amber-900/80 text-amber-900 dark:text-amber-200 flex-shrink-0 mt-0.5">
                         ترجمة السؤال:
                       </span>
                       <p className="flex-1 font-sans">{translatedQuestions[index]}</p>
                     </div>
                   )}

                   {/* Diagram / Image associated with the question */}
                   {question.image && (
                     <div className="p-2.5 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col items-center">
                       <div className="w-full flex items-center justify-between pb-1.5 px-1 text-xs">
                         <span className="font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1 text-[11px]">
                           <ImageIcon className="w-3.5 h-3.5" />
                           صورة توضيحية للسؤال
                         </span>
                         <button
                           type="button"
                           onClick={() => setZoomedImage(question.image || null)}
                           className="text-[11px] text-slate-500 hover:text-indigo-600 font-bold flex items-center gap-1 transition-colors"
                           title="تكبير الصورة"
                         >
                           <Maximize2 className="w-3 h-3" />
                           <span>تكبير</span>
                         </button>
                       </div>
                       <img
                         src={question.image}
                         alt="صورة السؤال"
                         onClick={() => setZoomedImage(question.image || null)}
                         className="max-h-56 max-w-full object-contain rounded-lg cursor-zoom-in hover:opacity-95 transition-opacity"
                       />
                     </div>
                   )}

                   {/* Answers comparison area */}
                   <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                        {/* User Answer */}
                        <div className={`p-3 rounded-xl border text-sm ${isCorrect ? 'bg-emerald-50/60 border-emerald-200/80 text-emerald-950' : 'bg-rose-50/60 border-rose-200/80 text-rose-950'}`}>
                             <span className="text-xs font-extrabold block text-slate-500 mb-1">
                               {isEnglishQuestion(question.question) ? 'Your Answer:' : 'إجابتك:'}
                             </span>
                             <div className="font-semibold" dir={isEnglishQuestion(question.question) ? 'ltr' : 'auto'}>
                                <MathText text={userAnswer.answer || (isEnglishQuestion(question.question) ? '(No answer provided)' : '(لم يتم تقديم إجابة)')} />
                             </div>
                        </div>

                        {/* Model / Textbook Correct Answer */}
                        {!isCorrect && (
                            <div className="p-3 rounded-xl border bg-emerald-50/80 border-emerald-200 text-emerald-950 text-sm">
                                <div className="flex items-center justify-between mb-1">
                                  <span className="text-xs font-extrabold text-emerald-700">
                                    {isEnglishQuestion(question.question) ? 'Model Answer:' : 'الإجابة النموذجية الصحيحة:'}
                                  </span>
                                  {question.sourcePage && (
                                    <span className="text-xs bg-white px-2 py-0.5 rounded-md text-emerald-700 border border-emerald-200 font-normal">
                                      {isEnglishQuestion(question.question) ? `Page ${question.sourcePage}` : `ص ${question.sourcePage}`}
                                    </span>
                                  )}
                                </div>
                                <div className="font-bold text-slate-900" dir={isEnglishQuestion(question.question) ? 'ltr' : 'auto'}>
                                    <MathText text={question.answer.replace(/\|/g, isEnglishQuestion(question.question) ? ' , ' : ' ، ')} />
                                </div>
                            </div>
                        )}
                   </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer Bottom Action */}
      <div className="mt-4 text-center">
        <button
          type="button"
          onClick={onRestart}
          className="inline-flex items-center gap-2 py-3 px-8 rounded-2xl font-bold text-white bg-gradient-to-r from-indigo-600 via-blue-600 to-indigo-600 hover:from-indigo-500 hover:to-blue-500 shadow-md shadow-indigo-600/20 hover:shadow-lg transition-all duration-200"
        >
          <Sparkles className="w-4 h-4" />
          <span>إنشاء اختبار جديد</span>
        </button>
      </div>

      {/* Lightbox Modal for Zooming Diagram Images */}
      {zoomedImage && (
        <div 
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setZoomedImage(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh] flex flex-col items-center" onClick={e => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setZoomedImage(null)}
              className="absolute -top-12 left-0 sm:left-auto sm:-right-2 w-10 h-10 rounded-full bg-white/20 hover:bg-white/40 text-white flex items-center justify-center transition-colors shadow-lg"
              title="إغلاق"
            >
              <X className="w-6 h-6" />
            </button>
            <img
              src={zoomedImage}
              alt="صورة السؤال مكبرة"
              className="max-h-[85vh] max-w-full object-contain rounded-2xl shadow-2xl bg-white dark:bg-slate-900 p-1"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default QuizResults;
