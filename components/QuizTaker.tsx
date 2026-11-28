import React, { useState, useEffect, useRef, useMemo, useCallback, memo } from 'react';
import type { Quiz, UserAnswer, Question } from '../types';
import { QuestionType, questionTypeLabels } from '../types';
import { 
  ChevronLeft, 
  ChevronRight, 
  Clock, 
  CheckCircle2, 
  XCircle, 
  Check, 
  Sparkles,
  Send,
  Save,
  AlertCircle,
  LayoutGrid,
  X,
  Loader2,
  Image as ImageIcon,
  Maximize2
} from 'lucide-react';
import { MathText } from './MathText';
import { VoiceInputButton } from './VoiceInputButton';
import { isEnglishQuestion, translateQuestionToArabic } from '../services/geminiService';

interface QuizTakerProps {
  quiz: Quiz;
  initialAnswers?: UserAnswer[];
  initialQuestionIndex?: number;
  initialTimeLeft?: number;
  onSubmit: (answers: UserAnswer[]) => void;
  onProgressUpdate?: (answers: UserAnswer[], currentIndex: number, timeLeft: number) => void;
  onExitAndSave?: () => void;
}

const optionLetters = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];

const formatTime = (seconds: number) => {
  const minutes = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};

interface QuizTimerBadgeProps {
  durationMinutes: number;
  initialTimeLeft?: number;
  timeLeftRef: React.MutableRefObject<number>;
  onAlert: (message: string) => void;
  onTimeUp: () => void;
  onPeriodicSync: (remaining: number) => void;
}

