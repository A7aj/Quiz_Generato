import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Printer,
  FileDown,
  FileSpreadsheet,
  FileText,
  FileCode,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { QuestionType, questionTypeLabels, type Question } from '../types';
import { MathText } from './MathText';
import { sortQuestionsByType } from '../services/geminiService';
import {
  SECTION_TITLES,
  downloadQuizAsExcel,
  downloadQuizAsPdf,
  downloadQuizAsText,
  downloadQuizAsWord,
  formatSourcePage,
  type ExportMeta,
} from '../services/exportService';

interface AnsweredQuizModalProps {
  questions: Question[];
  meta: ExportMeta;
  onClose: () => void;
}

const OPTION_LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];

const isFalseAnswer = (answer?: string): boolean => {
  const norm = (answer || '').trim().toLowerCase();
  return norm === 'خطأ' || norm === 'خطا' || norm === 'false' || norm === 'f' || norm === 'خ';
};

const isTrueAnswer = (answer?: string): boolean => {
  const norm = (answer || '').trim().toLowerCase();
  return norm === 'صح' || norm === 'صحيح' || norm === 'true' || norm === 't' || norm === 'ص';
};

const QuestionListContent: React.FC<{ questions: Question[]; forPrint?: boolean }> = ({
  questions,
  forPrint = false,
}) => {
  let lastType: string | null = null;

  return (
    <div className={forPrint ? 'space-y-3' : 'space-y-3.5'}>
      {questions.map((q, idx) => {
        const showSectionHeader = q.type !== lastType;
        if (showSectionHeader) {
          lastType = q.type;
        }
        const sectionTitle = SECTION_TITLES[q.type] || questionTypeLabels[q.type] || q.type;

        const num = idx + 1;
        const pageTag = formatSourcePage(q.sourcePage);
        const isTf = q.type === QuestionType.TrueFalse;
        const isFalse = isTf && isFalseAnswer(q.answer);
        const isTrue = isTf && isTrueAnswer(q.answer);
        const cleanCorrection = (q.correction || '')
          .replace(/^(?:الصواب|التصحيح)\s*[:：]\s*/i, '')
          .trim();
        const typeLabel = questionTypeLabels[q.type] || q.type;
        const normAnswer = (q.answer || '').trim();

        return (
          <React.Fragment key={idx}>
            {showSectionHeader && (
              <div
                className={`pdf-block-item flex items-center gap-2 border-b-2 pb-1.5 ${
                  idx > 0 ? 'mt-5' : ''
                } ${
                  forPrint
                    ? 'border-indigo-200 text-indigo-900'
                    : 'border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200'
                }`}
              >
                <span className="w-2 h-5 rounded-full bg-indigo-600 inline-block" />
                <h4 className="text-sm sm:text-base font-extrabold">{sectionTitle}</h4>
              </div>
            )}

            {isTf ? (
              <div
                className={`pdf-block-item rounded-2xl border p-3.5 sm:p-4 transition-colors ${
                  forPrint
                    ? 'border-slate-300 bg-white break-inside-avoid'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50'
                }`}
              >
                <div className="text-sm sm:text-base leading-relaxed text-slate-800 dark:text-slate-100">
                  <span className="font-extrabold text-indigo-700 dark:text-indigo-400 ml-1.5">
                    {num}.
                  </span>
                  <MathText text={q.question} className="font-medium" />
                  <span className="mx-1.5 text-slate-400">—</span>
                  {isFalse ? (
                    <span className="font-bold text-rose-700 dark:text-rose-400">
                      خطأ
                      {cleanCorrection && (
                        <>
                          {'؛ '}
                          <span className="text-emerald-700 dark:text-emerald-400">
                            الصواب: <MathText text={cleanCorrection} />
                          </span>
                        </>
                      )}
                    </span>
                  ) : isTrue ? (
                    <span className="font-bold text-emerald-700 dark:text-emerald-400">صح</span>
                  ) : (
                    <span className="font-bold text-emerald-700 dark:text-emerald-400">
                      <MathText text={q.answer} />
                    </span>
                  )}
                  {pageTag && (
                    <span className="mr-2 inline-block text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 px-2 py-0.5 rounded-md">
                      ({pageTag})
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div
                className={`pdf-block-item rounded-2xl border p-3.5 sm:p-4 ${
                  forPrint
                    ? 'border-slate-300 bg-white break-inside-avoid'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70 shadow-2xs'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-900">
                    سؤال {num} • {typeLabel}
                  </span>
                  {pageTag && (
                    <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 px-2 py-0.5 rounded-md">
                      ({pageTag})
                    </span>
                  )}
                </div>

                <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-relaxed mb-3">
                  <span className="text-indigo-700 dark:text-indigo-400 ml-1.5">{num}.</span>
                  <MathText text={q.question} />
                </div>

                {Array.isArray(q.options) && q.options.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3 mr-2">
                    {q.options.map((opt, oi) => {
                      const letter = OPTION_LETTERS[oi] || String(oi + 1);
                      const isCorrectOpt =
                        opt.trim() === normAnswer ||
                        opt.replace(/\$/g, '').trim() === normAnswer.replace(/\$/g, '').trim();

                      return (
                        <div
                          key={oi}
                          className={`text-xs sm:text-sm px-3 py-2 rounded-xl border flex items-start gap-2 ${
                            isCorrectOpt
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 font-bold'
                              : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <span className="font-extrabold flex-shrink-0">{letter})</span>
                          <MathText text={opt} />
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="inline-flex items-center gap-2 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                  <span>الإجابة الصحيحة:</span>
                  <MathText text={q.answer} />
                  {pageTag && (
                    <span className="text-indigo-700 dark:text-indigo-300">({pageTag})</span>
                  )}
                </div>
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};

const PdfDocumentList: React.FC<{ questions: Question[] }> = ({ questions }) => {
  let lastType: string | null = null;

  return (
    <div style={{ fontFamily: 'Tahoma, Arial, sans-serif', direction: 'rtl', color: '#0f172a' }}>
      {questions.map((q, idx) => {
        const showSectionHeader = q.type !== lastType;
        if (showSectionHeader) {
          lastType = q.type;
        }
        const sectionTitle = SECTION_TITLES[q.type] || questionTypeLabels[q.type] || q.type;

        const num = idx + 1;
        const pageTag = formatSourcePage(q.sourcePage);
        const isTf = q.type === QuestionType.TrueFalse;
        const isFalse = isTf && isFalseAnswer(q.answer);
        const isTrue = isTf && isTrueAnswer(q.answer);
        const cleanCorrection = (q.correction || '')
          .replace(/^(?:الصواب|التصحيح)\s*[:：]\s*/i, '')
          .trim();
        const typeLabel = questionTypeLabels[q.type] || q.type;
        const normAnswer = (q.answer || '').trim();

        return (
          <React.Fragment key={idx}>
            {showSectionHeader && (
              <div
                className="pdf-block-item"
                style={{
                  borderBottom: '2px solid #818cf8',
                  paddingBottom: '5px',
                  paddingTop: idx > 0 ? '10px' : '2px',
                  marginBottom: '8px',
                  fontSize: '15px',
                  fontWeight: 800,
                  color: '#312e81',
                }}
              >
                {sectionTitle}
              </div>
            )}

            {isTf ? (
              <div
                className="pdf-block-item"
                style={{
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  padding: '8px 12px',
                  marginBottom: '7px',
                  backgroundColor: '#f8fafc',
                  fontSize: '13.5px',
                  lineHeight: 1.65,
                }}
              >
                <span style={{ fontWeight: 800, color: '#4338ca', marginLeft: '6px' }}>{num}.</span>
                <MathText text={q.question} />
                <span style={{ margin: '0 6px', color: '#94a3b8' }}>—</span>
                {isFalse ? (
                  <span style={{ fontWeight: 700, color: '#be123c' }}>
                    خطأ
                    {cleanCorrection && (
                      <>
                        {'؛ '}
                        <span style={{ color: '#047857' }}>
                          الصواب: <MathText text={cleanCorrection} />
                        </span>
                      </>
                    )}
                  </span>
                ) : isTrue ? (
                  <span style={{ fontWeight: 700, color: '#047857' }}>صح</span>
                ) : (
                  <span style={{ fontWeight: 700, color: '#047857' }}>
                    <MathText text={q.answer} />
                  </span>
                )}
                {pageTag && (
                  <span
                    style={{
                      marginRight: '6px',
                      backgroundColor: '#eef2ff',
                      color: '#3730a3',
                      borderRadius: '4px',
                      padding: '1px 6px',
                      fontSize: '12px',
                      fontWeight: 700,
                    }}
                  >
                    ({pageTag})
                  </span>
                )}
              </div>
            ) : (
              <div
                className="pdf-block-item"
                style={{
                  border: '1px solid #cbd5e1',
                  borderRadius: '10px',
                  padding: '10px 14px',
                  marginBottom: '9px',
                  backgroundColor: '#ffffff',
                }}
              >
                <div style={{ display: 'table', width: '100%', marginBottom: '6px' }}>
                  <div style={{ display: 'table-cell', textAlign: 'right', verticalAlign: 'middle' }}>
                    <span
                      style={{
                        display: 'inline-block',
                        backgroundColor: '#eef2ff',
                        border: '1px solid #c7d2fe',
                        color: '#3730a3',
                        borderRadius: '6px',
                        padding: '2px 8px',
                        fontSize: '11px',
                        fontWeight: 700,
                        lineHeight: 1.4,
                      }}
                    >
                      سؤال {num} • {typeLabel}
                    </span>
                  </div>
                  {pageTag && (
                    <div style={{ display: 'table-cell', textAlign: 'left', verticalAlign: 'middle' }}>
                      <span
                        style={{
                          display: 'inline-block',
                          backgroundColor: '#eef2ff',
                          border: '1px solid #c7d2fe',
                          color: '#3730a3',
                          borderRadius: '6px',
                          padding: '2px 8px',
                          fontSize: '11px',
                          fontWeight: 700,
                          lineHeight: 1.4,
                        }}
                      >
                        ({pageTag})
                      </span>
                    </div>
                  )}
                </div>

                <div
                  style={{
                    fontSize: '13.5px',
                    fontWeight: 700,
                    color: '#0f172a',
                    lineHeight: 1.65,
                    marginBottom: '8px',
                  }}
                >
                  <span style={{ color: '#4338ca', marginLeft: '6px' }}>{num}.</span>
                  <MathText text={q.question} />
                </div>

                {Array.isArray(q.options) && q.options.length > 0 && (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '6px',
                      marginBottom: '8px',
                    }}
                  >
                    {q.options.map((opt, oi) => {
                      const letter = OPTION_LETTERS[oi] || String(oi + 1);
                      const isCorrectOpt =
                        opt.trim() === normAnswer ||
                        opt.replace(/\$/g, '').trim() === normAnswer.replace(/\$/g, '').trim();

                      return (
                        <div
                          key={oi}
                          style={{
                            fontSize: '12.5px',
                            lineHeight: 1.55,
                            padding: '5px 10px',
                            borderRadius: '8px',
                            border: isCorrectOpt ? '1px solid #6ee7b7' : '1px solid #e2e8f0',
                            backgroundColor: isCorrectOpt ? '#ecfdf5' : '#f8fafc',
                            color: isCorrectOpt ? '#065f46' : '#334155',
                            fontWeight: isCorrectOpt ? 700 : 400,
                          }}
                        >
                          <span style={{ fontWeight: 800, marginLeft: '5px' }}>{letter})</span>
                          <MathText text={opt} />
                        </div>
                      );
                    })}
                  </div>
                )}

                <div>
                  <span
                    style={{
                      display: 'inline-block',
                      backgroundColor: '#ecfdf5',
                      border: '1px solid #6ee7b7',
                      color: '#065f46',
                      borderRadius: '8px',
                      padding: '4px 12px',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      lineHeight: 1.55,
                    }}
                  >
                    ✓ الإجابة الصحيحة: <MathText text={q.answer} />
                    {pageTag ? ` (${pageTag})` : ''}
                  </span>
                </div>
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};

export const AnsweredQuizModal: React.FC<AnsweredQuizModalProps> = ({
  questions,
  meta,
  onClose,
}) => {
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [exportActionError, setExportActionError] = useState<string | null>(null);
  const pdfSourceRef = useRef<HTMLDivElement>(null);

  const sortedQuestions = useMemo(() => sortQuestionsByType(questions), [questions]);

  const handleExcelExport = async () => {
    setExportActionError(null);
    setIsExportingExcel(true);
    try {
      await downloadQuizAsExcel(sortedQuestions, meta);
    } catch (err: any) {
      setExportActionError(err?.message || 'تعذر تصدير ملف Excel.');
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handlePdfDownload = async () => {
    setExportActionError(null);
    setIsExportingPdf(true);
    try {
      await downloadQuizAsPdf(sortedQuestions, meta, pdfSourceRef.current);
    } catch (err: any) {
      console.error('PDF export error:', err);
      setExportActionError('تعذر إنشاء ملف PDF. يمكنك استخدام التصدير إلى Word أو نصي كبديل.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <>
      {/* In-app Modal Preview */}
      <div
        className="fixed inset-0 z-[120] print:hidden flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150"
        dir="rtl"
      >
        <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col border border-slate-200 dark:border-slate-800 overflow-hidden">
          {/* Modal Header */}
          <div className="bg-gradient-to-l from-indigo-600 to-violet-600 p-4 sm:p-5 text-white flex items-center justify-between gap-3 flex-shrink-0">
            <div>
              <h3 className="text-base sm:text-lg font-extrabold flex items-center gap-2">
                <Printer className="w-5 h-5 text-indigo-100" />
                <span>نموذج الاختبار المُجاب (مرتب حسب النوع مع التصحيح ورقم الصفحة)</span>
              </h3>
              <p className="text-xs text-indigo-100 mt-1">
                المرجع: {meta.fileName} • الصفحات {meta.startPage} إلى {meta.endPage} • العدد: {sortedQuestions.length} سؤال
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white transition-colors flex-shrink-0"
              aria-label="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Export Toolbar */}
          <div className="p-3 sm:p-4 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 flex flex-col gap-2 flex-shrink-0">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
              <button
                type="button"
                onClick={handlePdfDownload}
                disabled={isExportingPdf}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold text-xs sm:text-sm shadow-xs transition flex items-center gap-1.5"
              >
                {isExportingPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileDown className="w-4 h-4" />
                )}
                <span>{isExportingPdf ? 'جاري تجهيز PDF...' : 'حفظ ملف PDF'}</span>
              </button>

              <button
                type="button"
                onClick={handleExcelExport}
                disabled={isExportingExcel}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-xs sm:text-sm shadow-xs transition flex items-center gap-1.5"
              >
                {isExportingExcel ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4" />
                )}
                <span>تصدير Excel (.xlsx)</span>
              </button>

              <button
                type="button"
                onClick={() => downloadQuizAsWord(sortedQuestions, meta)}
                className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs sm:text-sm shadow-xs transition flex items-center gap-1.5"
              >
                <FileCode className="w-4 h-4" />
                <span>تصدير Word (.doc)</span>
              </button>

              <button
                type="button"
                onClick={() => downloadQuizAsText(sortedQuestions, meta)}
                className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs sm:text-sm shadow-xs transition flex items-center gap-1.5"
              >
                <FileText className="w-4 h-4" />
                <span>تصدير نصي (.txt)</span>
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600 font-bold text-xs sm:text-sm shadow-2xs transition flex items-center gap-1.5"
                title="طباعة مباشرة عبر المتصفح"
              >
                <Printer className="w-4 h-4" />
                <span>طباعة ورقية</span>
              </button>
            </div>

            {exportActionError && (
              <div className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl px-3 py-1.5">
                {exportActionError}
              </div>
            )}
          </div>

          {/* Scrollable Questions Body */}
          <div className="p-4 sm:p-6 overflow-y-auto flex-1">
            <QuestionListContent questions={sortedQuestions} />
          </div>
        </div>
      </div>

      {/* Hidden offscreen A4-width staging source for clean multi-page PDF capture */}
      <div
        ref={pdfSourceRef}
        aria-hidden="true"
        dir="rtl"
        style={{
          position: 'fixed',
          left: '-99999px',
          top: 0,
          width: '872px',
          backgroundColor: '#ffffff',
          color: '#0f172a',
          fontFamily: 'Tahoma, Arial, sans-serif',
          zIndex: -1,
        }}
      >
        <PdfDocumentList questions={sortedQuestions} />
      </div>

      {/* Print-only Sheet rendered via Portal into document.body */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div id="quiz-print-sheet" className="hidden print:block p-6 bg-white text-slate-900" dir="rtl">
            <div className="text-center border-b-2 border-slate-300 pb-4 mb-5">
              <h1 className="text-2xl font-extrabold text-indigo-800 mb-1">نموذج اختبار مُجاب</h1>
              <p className="text-sm text-slate-600">
                المرجع: {meta.fileName} &nbsp;|&nbsp; الصفحات: {meta.startPage} إلى {meta.endPage} &nbsp;|&nbsp; عدد الأسئلة: {sortedQuestions.length}
              </p>
            </div>
            <PdfDocumentList questions={sortedQuestions} />
          </div>,
          document.body
        )}
    </>
  );
};

export default AnsweredQuizModal;
