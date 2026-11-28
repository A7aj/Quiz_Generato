
import React, { useState, useMemo } from 'react';
import type { LessonSummary } from '../types';
import { 
  Printer, 
  FileDown, 
  ArrowRight, 
  BookOpen, 
  Sparkles, 
  ZoomIn, 
  ZoomOut, 
  Lightbulb, 
  CheckCircle2,
  FileText
} from 'lucide-react';
import TeacherChat from './TeacherChat';

interface SummaryViewerProps {
  summaryData: LessonSummary[];
  onBack: () => void;
}

const SummaryViewer: React.FC<SummaryViewerProps> = ({ summaryData, onBack }) => {
  const [fontSize, setFontSize] = useState<number>(18);

  const getExportFilenameBase = () => {
    if (!summaryData || summaryData.length === 0) return 'ملخص_الدروس';
    const titles = summaryData.map(l => l.lessonTitle).join('_و_');
    const sanitized = titles.replace(/[\/\\?%*:|"<>]/g, '_').replace(/\s+/g, '_');
    return `ملخص_${sanitized.substring(0, 50)}`;
  };

  const getPrintTitle = () => {
    if (!summaryData || summaryData.length === 0) return 'ملخص الدروس';
    return summaryData.map(l => l.lessonTitle).join(' - ');
  };

  // Prepare context string for the chat
  const summaryContext = useMemo(() => {
    return summaryData.map(lesson => `
      الدرس: ${lesson.lessonTitle}
      النقاط:
      ${lesson.topics.map(t => `- ${t.summary}\n  (شرح: ${t.explanation || 'لا يوجد'})\n  (مثال: ${t.example || 'لا يوجد'})`).join('\n')}
    `).join('\n\n');
  }, [summaryData]);

  const increaseFontSize = () => {
    setFontSize(prev => Math.min(prev + 2, 32));
  };

  const decreaseFontSize = () => {
    setFontSize(prev => Math.max(prev - 2, 12));
  };

  // --------------------------------------------------------------------------------
  // Native Browser Printing (Window Method) - "Native Browser Printing"
  // --------------------------------------------------------------------------------
  const handlePrint = () => {
    // 1. Open a new window (Default to fullscreen dimensions)
    const width = window.screen.availWidth;
    const height = window.screen.availHeight;
    const printWindow = window.open('', '_blank', `width=${width},height=${height},left=0,top=0,menubar=no,toolbar=no,location=no,status=no,scrollbars=yes,resizable=yes`);
    
    if (!printWindow) {
      alert('يرجى السماح بالنوافذ المنبثقة (Pop-ups) لطباعة الملف.');
      return;
    }

    // 2. Build the complete HTML string with specific print styling
    const content = `
      <!DOCTYPE html>
      <html lang="ar" dir="rtl">
      <head>
        <meta charset="UTF-8">
        <title>${getPrintTitle()}</title>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800&display=swap" rel="stylesheet">
        <style>
          /* Print Settings */
          @page {
            size: A4;
            margin: 15mm 20mm;
          }
          @media print {
            body {
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
          }

          /* Global Styles */
          body {
            font-family: 'Tajawal', sans-serif;
            background: white;
            color: #1f2937;
            padding: 20px;
            direction: rtl;
            line-height: 1.6;
          }

          /* Header */
          .header {
            text-align: center;
            border-bottom: 2px solid #e5e7eb;
            padding-bottom: 20px;
            margin-bottom: 40px;
          }
          .header h1 {
            font-size: 32px;
            font-weight: 800;
            color: #111827;
            margin: 0;
          }
          .header p {
            font-size: 14px;
            color: #6b7280;
            margin-top: 8px;
          }

          /* Lesson Container */
          .lesson-container {
            margin-bottom: 30px;
            border: 1px solid #e5e7eb;
            border-radius: 12px;
            overflow: hidden;
            page-break-inside: avoid; /* Important for PDF */
            box-shadow: 0 1px 3px rgba(0,0,0,0.1);
          }

          /* Lesson Title */
          .lesson-header {
            background-color: #2563eb; /* Blue-600 */
            color: white;
            padding: 12px 20px;
            display: flex;
            align-items: center;
          }
          .lesson-badge {
            background: rgba(255,255,255,0.2);
            padding: 4px 10px;
            border-radius: 6px;
            font-size: 14px;
            font-weight: bold;
            margin-left: 12px;
            font-family: 'Tajawal', sans-serif;
          }
          .lesson-title-text {
            font-size: 20px;
            font-weight: 700;
            font-family: 'Tajawal', sans-serif;
          }

          /* Topics Area */
          .lesson-body {
            padding: 20px;
          }

          .topic-item {
            margin-bottom: 20px;
            padding-bottom: 20px;
            border-bottom: 1px solid #f3f4f6;
          }
          .topic-item:last-child {
            border-bottom: none;
            margin-bottom: 0;
            padding-bottom: 0;
          }

          /* Summary Text */
          .summary-text {
            font-size: 16px;
            font-weight: 700;
            color: #374151;
            text-align: justify;
            margin-bottom: 12px;
            line-height: 1.8;
            white-space: pre-line;
            font-family: 'Tajawal', sans-serif;
          }

          /* Explanation Box */
          .explanation-box {
            background-color: #fefce8; /* Yellow-50 */
            border: 1px solid #fef08a; /* Yellow-200 */
            border-right: 4px solid #eab308; /* Yellow-500 */
            border-radius: 8px;
            padding: 12px;
            margin-top: 10px;
          }
          .label-explanation {
            color: #854d0e; /* Yellow-800 */
            font-size: 12px;
            font-weight: 800;
            margin-bottom: 4px;
            display: block;
            font-family: 'Tajawal', sans-serif;
          }
          .text-explanation {
            font-family: 'Tajawal', sans-serif; /* Unified Font */
            font-size: 16px;
            color: #4b5563;
            line-height: 1.6;
            white-space: pre-line;
            font-weight: 500;
          }

          /* Example Box */
          .example-box {
            background-color: #f0fdf4; /* Green-50 */
            border: 1px dashed #22c55e; /* Green-500 */
            border-radius: 6px;
            padding: 10px;
            margin-top: 10px;
          }
          .label-example {
            color: #166534; /* Green-800 */
            font-size: 12px;
            font-weight: 800;
            display: block;
            margin-bottom: 2px;
            font-family: 'Tajawal', sans-serif;
          }
          .text-example {
            color: #1f2937;
            font-size: 15px;
            font-weight: 600;
            white-space: pre-line;
            font-family: 'Tajawal', sans-serif;
          }

          /* Footer */
          .footer {
            margin-top: 50px;
            text-align: center;
            font-size: 12px;
            color: #9ca3af;
            border-top: 1px solid #e5e7eb;
            padding-top: 20px;
            font-family: 'Tajawal', sans-serif;
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>ملخص المادة الدراسية</h1>
          <p>تم استخراج هذا الملخص تلقائياً بواسطة صانع الاختبارات الذكي</p>
        </div>

        ${summaryData.map((lesson, index) => `
          <div class="lesson-container">
            <div class="lesson-header">
              <span class="lesson-badge">درس ${index + 1}</span>
              <span class="lesson-title-text">${lesson.lessonTitle}</span>
            </div>
            <div class="lesson-body">
              ${lesson.topics.map(topic => `
                <div class="topic-item">
                  <div class="summary-text">${topic.summary}</div>
                  
                  ${topic.explanation ? `
                    <div class="explanation-box">
                      <span class="label-explanation">شرح / إجابة</span>
                      <div class="text-explanation">${topic.explanation}</div>
                    </div>
                  ` : ''}

                  ${topic.example ? `
                    <div class="example-box">
                      <span class="label-example">مثال:</span>
                      <span class="text-example">${topic.example}</span>
                    </div>
                  ` : ''}
                </div>
              `).join('')}
            </div>
          </div>
        `).join('')}

        <div class="footer">
          نهاية المستند
        </div>
      </body>
      </html>
    `;

    // 3. Write content
    printWindow.document.write(content);
    printWindow.document.close(); // Important for loading to finish

    // 4. Wait for resources (Fonts) to load, then print
    // The load event ensures Google Fonts are ready
    printWindow.onload = () => {
        setTimeout(() => {
            printWindow.focus();
            printWindow.print();
            // Optional: printWindow.close(); // Leaving it open is usually better for UX if print is cancelled
        }, 500); // Small buffer for rendering
    };
  };

  // --------------------------------------------------------------------------------
  // Export to Word
  // --------------------------------------------------------------------------------
  const handleExportWord = () => {
    // Note: Word does not support web fonts unless they are installed on the user's system.
    // We set a font stack that prioritizes Tajawal (if installed), then common Arabic sans-serifs.
    const header = `
      <html xmlns:o='urn:schemas-microsoft-com:office:office' 
            xmlns:w='urn:schemas-microsoft-com:office:word' 
            xmlns='http://www.w3.org/TR/REC-html40'>
      <head>
        <meta charset='utf-8'>
        <title>Summary</title>
        <style>
          body { 
            font-family: 'Tajawal', 'Segoe UI', 'Arial', sans-serif; 
            direction: rtl; 
            text-align: right; 
          }
          .lesson { border: 1px solid #ccc; padding: 10px; margin-bottom: 20px; }
          h2 { color: #2e59d9; font-size: 18pt; background: #f0f0f0; padding: 5px; }
          p.summary { font-size: 14pt; color: #333; white-space: pre-line; font-weight: bold; }
          .explanation { 
            color: #856404; 
            background-color: #fff3cd; 
            padding: 8px; 
            margin: 5px 0; 
            font-size: 13pt; 
            white-space: pre-line;
            border-right: 3px solid #eab308;
          }
          .example { 
            color: #155724; 
            background-color: #d4edda; 
            padding: 8px; 
            border: 1px dashed #c3e6cb; 
            white-space: pre-line; 
            font-size: 13pt;
          }
        </style>
      </head>
      <body>
    `;

    let bodyContent = `<h1>ملخص المادة الدراسية</h1><hr/>`;

    summaryData.forEach((lesson, index) => {
      bodyContent += `
        <div class="lesson">
          <h2>درس ${index + 1}: ${lesson.lessonTitle}</h2>
      `;
      
      lesson.topics.forEach(topic => {
        bodyContent += `<p class="summary"><strong>• </strong> ${topic.summary}</p>`;
        
        if (topic.explanation) {
          bodyContent += `<div class="explanation"><strong>شرح / إجابة:</strong><br/>${topic.explanation}</div>`;
        }
        
        if (topic.example) {
          bodyContent += `<div class="example"><strong>مثال:</strong><br/>${topic.example}</div>`;
        }
        bodyContent += `<br/>`;
      });

      bodyContent += `</div>`;
    });

    const footer = `</body></html>`;
    const sourceHTML = header + bodyContent + footer;

    const source = 'data:application/vnd.ms-word;charset=utf-8,' + encodeURIComponent(sourceHTML);
    
    const fileDownload = document.createElement("a");
    document.body.appendChild(fileDownload);
    fileDownload.href = source;
    fileDownload.download = `${getExportFilenameBase()}.doc`;
    fileDownload.click();
    document.body.removeChild(fileDownload);
  };

  return (
    <div className="p-4 sm:p-8 md:p-10 bg-slate-50/50 min-h-full">
      {/* Sticky Header with Controls */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 sticky top-0 backdrop-blur-md bg-white/90 z-20 py-4 px-4 sm:px-6 rounded-2xl border border-slate-200/80 shadow-xs gap-4">
        <div className="text-right w-full md:w-auto">
           <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <BookOpen className="w-4 h-4" />
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-800">ملخص ومفاهيم الدروس</h2>
           </div>
           <p className="text-xs sm:text-sm text-slate-500 mt-1 mr-10 flex items-center gap-1">
             <Sparkles className="w-3.5 h-3.5 text-amber-500" />
             تم إعداد وتلخيص المادة بواسطة الذكاء الاصطناعي بدقة متناهية
           </p>
        </div>
        
        {/* Actions & Controls */}
        <div className="flex flex-wrap items-center justify-end gap-2 w-full md:w-auto">
            {/* Font Size Zoom */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200">
                <button
                    onClick={decreaseFontSize}
                    className="p-2 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition"
                    title="تصغير حجم النص"
                >
                    <ZoomOut className="w-4 h-4" />
                </button>
                <span className="px-2 text-xs font-bold text-slate-500 font-mono">{fontSize}px</span>
                <button
                    onClick={increaseFontSize}
                    className="p-2 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition"
                    title="تكبير حجم النص"
                >
                    <ZoomIn className="w-4 h-4" />
                </button>
            </div>

            {/* Word Export Button */}
            <button 
                onClick={handleExportWord}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-50 text-blue-700 border border-blue-200/80 rounded-xl hover:bg-blue-100 transition shadow-xs text-xs sm:text-sm font-bold"
                title="تحميل كملف Word"
            >
                <FileDown className="w-4 h-4" />
                <span>تصدير Word</span>
            </button>

            {/* Print PDF Button */}
            <button 
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white text-slate-700 border border-slate-200 rounded-xl hover:bg-slate-50 transition shadow-xs text-xs sm:text-sm font-bold"
                title="طباعة أو تصدير PDF"
            >
                <Printer className="w-4 h-4 text-slate-500" />
                <span>طباعة / PDF</span>
            </button>

            <button 
                onClick={onBack}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl transition shadow-xs text-xs sm:text-sm font-bold"
            >
                <span>العودة</span>
                <ArrowRight className="w-4 h-4" />
            </button>
        </div>
      </div>

      {/* Lesson Summary Cards */}
      <div className="space-y-8 w-full max-w-4xl mx-auto">
        {summaryData.map((lesson, index) => (
          <div key={index} className="bg-white rounded-3xl shadow-xs overflow-hidden border border-slate-200/80">
            <div className="bg-gradient-to-r from-indigo-600 via-blue-600 to-indigo-700 px-6 py-4 flex items-center justify-between">
                <h3 className="text-lg sm:text-xl font-bold text-white flex items-center gap-3">
                    <span className="bg-white/20 px-3 py-1 rounded-xl text-xs font-extrabold backdrop-blur-xs">درس {index + 1}</span>
                    <span>{lesson.lessonTitle}</span>
                </h3>
            </div>
            
            <div className="p-6 sm:p-8 space-y-6">
                {lesson.topics.map((topic, tIndex) => (
                    <div key={tIndex} className="relative pr-4 border-r-2 border-indigo-200 hover:border-indigo-500 transition-colors duration-200">
                        <p 
                            className="text-slate-800 leading-relaxed font-semibold text-justify whitespace-pre-line"
                            style={{ fontSize: `${fontSize}px` }}
                        >
                            {topic.summary}
                        </p>
                        
                        {(topic.explanation || topic.example) && (
                            <div className="mt-3.5 space-y-2.5">
                                {topic.explanation && (
                                    <div className="bg-amber-50/70 rounded-2xl p-4 border border-amber-200/80 text-amber-950">
                                        <p className="text-xs font-bold text-amber-800 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                                            <Lightbulb className="w-3.5 h-3.5 text-amber-600" />
                                            <span>شرح وتبسيط المفهوم:</span>
                                        </p>
                                        <p 
                                            className="text-slate-700 leading-relaxed whitespace-pre-line text-sm"
                                            style={{ fontSize: `${Math.max(13, fontSize - 2)}px` }}
                                        >
                                            {topic.explanation}
                                        </p>
                                    </div>
                                )}
                                
                                {topic.example && (
                                    <div className="bg-emerald-50/70 rounded-2xl p-4 border border-emerald-200/80 text-emerald-950">
                                        <p className="text-xs font-bold text-emerald-800 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                            <span>مثال تطبيقي:</span>
                                        </p>
                                        <div 
                                            className="text-slate-800 font-medium bg-white p-3 rounded-xl border border-emerald-100 whitespace-pre-line text-sm"
                                            style={{ fontSize: `${Math.max(13, fontSize - 2)}px` }}
                                        >
                                            {topic.example}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                ))}
            </div>
          </div>
        ))}
      </div>
      
      <div className="mt-12 text-center text-slate-400 text-xs font-medium">
        <p>نهاية ملخص الدروس</p>
      </div>

      {/* Teacher Chat Component */}
      <TeacherChat summaryContext={summaryContext} />
    </div>
  );
};

export default SummaryViewer;
