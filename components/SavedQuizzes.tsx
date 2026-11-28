import React, { useState, useEffect } from 'react';
import type { Quiz } from '../types';
import { getSavedQuizzes } from '../services/localQuizService';
import { 
  Bookmark, 
  ArrowRight, 
  Clock, 
  HelpCircle, 
  Play, 
  User, 
  Check, 
  X,
  FileText,
  Sparkles
} from 'lucide-react';

interface SavedQuizzesProps {
  onStartQuiz: (quiz: Quiz, studentName: string) => void;
  onBack: () => void;
}

const SavedQuizzes: React.FC<SavedQuizzesProps> = ({ onStartQuiz, onBack }) => {
  const [savedQuizzes, setSavedQuizzes] = useState<Quiz[]>([]);
  const [startingQuizId, setStartingQuizId] = useState<string | null>(null);
  const [studentName, setStudentName] = useState('');

  useEffect(() => {
    const quizzes = getSavedQuizzes();
    setSavedQuizzes(quizzes.reverse());
  }, []);

  const handleStartClick = (quiz: Quiz) => {
    setStartingQuizId(quiz.id || null);
    setStudentName('');
  };

  const handleConfirmStart = (quiz: Quiz) => {
    onStartQuiz(quiz, studentName.trim());
  };

  return (
    <div className="p-4 sm:p-8 md:p-10">
      <div className="flex flex-wrap justify-between items-center gap-4 mb-8 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <Bookmark className="w-5 h-5 text-indigo-600" />
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-800">الاختبارات المحفوظة</h2>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">سجل الاختبارات السابقة المحفوظة لإعادة التدريب والمراجعة</p>
        </div>

        <button 
          onClick={onBack} 
          className="inline-flex items-center gap-1.5 py-2 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm rounded-xl transition shadow-xs"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة للرئيسية</span>
        </button>
      </div>
      
      {savedQuizzes.length === 0 ? (
          <div className="text-center py-16 px-4 bg-slate-50/50 rounded-3xl border border-dashed border-slate-200">
            <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-500 flex items-center justify-center mx-auto mb-4">
              <Bookmark className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-bold text-slate-700 mb-1">لا توجد اختبارات محفوظة حتى الآن</h3>
            <p className="text-sm text-slate-400 max-w-sm mx-auto">
              قم بإنهاء أي اختبار ثم اضغط على زر "حفظ الاختبار للمراجعة" لتجده متاحاً هنا في أي وقت.
            </p>
          </div>
      ) : (
        <div className="space-y-4">
          {savedQuizzes.map((quiz, index) => (
            <div 
              key={quiz.id || index} 
              className="p-5 sm:p-6 border border-slate-200/80 rounded-2xl bg-white hover:border-indigo-200 hover:shadow-md transition-all duration-200"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center flex-shrink-0">
                        <FileText className="w-4 h-4" />
                      </span>
                      <h3 className="font-bold text-base sm:text-lg text-slate-800">
                        {quiz.fileName || `اختبار تدريبي ${index + 1}`}
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mr-9">
                      <span className="inline-flex items-center gap-1 font-medium bg-slate-100 px-2.5 py-1 rounded-full text-slate-700">
                        <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
                        {quiz.questions.length} أسئلة
                      </span>

                      <span className="inline-flex items-center gap-1 font-medium bg-slate-100 px-2.5 py-1 rounded-full text-slate-700">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        {quiz.durationMinutes === 0 ? 'بلا وقت محدد' : `${quiz.durationMinutes} دقيقة`}
                      </span>
                    </div>
                  </div>

                  {startingQuizId !== quiz.id && (
                    <button 
                        onClick={() => handleStartClick(quiz)} 
                        className="inline-flex items-center justify-center gap-2 py-2.5 px-6 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 shadow-sm shadow-indigo-600/20 hover:shadow-md transition-all self-start sm:self-center"
                    >
                        <Play className="w-4 h-4 fill-current" />
                        <span>بدء الاختبار</span>
                    </button>
                  )}
              </div>

              {startingQuizId === quiz.id && (
                <div className="mt-5 pt-4 border-t border-slate-100">
                    <label htmlFor={`studentName-${quiz.id}`} className="block text-xs font-bold text-slate-600 mb-2">
                        أدخل اسم الطالب لبدء جلسة الاختبار (اختياري):
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                        <div className="relative flex-grow">
                          <User className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                          <input
                              id={`studentName-${quiz.id}`}
                              type="text"
                              value={studentName}
                              onChange={(e) => setStudentName(e.target.value)}
                              placeholder="اسم الطالب..."
                              className="w-full pr-9 pl-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-sm transition"
                              autoFocus
                          />
                        </div>
                        
                        <div className="flex gap-2">
                          <button
                              onClick={() => handleConfirmStart(quiz)}
                              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-5 rounded-xl font-bold text-sm text-white bg-emerald-600 hover:bg-emerald-500 transition shadow-xs"
                          >
                              <Check className="w-4 h-4" />
                              <span>تأكيد البدء</span>
                          </button>
                          <button
                              onClick={() => setStartingQuizId(null)}
                              className="inline-flex items-center justify-center py-2.5 px-4 rounded-xl font-bold text-sm text-slate-600 bg-slate-100 hover:bg-slate-200 transition"
                          >
                              <X className="w-4 h-4" />
                          </button>
                        </div>
                    </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default SavedQuizzes;