const QuizTimerBadge: React.FC<QuizTimerBadgeProps> = memo(({
  durationMinutes,
  initialTimeLeft,
  timeLeftRef,
  onAlert,
  onTimeUp,
  onPeriodicSync,
}) => {
  const [secondsLeft, setSecondsLeft] = useState<number>(() => {
    if (typeof initialTimeLeft === 'number' && initialTimeLeft > 0) {
      return initialTimeLeft;
    }
    return durationMinutes > 0 ? durationMinutes * 60 : 0;
  });

  const timeMarkers = useMemo(() => {
    const totalSeconds = durationMinutes * 60;
    return {
      half: Math.floor(totalSeconds / 2),
      quarter: Math.floor(totalSeconds / 4),
      oneMinute: 60,
    };
  }, [durationMinutes]);

  const alertedRef = useRef<{ half?: boolean; quarter?: boolean; oneMin?: boolean }>({});
  const onAlertRef = useRef(onAlert);
  const onTimeUpRef = useRef(onTimeUp);
  const onPeriodicSyncRef = useRef(onPeriodicSync);
  useEffect(() => { onAlertRef.current = onAlert; }, [onAlert]);
  useEffect(() => { onTimeUpRef.current = onTimeUp; }, [onTimeUp]);
  useEffect(() => { onPeriodicSyncRef.current = onPeriodicSync; }, [onPeriodicSync]);

  useEffect(() => {
    if (durationMinutes <= 0) return;

    const startSeconds = timeLeftRef.current > 0 ? timeLeftRef.current : durationMinutes * 60;
    const targetEndTime = Date.now() + startSeconds * 1000;
    let tickCount = 0;

    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.round((targetEndTime - Date.now()) / 1000));
      timeLeftRef.current = remaining;
      setSecondsLeft(remaining);

      if (remaining === timeMarkers.half && timeMarkers.half > 0 && !alertedRef.current.half) {
        alertedRef.current.half = true;
        onAlertRef.current('لقد مضى نصف وقت الاختبار!');
      } else if (remaining === timeMarkers.quarter && timeMarkers.quarter > 0 && !alertedRef.current.quarter) {
        alertedRef.current.quarter = true;
        onAlertRef.current('تنبيه: تبقى ربع الوقت المحدد!');
      } else if (remaining === timeMarkers.oneMinute && durationMinutes > 1 && !alertedRef.current.oneMin) {
        alertedRef.current.oneMin = true;
        onAlertRef.current('تنبيه: تبقى دقيقة واحدة فقط!');
      }

      tickCount++;
      if (tickCount % 15 === 0) {
        onPeriodicSyncRef.current(remaining);
      }

      if (remaining <= 0) {
        clearInterval(timer);
        onTimeUpRef.current();
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [durationMinutes, timeMarkers, timeLeftRef]);

  if (durationMinutes <= 0) return null;

  const isLowTime = secondsLeft <= timeMarkers.quarter;

  return (
    <div className={`flex items-center gap-2 px-3.5 py-1.5 rounded-2xl border transition-colors ${isLowTime ? 'bg-rose-50 border-rose-200 text-rose-700 animate-pulse' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
      <Clock className={`w-4 h-4 ${isLowTime ? 'text-rose-600' : 'text-indigo-600'}`} />
      <span className="font-mono text-base sm:text-lg font-extrabold tracking-wider" dir="ltr">
        {formatTime(secondsLeft)}
      </span>
    </div>
  );
});
QuizTimerBadge.displayName = 'QuizTimerBadge';

const QuizTaker: React.FC<QuizTakerProps> = ({ 
  quiz, 
  initialAnswers,
  initialQuestionIndex = 0,
  initialTimeLeft,
  onSubmit,
  onProgressUpdate,
  onExitAndSave
}) => {
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(initialQuestionIndex);
  const [answers, setAnswers] = useState<UserAnswer[]>(() => {
    if (initialAnswers && initialAnswers.length === quiz.questions.length) {
      return initialAnswers;
    }
    return quiz.questions.map(q => ({ question: q.question, answer: '' }));
  });

  const timeLeftRef = useRef<number>(
    typeof initialTimeLeft === 'number' && initialTimeLeft > 0
      ? initialTimeLeft
      : (quiz.durationMinutes > 0 ? quiz.durationMinutes * 60 : 0)
  );

  const [alertMessage, setAlertMessage] = useState<string | null>(null);
  const [isTimeUp, setIsTimeUp] = useState(false);
  const [showQuestionMap, setShowQuestionMap] = useState(false);
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);

  // Translation state for English questions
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

  const answeredCount = useMemo(() => {
    return answers.filter(a => a.answer && a.answer.trim().length > 0).length;
  }, [answers]);

  const onSubmitRef = useRef(onSubmit);
  useEffect(() => { onSubmitRef.current = onSubmit; }, [onSubmit]);

  const answersRef = useRef(answers);
  useEffect(() => { answersRef.current = answers; }, [answers]);

  const currentQuestionIndexRef = useRef(currentQuestionIndex);
  useEffect(() => { currentQuestionIndexRef.current = currentQuestionIndex; }, [currentQuestionIndex]);

  const onProgressUpdateRef = useRef(onProgressUpdate);
  useEffect(() => { onProgressUpdateRef.current = onProgressUpdate; }, [onProgressUpdate]);

  // Sync progress only on answer or question change (not on every 1-second timer tick)
  useEffect(() => {
    onProgressUpdateRef.current?.(answers, currentQuestionIndex, timeLeftRef.current);
  }, [answers, currentQuestionIndex]);

  const alertTimeoutRef = useRef<number | undefined>(undefined);
  const handleTimerAlert = useCallback((message: string) => {
    setAlertMessage(message);
    if (alertTimeoutRef.current) clearTimeout(alertTimeoutRef.current);
    alertTimeoutRef.current = window.setTimeout(() => setAlertMessage(null), 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (alertTimeoutRef.current) clearTimeout(alertTimeoutRef.current);
    };
  }, []);

  const handleTimerTimeUp = useCallback(() => {
    setIsTimeUp(true);
    setTimeout(() => {
      onSubmitRef.current(answersRef.current);
    }, 2500);
  }, []);

  const handlePeriodicTimerSync = useCallback((remaining: number) => {
    onProgressUpdateRef.current?.(answersRef.current, currentQuestionIndexRef.current, remaining);
  }, []);

  const handleAnswerChange = (answer: string) => {
    setAnswers(prev => {
      const next = [...prev];
      next[currentQuestionIndex] = { ...next[currentQuestionIndex], answer };
      return next;
    });
  };

  // Helper to handle multi-part answers (joined by |)
  const handleMultiPartAnswerChange = (partIndex: number, value: string, totalParts: number) => {
      const currentFullAnswer = answers[currentQuestionIndex].answer || '';
      let parts = currentFullAnswer.split('|');
      while(parts.length < totalParts) parts.push('');
      parts[partIndex] = value;
      handleAnswerChange(parts.join('|'));
  };

  // Helper for Multiple Select Checkboxes
  const handleCheckboxChange = (option: string, isChecked: boolean) => {
      const currentFullAnswer = answers[currentQuestionIndex].answer || '';
      let selectedOptions = currentFullAnswer ? currentFullAnswer.split('|') : [];
      if (isChecked) {
          selectedOptions.push(option);
      } else {
          selectedOptions = selectedOptions.filter(item => item !== option);
      }
      handleAnswerChange(selectedOptions.join('|'));
  };

  const navigateToQuestion = useCallback((targetIndex: number) => {
    setCurrentQuestionIndex(targetIndex);
    if (typeof window !== 'undefined' && window.scrollY > 140) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const goToNext = () => {
    if (currentQuestionIndex < quiz.questions.length - 1) {
      navigateToQuestion(currentQuestionIndex + 1);
    }
  };

  const goToPrevious = () => {
    if (currentQuestionIndex > 0) {
      navigateToQuestion(currentQuestionIndex - 1);
    }
  };

  const handleSubmit = () => onSubmit(answers);

  const currentQuestion = quiz.questions[currentQuestionIndex];
  const currentAnswer = answers[currentQuestionIndex]?.answer || '';
  const isCurrentEnglish = useMemo(
    () => isEnglishQuestion(currentQuestion.question),
    [currentQuestion.question]
  );

  const renderQuestionInput = (question: Question, answer: string, isEnglish: boolean) => {
    const textInputClasses = "w-full p-4 border border-slate-200 rounded-2xl focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 transition-colors bg-white text-slate-800 placeholder-slate-400 font-sans shadow-xs";
    const activeOptionLetters = isEnglish ? ['A', 'B', 'C', 'D', 'E', 'F'] : ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];

    let displayOptions = question.options;
    if (question.type === QuestionType.TrueFalse) {
        if (!displayOptions || displayOptions.length === 0) {
            displayOptions = isEnglish ? ['True', 'False'] : ['صح', 'خطأ'];
        }
    }

    switch (question.type) {
      case QuestionType.TrueFalse:
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
            {displayOptions?.map((option, index) => {
              const isSelected = answer === option;
              const isTrue = option === 'صح' || option.includes('صح') || option.toLowerCase() === 'true' || option.toLowerCase().startsWith('t');
              return (
                <label 
                  key={index} 
                  className={`flex items-center justify-between p-4 sm:p-5 border-2 rounded-2xl cursor-pointer transition-colors duration-150 select-none shadow-xs
                    ${isSelected 
                      ? isTrue 
                        ? 'border-emerald-500 bg-emerald-50/70 text-emerald-950 ring-4 ring-emerald-500/10' 
                        : 'border-rose-500 bg-rose-50/70 text-rose-950 ring-4 ring-rose-500/10'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 text-slate-700'
                    }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-sm ${isSelected ? (isTrue ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white') : 'bg-slate-100 text-slate-500'}`}>
                      {isTrue ? <CheckCircle2 className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
                    </div>
                    <span className="text-lg font-bold" dir={isEnglish ? 'ltr' : 'auto'}>
                      <MathText text={option} />
                    </span>
                  </div>

                  <input
                    type="radio"
                    name={`q-${currentQuestionIndex}`}
                    value={option}
                    checked={isSelected}
                    onChange={(e) => handleAnswerChange(e.target.value)}
                    className="hidden"
                  />
                  
                  <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${isSelected ? (isTrue ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-rose-600 bg-rose-600 text-white') : 'border-slate-300'}`}>
                    {isSelected && <Check className="w-3.5 h-3.5" />}
                  </div>
                </label>
              );
            })}
          </div>
        );

      case QuestionType.MultipleChoice:
        const isMultiSelect = question.answer.includes('|') || question.answer.includes(',');
        
        if (isMultiSelect) {
            const selectedValues = answer.split('|');
            return (
                <div className="space-y-3">
                    <p className="text-xs text-indigo-600 font-bold mb-1">
                      {isEnglish ? '💡 You can select multiple correct options' : '💡 يمكنك اختيار أكثر من إجابة صحيحة'}
                    </p>
                    {displayOptions?.map((option, index) => {
                      const isChecked = selectedValues.includes(option);
                      return (
                        <label 
                          key={index} 
                          className={`flex items-center justify-between p-4 border rounded-2xl cursor-pointer transition-colors duration-150 select-none
                            ${isChecked 
                              ? 'border-indigo-500 bg-indigo-50/60 text-indigo-950 ring-2 ring-indigo-500/20 shadow-xs' 
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 text-slate-700'
                            }`}
                        >
                          <div className="flex items-center gap-3">
                            <span className="w-7 h-7 rounded-xl bg-slate-100 text-slate-500 font-bold text-xs flex items-center justify-center flex-shrink-0">
                              {activeOptionLetters[index] || index + 1}
                            </span>
                            <span className="text-base sm:text-lg font-medium" dir={isEnglish ? 'ltr' : 'auto'}>
                              <MathText text={option} />
                            </span>
                          </div>

                          <input
                            type="checkbox"
                            value={option}
                            checked={isChecked}
                            onChange={(e) => handleCheckboxChange(option, e.target.checked)}
                            className="hidden"
                          />

                          <div className={`w-5 h-5 rounded-lg border flex items-center justify-center transition-colors ${isChecked ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300'}`}>
                            {isChecked && <Check className="w-3.5 h-3.5" />}
                          </div>
                        </label>
                      );
                    })}
                </div>
            );
        }

        return (
          <div className="space-y-3">
            {displayOptions?.map((option, index) => {
              const isSelected = answer === option;
              return (
                <label 
                  key={index} 
                  className={`flex items-center justify-between p-4 border-2 rounded-2xl cursor-pointer transition-colors duration-150 select-none shadow-xs
                    ${isSelected 
                      ? 'border-indigo-600 bg-indigo-50/70 text-indigo-950 ring-2 ring-indigo-500/20 font-bold' 
                      : 'border-slate-200 bg-white hover:border-indigo-200 hover:bg-slate-50/80 text-slate-700'
                    }`}
                >
                  <div className="flex items-center gap-3">
                    <span className={`w-8 h-8 rounded-xl font-bold text-xs flex items-center justify-center flex-shrink-0 transition-colors ${isSelected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                      {activeOptionLetters[index] || index + 1}
                    </span>
                    <span className="text-base sm:text-lg" dir={isEnglish ? 'ltr' : 'auto'}>
                      <MathText text={option} />
                    </span>
                  </div>

                  <input
                    type="radio"
                    name={`q-${currentQuestionIndex}`}
                    value={option}
                    checked={isSelected}
                    onChange={(e) => handleAnswerChange(e.target.value)}
                    className="hidden"
                  />

                  <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all ${isSelected ? 'border-indigo-600 bg-indigo-600 text-white scale-110' : 'border-slate-300'}`}>
                    {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white"></div>}
                  </div>
                </label>
              );
            })}
          </div>
        );

      case QuestionType.Definition:
      case QuestionType.Essay:
        const answerCount = question.answerCount || 1;
        const answerParts = answer.split('|');
        const placeholderToken = '_______';

        if (question.question.includes(placeholderToken)) {
            const splitQuestion = question.question.split(placeholderToken);
            let inputCounter = 0;

            return (
                <div className="space-y-3">
                   <div className="flex items-center justify-between text-xs text-slate-500 font-medium px-1">
                      <span>{isEnglish ? 'Fill in the blanks below (type or click mic):' : 'أكمل الفراغات التالية (يمكنك الكتابة أو استخدام المايك لكل فراغ):'}</span>
                   </div>
                   <div className={`text-lg sm:text-xl leading-loose font-medium text-slate-800 p-5 bg-slate-50/70 rounded-2xl border border-slate-200 ${isEnglish ? 'text-left' : 'text-right'}`} dir={isEnglish ? 'ltr' : 'rtl'}>
                      {splitQuestion.map((part, index) => {
                          const textPart = <MathText key={`txt-${index}`} text={part} />;
                          if (index < splitQuestion.length - 1) {
                              const currentInputIndex = inputCounter++;
                              const val = answerParts[currentInputIndex] || '';
                              return (
                                  <React.Fragment key={index}>
                                      {textPart}
                                      <span className="inline-flex items-center align-middle mx-1.5 my-1 bg-white rounded-xl border border-indigo-200 shadow-2xs px-2 py-0.5 focus-within:ring-2 focus-within:ring-indigo-400">
                                         <input
                                            type="text"
                                            value={val}
                                            onChange={(e) => handleMultiPartAnswerChange(currentInputIndex, e.target.value, splitQuestion.length - 1)}
                                            className="w-28 sm:w-40 border-none bg-transparent text-indigo-900 font-bold focus:outline-none text-center text-base"
                                            placeholder={isEnglish ? 'Fill blank...' : 'أكمل الفراغ...'}
                                            autoComplete="off"
                                         />
                                         <VoiceInputButton
                                            currentValue={val}
                                            onValueChange={(newVal) => handleMultiPartAnswerChange(currentInputIndex, newVal, splitQuestion.length - 1)}
                                            size="icon-only"
                                         />
                                      </span>
                                  </React.Fragment>
                              );
                          }
                          return textPart;
                      })}
                   </div>
                </div>
            );
        }

        if (answerCount > 1) {
            return (
                <div className="space-y-3">
                    <p className="text-xs text-slate-500 font-bold mb-2">يرجى كتابة {answerCount} إجابات منفصلة (يمكنك الكتابة أو الضغط على المايك للتحدث):</p>
                    {Array.from({ length: answerCount }).map((_, index) => (
                        <div key={index} className="flex items-start gap-2.5">
                             <span className="mt-3.5 w-6 h-6 rounded-lg bg-indigo-50 text-indigo-600 text-xs font-bold flex items-center justify-center flex-shrink-0">
                               {index + 1}
                             </span>
                             <div className="flex-grow relative">
                                <div className="absolute top-2.5 left-2.5 z-10">
                                   <VoiceInputButton
                                      currentValue={answerParts[index] || ''}
                                      onValueChange={(val) => handleMultiPartAnswerChange(index, val, answerCount)}
                                      size="icon-only"
                                   />
                                </div>
                                <textarea
                                   value={answerParts[index] || ''}
                                   onChange={(e) => handleMultiPartAnswerChange(index, e.target.value, answerCount)}
                                   rows={2}
                                   placeholder={`الإجابة رقم ${index + 1}...`}
                                   className={`${textInputClasses} pl-11`}
                                   dir="auto"
                                />
                             </div>
                        </div>
                    ))}
                </div>
            );
        }

        return (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs text-slate-500 font-medium">
                {question.type === QuestionType.Essay 
                  ? "اكتب تحليلك أو اضغط على المايك الصغير للتحدث بصوتك:" 
                  : "اكتب المفهوم أو اضغط على المايك الصغير للتحدث:"}
              </span>
              <VoiceInputButton
                currentValue={answer}
                onValueChange={handleAnswerChange}
                size="compact"
              />
            </div>
            <div className="relative">
              <textarea
                value={answer}
                onChange={(e) => handleAnswerChange(e.target.value)}
                rows={5}
                placeholder={question.type === QuestionType.Essay ? "اكتب تحليلك أو إجابتك بالتفصيل هنا... أو اضغط على زر المايك أعلاه للتحدث وسيتحول صوتك لنص تلقائياً." : "اكتب المفهوم أو التعريف العلمي هنا..."}
                className={textInputClasses}
                dir="auto"
              />
            </div>
          </div>
        );

      case QuestionType.Term:
        return (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs text-slate-500 font-medium">اكتب المصطلح العلمي أو اضغط المايك للتحدث:</span>
              <VoiceInputButton
                currentValue={answer}
                onValueChange={handleAnswerChange}
                size="compact"
              />
            </div>
            <div className="relative">
              <input
                type="text"
                value={answer}
                onChange={(e) => handleAnswerChange(e.target.value)}
                placeholder="اكتب المصطلح العلمي الدقيق هنا أو استخدم المايك..."
                className={textInputClasses}
                dir="auto"
              />
            </div>
          </div>
        );
      default:
        return null;
    }
  };

  const isInlineRendered = (currentQuestion.type === QuestionType.Essay || currentQuestion.type === QuestionType.Definition) && currentQuestion.question.includes('_______');

  return (
    <div className="p-4 sm:p-8 md:p-10 flex flex-col flex-grow relative">
      {/* Time Up Notification Modal */}
      {isTimeUp && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full text-center shadow-2xl border border-indigo-100 animate-in fade-in zoom-in-95 duration-200">
            <div className="w-16 h-16 bg-amber-50 text-amber-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <Clock className="w-8 h-8 animate-pulse" />
            </div>
            <h3 className="text-xl font-bold text-slate-800 mb-2">انتهى الوقت المحدد للاختبار</h3>
            <p className="text-slate-600 text-sm mb-6 leading-relaxed">
              تم حفظ جميع إجاباتك بنجاح! نقوم الآن بتسليم الاختبار لتصحيح النتيجة وعرض التقرير...
            </p>
            <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
              <div className="bg-gradient-to-r from-indigo-600 to-emerald-500 h-full w-full animate-pulse"></div>
            </div>
          </div>
        </div>
      )}

      {/* Alert toast notification */}
      {alertMessage && (
        <div className="fixed top-6 right-1/2 translate-x-1/2 z-50 bg-slate-900 text-white text-xs sm:text-sm font-bold px-5 py-2.5 rounded-2xl shadow-xl border border-slate-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-400 flex-shrink-0" />
          <span>{alertMessage}</span>
        </div>
      )}

      {/* Top HUD: Progress, Timer, and Safe Pause Button */}
      <div className="flex items-center justify-between gap-4 mb-6 pb-4 border-b border-slate-100">
        <div>
          <span className="text-xs font-bold text-slate-400 block mb-1">التقدم في الاختبار</span>
          <div className="flex items-center gap-2">
            <span className="text-base sm:text-lg font-extrabold text-slate-800">
              السؤال {currentQuestionIndex + 1}
            </span>
            <span className="text-xs text-slate-400 font-semibold">من أصل {quiz.questions.length}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {onExitAndSave && (
            <button
              type="button"
              onClick={() => {
                onProgressUpdateRef.current?.(answersRef.current, currentQuestionIndexRef.current, timeLeftRef.current);
                onExitAndSave();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 text-xs font-bold shadow-xs transition"
              title="حفظ التقدم ومغادرة الاختبار مؤقتاً للعودة لاحقاً"
            >
              <Save className="w-3.5 h-3.5 text-indigo-600" />
              <span className="hidden sm:inline">حفظ واستراحة</span>
            </button>
          )}

          <QuizTimerBadge
            durationMinutes={quiz.durationMinutes}
            initialTimeLeft={initialTimeLeft}
            timeLeftRef={timeLeftRef}
            onAlert={handleTimerAlert}
            onTimeUp={handleTimerTimeUp}
            onPeriodicSync={handlePeriodicTimerSync}
          />
        </div>
      </div>

      {/* Smooth Progress Bar */}
      <div className="w-full bg-slate-100 rounded-full h-2 mb-8 overflow-hidden">
        <div
          className="bg-gradient-to-r from-indigo-600 to-blue-500 h-2 rounded-full transition-all duration-300"
          style={{ width: `${((currentQuestionIndex + 1) / quiz.questions.length) * 100}%` }}
        ></div>
      </div>

      {/* Question Content Body */}
      <div className="flex-grow flex flex-col justify-center max-w-3xl mx-auto w-full">
        <div className="mb-4 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-900/60">
            <Sparkles className="w-3 h-3" />
            {questionTypeLabels[currentQuestion.type]}
          </span>

          {/* If inline fill-in-the-blanks and English, show T button in header */}
          {isInlineRendered && isCurrentEnglish && (
            <button
              type="button"
              onClick={() => handleToggleTranslation(currentQuestionIndex, currentQuestion.question)}
              disabled={translatingIndex === currentQuestionIndex}
              className={`inline-flex items-center justify-center w-6 h-6 rounded-md text-xs font-black transition-colors border shadow-2xs select-none ${
                showTranslationMap[currentQuestionIndex]
                  ? 'bg-amber-500 text-white border-amber-600 shadow-amber-500/20 ring-1 ring-amber-300'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-400'
              }`}
              title={showTranslationMap[currentQuestionIndex] ? 'إخفاء ترجمة السؤال' : 'ترجمة السؤال إلى العربية (T)'}
              aria-label="ترجمة السؤال إلى العربية"
            >
              {translatingIndex === currentQuestionIndex ? (
                <Loader2 className="w-3 h-3 animate-spin text-amber-600 dark:text-amber-400" />
              ) : (
                <span>T</span>
              )}
            </button>
          )}
        </div>
        
        {!isInlineRendered ? (
          <div className="mb-6">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-xl sm:text-2xl md:text-3xl font-bold text-slate-800 dark:text-slate-100 leading-relaxed flex-1" dir={isCurrentEnglish ? 'ltr' : 'auto'}>
                <MathText text={currentQuestion.question} />
              </h2>

              {/* Translation T button next to English questions */}
              {isCurrentEnglish && (
                <button
                  type="button"
                  onClick={() => handleToggleTranslation(currentQuestionIndex, currentQuestion.question)}
                  disabled={translatingIndex === currentQuestionIndex}
                  className={`flex-shrink-0 mt-1 inline-flex items-center justify-center w-6 h-6 rounded-md text-xs font-black transition-colors border shadow-2xs select-none ${
                    showTranslationMap[currentQuestionIndex]
                      ? 'bg-amber-500 text-white border-amber-600 shadow-amber-500/20 ring-1 ring-amber-300'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-400'
                  }`}
                  title={showTranslationMap[currentQuestionIndex] ? 'إخفاء ترجمة السؤال' : 'ترجمة السؤال إلى العربية (T)'}
                  aria-label="ترجمة السؤال إلى العربية"
                >
                  {translatingIndex === currentQuestionIndex ? (
                    <Loader2 className="w-3 h-3 animate-spin text-amber-600 dark:text-amber-400" />
                  ) : (
                    <span>T</span>
                  )}
                </button>
              )}
            </div>

            {/* Translation Text in small font */}
            {isCurrentEnglish && showTranslationMap[currentQuestionIndex] && translatedQuestions[currentQuestionIndex] && (
              <div 
                className="mt-2.5 p-2.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/90 dark:border-amber-900/60 text-amber-950 dark:text-amber-100 text-xs sm:text-sm font-medium leading-relaxed flex items-start gap-2 text-right"
                dir="rtl"
              >
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-200/80 dark:bg-amber-900/80 text-amber-900 dark:text-amber-200 flex-shrink-0 mt-0.5">
                  ترجمة السؤال:
                </span>
                <p className="flex-1 font-sans">{translatedQuestions[currentQuestionIndex]}</p>
              </div>
            )}
          </div>
        ) : (
          /* Translation display for inline fill-in-the-blanks */
          isCurrentEnglish && showTranslationMap[currentQuestionIndex] && translatedQuestions[currentQuestionIndex] && (
            <div 
              className="mb-4 p-2.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/90 dark:border-amber-900/60 text-amber-950 dark:text-amber-100 text-xs sm:text-sm font-medium leading-relaxed flex items-start gap-2 text-right"
              dir="rtl"
            >
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-200/80 dark:bg-amber-900/80 text-amber-900 dark:text-amber-200 flex-shrink-0 mt-0.5">
                ترجمة السؤال:
              </span>
              <p className="flex-1 font-sans">{translatedQuestions[currentQuestionIndex]}</p>
            </div>
          )
        )}

        {/* Diagram / Image linked to the question */}
        {currentQuestion.image && (
          <div className="mb-5 p-3 bg-slate-50 dark:bg-slate-900/80 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col items-center animate-in fade-in duration-200 shadow-2xs">
            <div className="w-full flex items-center justify-between pb-2 mb-2 border-b border-slate-200/60 dark:border-slate-800 text-xs">
              <span className="font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4" />
                صورة توضيحية مرتبطة بالسؤال
              </span>
              <button
                type="button"
                onClick={() => setZoomedImage(currentQuestion.image || null)}
                className="text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 font-bold flex items-center gap-1 text-[11px] transition-colors"
                title="تكبير الصورة"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>تكبير الصورة</span>
              </button>
            </div>
            <div 
              className="relative group cursor-zoom-in max-w-full overflow-hidden rounded-xl"
              onClick={() => setZoomedImage(currentQuestion.image || null)}
            >
              <img
                src={currentQuestion.image}
                alt="صورة السؤال التوضيحية"
                className="max-h-64 sm:max-h-80 max-w-full object-contain rounded-xl shadow-xs transition-transform duration-200 group-hover:scale-[1.01]"
              />
            </div>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-2">💡 انقر على الصورة لتكبيرها بملء الشاشة</p>
          </div>
        )}

        {renderQuestionInput(currentQuestion, currentAnswer, isCurrentEnglish)}
      </div>

      {/* Sticky Bottom Navigation Controls - Fixed in place and overflow-proof */}
      <div className="sticky bottom-0 z-20 mt-8 pt-3 pb-3 px-4 sm:px-8 -mx-4 -mb-4 sm:-mx-8 sm:-mb-8 md:-mx-10 md:-mb-10 bg-white dark:bg-slate-900 border-t border-slate-200/90 dark:border-slate-800 shadow-[0_-4px_16px_rgba(0,0,0,0.04)] dark:shadow-[0_-4px_16px_rgba(0,0,0,0.3)] flex justify-between items-center gap-2 sm:gap-4">
        {/* Previous Button - Always locked with flex-shrink-0 */}
        <button
          type="button"
          onClick={goToPrevious}
          disabled={currentQuestionIndex === 0}
          className="flex-shrink-0 py-2.5 px-4 sm:px-5 rounded-xl font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors duration-150 flex items-center gap-1.5 shadow-xs"
        >
          <ChevronRight className="w-4 h-4" />
          <span>السابق</span>
        </button>

        {/* Center Progress / Question Map Trigger - Strictly bounded and never pushes buttons */}
        <div className="flex-1 min-w-0 flex items-center justify-center">
          {quiz.questions.length <= 15 ? (
            /* Compact dot indicators for short quizzes (<= 15 questions) */
            <div className="flex items-center gap-1 overflow-hidden px-1 max-w-full">
              {quiz.questions.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => navigateToQuestion(i)}
                  className={`h-2 rounded-full transition-colors duration-150 cursor-pointer ${
                    i === currentQuestionIndex
                      ? 'w-5 bg-indigo-600 dark:bg-indigo-500'
                      : answers[i]?.answer?.trim()
                      ? 'w-2 bg-emerald-500 dark:bg-emerald-400'
                      : 'w-2 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300'
                  }`}
                  title={`الانتقال للسؤال ${i + 1}`}
                />
              ))}
            </div>
          ) : (
            /* Smart Question Map button for large quizzes (e.g. 70 or 100 questions) */
            <button
              type="button"
              onClick={() => setShowQuestionMap(true)}
              className="group flex items-center gap-1.5 sm:gap-2 px-3 py-1.5 rounded-full bg-slate-100/90 dark:bg-slate-800/90 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 border border-slate-200/80 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors max-w-[220px] sm:max-w-none truncate shadow-2xs"
              title="عرض قائمة كل الأسئلة والقفز المباشر لأي سؤال"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 flex-shrink-0" />
              <span className="truncate">
                السؤال <span className="font-bold text-indigo-600 dark:text-indigo-400">{currentQuestionIndex + 1}</span> من {quiz.questions.length}
              </span>
              <span className="hidden sm:inline-block text-[10px] px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500 font-mono">
                {answeredCount}/{quiz.questions.length}
              </span>
            </button>
          )}
        </div>

        {/* Next or Submit Button - Always locked with flex-shrink-0 */}
        {currentQuestionIndex === quiz.questions.length - 1 ? (
          <button
            type="button"
            onClick={handleSubmit}
            className="flex-shrink-0 py-2.5 sm:py-3 px-4 sm:px-6 rounded-xl font-bold text-xs sm:text-sm text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-md shadow-emerald-600/20 hover:shadow-lg transition-colors duration-150 flex items-center gap-2"
          >
            <span>إنهاء وتسليم الاختبار</span>
            <Send className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={goToNext}
            className="flex-shrink-0 py-2.5 px-4 sm:px-6 rounded-xl font-bold text-xs sm:text-sm text-white bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 shadow-md shadow-indigo-600/20 hover:shadow-lg transition-colors duration-150 flex items-center gap-1.5"
          >
            <span>السؤال التالي</span>
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Question Map Modal for Quick Navigation in Large Quizzes */}
      {showQuestionMap && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div 
            className="bg-white dark:bg-slate-900 rounded-3xl max-w-xl w-full p-5 sm:p-6 shadow-2xl border border-slate-100 dark:border-slate-800 flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-150"
            dir="rtl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <LayoutGrid className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm sm:text-base text-slate-800 dark:text-slate-100">
                    خريطة الأسئلة ({quiz.questions.length} سؤال)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    تمت الإجابة على {answeredCount} من {quiz.questions.length} ({Math.round(answeredCount / quiz.questions.length * 100)}%)
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowQuestionMap(false)}
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-500 transition"
                title="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Filter & Legend */}
            <div className="flex items-center justify-between text-xs py-2.5 px-1 text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-md bg-emerald-500 inline-block" /> تم حله ({answeredCount})
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-md bg-indigo-600 inline-block" /> الحالي
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 inline-block" /> متبقٍ ({quiz.questions.length - answeredCount})
                </span>
              </div>
            </div>

            {/* Grid of question tiles */}
            <div className="overflow-y-auto flex-1 my-2 p-1 grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 gap-2 max-h-[55vh]">
              {quiz.questions.map((_, i) => {
                const isCurrent = i === currentQuestionIndex;
                const isAnswered = !!answers[i]?.answer?.trim();

                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      navigateToQuestion(i);
                      setShowQuestionMap(false);
                    }}
                    className={`h-10 rounded-xl font-bold text-xs flex items-center justify-center transition-all ${
                      isCurrent
                        ? 'bg-indigo-600 text-white ring-4 ring-indigo-500/20 shadow-sm scale-105'
                        : isAnswered
                        ? 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-2xs'
                        : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700'
                    }`}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setShowQuestionMap(false)}
                className="py-2 px-5 bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition shadow-xs"
              >
                متابعة الحل
              </button>
            </div>
          </div>
        </div>
      )}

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

export default QuizTaker;
