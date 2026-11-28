import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { Question, QuizConfig } from '../types';
import { QuestionType, questionTypeLabels } from '../types';
import { 
  Upload, 
  FileText, 
  ChevronLeft, 
  ChevronRight, 
  Bookmark, 
  Sparkles, 
  BookOpen, 
  RotateCcw, 
  Check, 
  Layers, 
  Clock, 
  Calculator, 
  HelpCircle,
  ArrowLeft,
  Library,
  Printer,
  Loader2
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import mammoth from 'mammoth';
import { detectMathContent, generateQuizQuestionsInBatches } from '../services/geminiService';
import { repairAlgebraicParentheses } from './MathText';
import { AnsweredQuizModal } from './AnsweredQuizModal';
import { isPptxFile, parsePptx, type PptxSlide } from '../services/pptxService';
export { isPptxFile };

// Helpers to identify PDF vs Word (.docx / .doc)
export const isDocxFile = (f: File | null | undefined): boolean => {
  if (!f) return false;
  const name = f.name.toLowerCase();
  return (
    name.endsWith('.docx') ||
    name.endsWith('.doc') ||
    f.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    f.type === 'application/msword'
  );
};

export const isPdfFile = (f: File | null | undefined): boolean => {
  if (!f) return false;
  return f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
};

// Configure the worker for pdf.js. This is crucial for performance and proper functioning in a web environment.
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.5.136/pdf.worker.mjs`;

interface QuizSetupProps {
  onGenerateQuiz: (config: QuizConfig, file: File) => void;
  onGenerateSummary: (content: string, includeExamples: boolean, file: File, startPage: number, endPage: number, pageImagesMap?: Record<number, string>) => void;
  onExtractExam: (images: string[], isMathMode: boolean, file: File) => void; // Changed signature to accept images
  onShowSavedQuizzes: () => void;
  error: string | null;
  persistedFile?: File | null;
  persistedStartPage?: number;
  persistedEndPage?: number;
}

// Tooltip Component
const Tooltip: React.FC<{ text: string; children: React.ReactNode; className?: string }> = ({ text, children, className = "" }) => {
  return (
    <div className={`group relative flex flex-col items-center ${className}`}>
      {children}
      <div className="absolute bottom-full mb-2 hidden flex-col items-center group-hover:flex z-50 pointer-events-none">
        <span className="relative z-10 p-2 text-xs leading-none text-white whitespace-nowrap bg-slate-900 rounded-lg shadow-xl border border-slate-700 max-w-xs text-center leading-relaxed font-sans">
          {text}
        </span>
        <div className="w-2 h-2 -mt-1 rotate-45 bg-slate-900"></div>
      </div>
    </div>
  );
};

const QUESTION_COUNT_OPTIONS = [
  { label: '5', val: 5 },
  { label: '10', val: 10 },
  { label: '15', val: 15 },
  { label: '20', val: 20 },
  { label: '25', val: 25 },
  { label: '30', val: 30 },
];

const DURATION_OPTIONS = [
  { label: 'حر', val: 0, badge: 'بلا حدود زمنية' },
  { label: '10 د', val: 10, badge: '10 دقائق' },
  { label: '15 د', val: 15, badge: '15 دقيقة' },
  { label: '30 د', val: 30, badge: '30 دقيقة' },
  { label: '45 د', val: 45, badge: '45 دقيقة' },
];

interface SteppedSliderProps {
  options: { label: string; val: number; badge?: string }[];
  value: number;
  onChange: (val: number) => void;
  ariaLabel: string;
}

const SteppedSlider: React.FC<SteppedSliderProps> = ({ options, value, onChange, ariaLabel }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const N = options.length;
  const exactIndex = options.findIndex(o => o.val === value);
  const hasExactMatch = exactIndex !== -1;

  let activeIndex = exactIndex;
  if (activeIndex === -1) {
    let closestDist = Infinity;
    let closestIdx = 0;
    options.forEach((opt, idx) => {
      const dist = Math.abs(opt.val - value);
      if (dist < closestDist) {
        closestDist = dist;
        closestIdx = idx;
      }
    });
    activeIndex = closestIdx;
  }

  const handlePointer = (clientX: number) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const offsetFromRight = rect.right - clientX;
    const ratio = Math.max(0, Math.min(0.999, offsetFromRight / rect.width));
    const targetIndex = Math.min(N - 1, Math.max(0, Math.floor(ratio * N)));
    onChange(options[targetIndex].val);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    handlePointer(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    handlePointer(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch (_) {}
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (activeIndex > 0) onChange(options[activeIndex - 1].val);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (activeIndex < N - 1) onChange(options[activeIndex + 1].val);
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChange(options[0].val);
    } else if (e.key === 'End') {
      e.preventDefault();
      onChange(options[N - 1].val);
    }
  };

  const thumbPositionPercent = ((activeIndex + 0.5) / N) * 100;
  const startTrackPercent = (0.5 / N) * 100;
  const activeFillWidthPercent = hasExactMatch ? (activeIndex / N) * 100 : 0;

  return (
    <div 
      className="w-full select-none focus:outline-none" 
      onKeyDown={handleKeyDown} 
      tabIndex={0} 
      role="slider" 
      aria-label={ariaLabel} 
      aria-valuenow={value}
      aria-valuemin={options[0].val}
      aria-valuemax={options[N - 1].val}
    >
      {/* Slider Interactive Track Area */}
      <div 
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative h-9 flex items-center cursor-pointer touch-none group"
      >
        {/* Full Track background (spans center of first chip to center of last chip) */}
        <div 
          className="absolute h-2 bg-slate-200 dark:bg-slate-700 rounded-full pointer-events-none"
          style={{
            right: `${startTrackPercent}%`,
            left: `${startTrackPercent}%`,
          }}
        />

        {/* Active Fill track */}
        <div 
          className="absolute h-2 bg-indigo-600 dark:bg-indigo-500 rounded-full transition-all duration-150 pointer-events-none"
          style={{
            right: `${startTrackPercent}%`,
            width: `${activeFillWidthPercent}%`,
          }}
        />

        {/* Discrete Tick Dots */}
        {options.map((_, i) => (
          <div
            key={i}
            className={`absolute top-1/2 -translate-y-1/2 w-2 h-2 rounded-full transition-colors pointer-events-none ${
              hasExactMatch && i <= activeIndex ? 'bg-indigo-600 dark:bg-indigo-400' : 'bg-slate-300 dark:bg-slate-600'
            }`}
            style={{
              right: `${((i + 0.5) / N) * 100}%`,
              transform: 'translate(50%, -50%)',
            }}
          />
        ))}

        {/* Circular Thumb Handle - Only highlighted when one of the preset chips matches */}
        {hasExactMatch && (
          <div 
            className={`absolute top-1/2 w-5 h-5 -translate-y-1/2 rounded-full bg-indigo-600 dark:bg-indigo-500 shadow-md border-2 border-white dark:border-slate-900 transition-all duration-150 flex items-center justify-center pointer-events-none ${
              isDragging ? 'scale-125 ring-4 ring-indigo-400/40' : 'group-hover:scale-110'
            }`}
            style={{
              right: `${thumbPositionPercent}%`,
              transform: 'translate(50%, -50%)',
            }}
          >
            <div className="w-1.5 h-1.5 rounded-full bg-white"></div>
          </div>
        )}
      </div>

      {/* Discrete Buttons Grid - Mathematically aligned with track above */}
      <div 
        className="grid gap-1.5 sm:gap-2 mt-1.5"
        style={{ gridTemplateColumns: `repeat(${N}, minmax(0, 1fr))` }}
      >
        {options.map((opt, i) => {
          const isSelected = hasExactMatch && i === activeIndex;
          return (
            <button
              key={opt.val}
              type="button"
              onClick={() => onChange(opt.val)}
              className={`py-1 sm:py-1.5 px-0.5 rounded-xl font-bold transition-all text-center flex items-center justify-center text-xs sm:text-sm ${
                isSelected 
                  ? 'bg-indigo-100 text-indigo-700 border border-indigo-300 dark:bg-indigo-950 dark:text-indigo-200 dark:border-indigo-600 shadow-xs scale-[1.02]' 
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/60'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};

const QuizSetup: React.FC<QuizSetupProps> = ({ onGenerateQuiz, onGenerateSummary, onExtractExam, onShowSavedQuizzes, error, persistedFile, persistedStartPage, persistedEndPage }) => {
  const [file, setFile] = useState<File | null>(null);
  // Removed studentName state
  const [startPage, setStartPage] = useState<number>(1);
  const [endPage, setEndPage] = useState<number>(10);
  const [numQuestions, setNumQuestions] = useState<number>(5);
  const [numQuestionsInput, setNumQuestionsInput] = useState<string>('5');
  const [durationMinutes, setDurationMinutes] = useState<number>(10);
  const [selectedQuestionTypes, setSelectedQuestionTypes] = useState<QuestionType[]>([
    QuestionType.MultipleChoice,
    QuestionType.TrueFalse,
  ]);
  const [includeExamples, setIncludeExamples] = useState<boolean>(false);
  
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [isParsingFile, setIsParsingFile] = useState<boolean>(false);
  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [answeredModalData, setAnsweredModalData] = useState<{
    questions: Question[];
    meta: { fileName: string; startPage: number; endPage: number };
  } | null>(null);
  const [isMathMode, setIsMathMode] = useState<boolean>(false);
  
  // Drag and Drop State
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [inputMode, setInputMode] = useState<'library' | 'upload'>('upload'); // Default to upload
  const [selectedLibraryGrade, setSelectedLibraryGrade] = useState<'5' | '8'>('5');
  const [isLoadingLibraryBook, setIsLoadingLibraryBook] = useState<boolean>(false);

  const LIBRARY_BOOKS_DATA: Record<string, { name: string; title: string; icon: string; size: string }[]> = {
    '5': [
      { name: 'كتاب التربية الإسلامية.pdf', title: 'التربية الإسلامية', icon: '📖', size: '7.6 MB' },
      { name: 'كتاب الدراسات الاجتماعية.pdf', title: 'الدراسات الاجتماعية', icon: '🌍', size: '9.4 MB' },
      { name: 'كتاب اللغة العربية.pdf', title: 'اللغة العربية', icon: '✍️', size: '4.8 MB' },
      { name: 'كتاب الرياضيات.pdf', title: 'الرياضيات', icon: '📐', size: '11.4 MB' },
      { name: 'كتاب العلوم والحياة.pdf', title: 'العلوم والحياة', icon: '🔬', size: '3.2 MB' },
    ],
    '8': [
      { name: 'كتاب التربية الإسلامية 8.pdf', title: 'التربية الإسلامية', icon: '📖', size: '8.6 MB' },
      { name: 'كتاب التكنولوجيا أول وحدتين 8.pdf', title: 'التكنولوجيا (أول وحدتين)', icon: '💻', size: '10.8 MB' },
      { name: 'كتاب الدراسات الاجتماعية 8.pdf', title: 'الدراسات الاجتماعية', icon: '🌍', size: '4.7 MB' },
      { name: 'كتاب العلوم 8.pdf', title: 'العلوم العامة', icon: '🧪', size: '7.5 MB' },
      { name: 'كتاب اللغة العربية 8.pdf', title: 'اللغة العربية', icon: '✍️', size: '8.8 MB' },
      { name: 'كتاب الرياضيات.pdf', title: 'الرياضيات', icon: '📐', size: '8.5 MB' },
    ]
  };

  const handleSelectLibraryBook = async (fileName: string, bookTitle: string) => {
    setIsLoadingLibraryBook(true);
    try {
      const grade = selectedLibraryGrade;
      const res = await fetch(`/Book/${grade}/${encodeURIComponent(fileName)}`);
      if (!res.ok) {
        throw new Error(`تعذر تحميل الكتاب من الخادم (رمز: ${res.status})`);
      }
      const blob = await res.blob();
      const fileObj = new File([blob], `${bookTitle} - الصف ${grade === '5' ? 'الخامس' : 'الثامن'}.pdf`, { type: 'application/pdf' });
      await processFile(fileObj);
    } catch (err: any) {
      console.error("Library book load error:", err);
      alert(`حدث خطأ أثناء تحميل الكتاب من المكتبة: ${err.message || 'خطأ غير معروف'}`);
    } finally {
      setIsLoadingLibraryBook(false);
    }
  };

  const [pdfDoc, setPdfDoc] = useState<any | null>(null);
  const [docxPages, setDocxPages] = useState<string[]>([]);
  const [docxContent, setDocxContent] = useState<string>('');
  const [pptxSlides, setPptxSlides] = useState<PptxSlide[]>([]);
  const [pptxSlideImagesMap, setPptxSlideImagesMap] = useState<Record<number, string>>({});
  const [pptxContent, setPptxContent] = useState<string>('');
  const [previewCurrentPage, setPreviewCurrentPage] = useState<number>(1);
  const [dragOffset, setDragOffset] = useState<number>(0);
  const [isDraggingPreview, setIsDraggingPreview] = useState<boolean>(false);
  const [clickEffectSide, setClickEffectSide] = useState<'right' | 'left' | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<any>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const isPointerDownRef = useRef<boolean>(false);
  const pointerStartPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const pointerStartTimeRef = useRef<number>(0);
  const lastPageTurnTimeRef = useRef<number>(0);
  const justSwipedRef = useRef<boolean>(false);

  // Safe page navigation with debounce to prevent duplicate events
  const turnPage = useCallback((direction: 'prev' | 'next') => {
    const now = Date.now();
    if (now - lastPageTurnTimeRef.current < 200) return;
    lastPageTurnTimeRef.current = now;

    if (direction === 'prev') {
      if (previewCurrentPage > 1) {
        setPreviewCurrentPage(prev => Math.max(1, prev - 1));
        setClickEffectSide('right');
        setTimeout(() => setClickEffectSide(null), 300);
      }
    } else {
      if (pageCount && previewCurrentPage < pageCount) {
        setPreviewCurrentPage(prev => Math.min(pageCount, prev + 1));
        setClickEffectSide('left');
        setTimeout(() => setClickEffectSide(null), 300);
      }
    }
  }, [previewCurrentPage, pageCount]);

  // Swipe & Drag Gestures (Mouse & Touch) + Click Navigation (Right = Previous Page, Left = Next Page)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    isPointerDownRef.current = true;
    pointerStartPosRef.current = { x: e.clientX, y: e.clientY };
    pointerStartTimeRef.current = Date.now();
    setDragOffset(0);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPointerDownRef.current) return;

    const deltaX = e.clientX - pointerStartPosRef.current.x;
    const deltaY = e.clientY - pointerStartPosRef.current.y;

    // Only start drag movement if pointer moved beyond micro-jitter threshold (8px)
    if (Math.hypot(deltaX, deltaY) > 8) {
      if (!isDraggingPreview) {
        setIsDraggingPreview(true);
      }

      // Dampen drag resistance when trying to swipe beyond ends
      let effectiveDelta = deltaX;
      if (pageCount && previewCurrentPage >= pageCount && deltaX > 0) {
        effectiveDelta = deltaX * 0.2;
      } else if (previewCurrentPage <= 1 && deltaX < 0) {
        effectiveDelta = deltaX * 0.2;
      }

      const clamped = Math.max(-120, Math.min(120, effectiveDelta));
      setDragOffset(clamped);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;
    setIsDraggingPreview(false);

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}

    const deltaX = e.clientX - pointerStartPosRef.current.x;
    const deltaY = e.clientY - pointerStartPosRef.current.y;
    const totalDist = Math.hypot(deltaX, deltaY);
    const elapsed = Date.now() - pointerStartTimeRef.current;

    setDragOffset(0);

    // 1. Horizontal swipe/drag gesture (threshold >= 35px, primarily horizontal)
    if (totalDist >= 35 && Math.abs(deltaX) > Math.abs(deltaY)) {
      justSwipedRef.current = true;
      setTimeout(() => { justSwipedRef.current = false; }, 300);

      if (deltaX > 0) {
        // Drag from Left to Right: Next Page
        turnPage('next');
      } else {
        // Drag from Right to Left: Previous Page
        turnPage('prev');
      }
      return;
    }

    // 2. Click / Tap on book sides
    // User request:
    // لو ضغطت على الكتاب من الايمن ينتقل للصفحة السابقة
    // ولو ضغطت على الكتاب من الجانب الايسر يفتح الصفحة التالية
    if (totalDist < 25 && elapsed < 800) {
      const containerRect = previewContainerRef.current?.getBoundingClientRect();
      if (containerRect) {
        const relativeX = e.clientX - containerRect.left;
        const isRightSide = relativeX >= (containerRect.width / 2);

        if (isRightSide) {
          // Right side clicked -> Previous Page (الصفحة السابقة)
          turnPage('prev');
        } else {
          // Left side clicked -> Next Page (الصفحة التالية)
          turnPage('next');
        }
      }
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;
    setIsDraggingPreview(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    setDragOffset(0);
  };

  useEffect(() => {
    if (!persistedFile) return;

    setFile(persistedFile);
    setPageCount(null);
    setPdfDoc(null);
    setDocxPages([]);
    setDocxContent('');
    setPptxSlides([]);
    setPptxSlideImagesMap({});
    setPptxContent('');
    setPreviewCurrentPage(1);
    setIsMathMode(detectMathContent('', persistedFile.name));
    
    // Handle PowerPoint presentation (.pptx)
    if (isPptxFile(persistedFile)) {
      setIsParsingFile(true);
      (async () => {
        try {
          const parsed = await parsePptx(persistedFile);
          if (parsed.slides.length > 0) {
            setPptxSlides(parsed.slides);
            setPptxSlideImagesMap(parsed.slideImagesMap);
            setPptxContent(parsed.fullText);
            setPageCount(parsed.totalSlides);
            setStartPage(persistedStartPage || 1);
            setEndPage(persistedEndPage && persistedEndPage <= parsed.totalSlides ? persistedEndPage : parsed.totalSlides);
          }
        } catch (err) {
          console.error("Error parsing persisted PPTX:", err);
        } finally {
          setIsParsingFile(false);
        }
      })();
      return;
    }

    if (isDocxFile(persistedFile)) {
      setIsParsingFile(true);
      (async () => {
        try {
          const arrayBuffer = await persistedFile.arrayBuffer();
          const result = await mammoth.extractRawText({ arrayBuffer });
          const rawText = result.value || '';
          if (rawText.trim()) {
            const paragraphs = rawText.split(/\n\s*\n/).filter(p => p.trim().length > 0);
            const pages: string[] = [];
            let currentPageText = '';
            let currentWordCount = 0;
            for (const para of paragraphs) {
              const words = para.trim().split(/\s+/).length;
              if (currentWordCount + words > 300 && currentPageText.length > 0) {
                pages.push(currentPageText.trim());
                currentPageText = para;
                currentWordCount = words;
              } else {
                currentPageText += (currentPageText ? '\n\n' : '') + para;
                currentWordCount += words;
              }
            }
            if (currentPageText.trim().length > 0) {
              pages.push(currentPageText.trim());
            }
            const totalPages = Math.max(1, pages.length);
            setDocxPages(pages);
            setDocxContent(rawText);
            setPageCount(totalPages);
            setStartPage(persistedStartPage || 1);
            setEndPage(persistedEndPage && persistedEndPage <= totalPages ? persistedEndPage : totalPages);
          }
        } catch (err) {
          console.error("Error parsing persisted Word file:", err);
        } finally {
          setIsParsingFile(false);
        }
      })();
      return;
    }

    if (!isPdfFile(persistedFile)) {
      return;
    }

    setIsParsingFile(true);

    const fileReader = new FileReader();
    fileReader.onload = async (event) => {
      try {
        if (event.target?.result) {
          const typedarray = new Uint8Array(event.target.result as ArrayBuffer);
          // Use CMaps and Standard Fonts to ensure Arabic text renders correctly
          const loadingTask = pdfjsLib.getDocument({
            data: typedarray,
            cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.5.136/cmaps/',
            cMapPacked: true,
            standardFontDataUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.5.136/standard_fonts/',
          });
          const pdf = await loadingTask.promise;
          setPageCount(pdf.numPages);
          setPdfDoc(pdf);
          setStartPage(persistedStartPage || 1);
          setEndPage(persistedEndPage && persistedEndPage <= pdf.numPages ? persistedEndPage : pdf.numPages);


        }
      } catch (err) {
        console.error("Error parsing persisted PDF:", err);
        setPdfDoc(null);
      }
    };
    fileReader.readAsArrayBuffer(persistedFile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persistedFile]);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;

    let isCancelled = false;

    const renderPage = async (pageNum: number) => {
      setIsParsingFile(true);
      try {
        const page = await pdfDoc.getPage(pageNum);
        
        if (isCancelled) return;

        const canvas = canvasRef.current!;
        const container = canvas.parentElement;
        if (!container) return;

        // Calculate scale to fit container width
        const desiredWidth = container.clientWidth || 340;
        const viewport = page.getViewport({ scale: 1 });
        const scale = desiredWidth / viewport.width;
        const scaledViewport = page.getViewport({ scale });
        
        // --- High DPI Support ---
        const outputScale = window.devicePixelRatio || 1;

        // Set dimensions based on scale (improves text sharpness)
        canvas.width = Math.floor(scaledViewport.width * outputScale);
        canvas.height = Math.floor(scaledViewport.height * outputScale);
        
        // Style dimensions must match the viewport size (CSS pixels)
        canvas.style.width = Math.floor(scaledViewport.width) + "px";
        canvas.style.height = Math.floor(scaledViewport.height) + "px";

        const context = canvas.getContext('2d');
        if (context) {
          // Reset transform to handle re-renders correctly
          context.setTransform(1, 0, 0, 1, 0, 0); 
          
          const transform = outputScale !== 1
            ? [outputScale, 0, 0, outputScale, 0, 0]
            : null;

          const renderContext = {
              canvasContext: context,
              transform: transform, // Apply High DPI transform
              viewport: scaledViewport
          };

          // Cancel any existing render task on this canvas context
          if (renderTaskRef.current) {
            try {
                renderTaskRef.current.cancel();
            } catch (e) {
                // Ignore cancellation errors
            }
          }

          const task = page.render(renderContext);
          renderTaskRef.current = task;

          await task.promise;
        }
      } catch(e: any) {
        if (e.name === 'RenderingCancelledException') {
            // This is expected when we cancel quickly
            return;
        }
        console.error("Failed to render page", e);
      } finally {
        if (!isCancelled) {
            setIsParsingFile(false);
        }
      }
    };

    renderPage(previewCurrentPage);

    let resizeTimer: any = null;
    const handleResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (!isCancelled) {
          renderPage(previewCurrentPage);
        }
      }, 150);
    };

    window.addEventListener('resize', handleResize);

    return () => {
        isCancelled = true;
        clearTimeout(resizeTimer);
        window.removeEventListener('resize', handleResize);
        if (renderTaskRef.current) {
            try {
                renderTaskRef.current.cancel();
            } catch (e) {}
        }
    };

  }, [pdfDoc, previewCurrentPage]);

  // Handle file selection from input or drop
  const processFile = async (selectedFile: File) => {
    setFile(selectedFile);
    setPageCount(null);
    setPdfDoc(null);
    setDocxPages([]);
    setDocxContent('');
    setPptxSlides([]);
    setPptxSlideImagesMap({});
    setPptxContent('');
    setPreviewCurrentPage(1);
    setIsMathMode(detectMathContent('', selectedFile.name));
    
    // Handle PowerPoint presentation (.pptx)
    if (isPptxFile(selectedFile)) {
      setIsParsingFile(true);
      try {
        const parsed = await parsePptx(selectedFile);
        if (parsed.slides.length === 0 || !parsed.fullText.trim()) {
          alert("تنبيه: ملف الباوربوينت فارغ أو لا يحتوي على شرائح نصوص.");
          setIsParsingFile(false);
          return;
        }

        setPptxSlides(parsed.slides);
        setPptxSlideImagesMap(parsed.slideImagesMap);
        setPptxContent(parsed.fullText);
        setFile(selectedFile);
        setPageCount(parsed.totalSlides);
        setStartPage(1);
        setEndPage(parsed.totalSlides);

        if (detectMathContent(parsed.fullText.slice(0, 2000), selectedFile.name)) {
          setIsMathMode(true);
        }
      } catch (err) {
        console.error("Error reading PPTX file:", err);
        alert("حدث خطأ أثناء قراءة ملف الباوربوينت (.pptx). يرجى التأكد من أن الملف سليم.");
      } finally {
        setIsParsingFile(false);
      }
      return;
    }

    // Handle Microsoft Word (.docx / .doc) documents
    if (isDocxFile(selectedFile)) {
      setIsParsingFile(true);
      try {
        const arrayBuffer = await selectedFile.arrayBuffer();
        const result = await mammoth.extractRawText({ arrayBuffer });
        const rawText = result.value || '';
        
        if (!rawText.trim()) {
          alert("تنبيه: ملف الوورد فارغ أو لا يحتوي على نصوص قابلة للقراءة.");
          setIsParsingFile(false);
          return;
        }



        // Intelligently chunk the text into logical pages of approx 300 words
        const paragraphs = rawText.split(/\n\s*\n/).filter(p => p.trim().length > 0);
        const pages: string[] = [];
        let currentPageText = '';
        let currentWordCount = 0;

        for (const para of paragraphs) {
          const words = para.trim().split(/\s+/).length;
          if (currentWordCount + words > 300 && currentPageText.length > 0) {
            pages.push(currentPageText.trim());
            currentPageText = para;
            currentWordCount = words;
          } else {
            currentPageText += (currentPageText ? '\n\n' : '') + para;
            currentWordCount += words;
          }
        }
        if (currentPageText.trim().length > 0) {
          pages.push(currentPageText.trim());
        }

        const totalPages = Math.max(1, pages.length);
        setDocxPages(pages);
        setDocxContent(rawText);
        setFile(selectedFile);
        setPageCount(totalPages);
        setStartPage(1);
        setEndPage(totalPages);

        if (detectMathContent(rawText.slice(0, 2000), selectedFile.name)) {
          setIsMathMode(true);
        }
      } catch (err) {
        console.error("Error reading Word file:", err);
        alert("حدث خطأ أثناء قراءة ملف Word (.docx). يرجى التأكد من أن الملف سليم.");
      } finally {
        setIsParsingFile(false);
      }
      return;
    }

    if (!isPdfFile(selectedFile)) {
      alert("يرجى اختيار ملف بصيغة PDF أو مستند Word (.docx).");
      return;
    }

    setIsParsingFile(true);

    try {
      const fileReader = new FileReader();
      fileReader.onload = async (event) => {
        try {
          if (event.target?.result) {
            const typedarray = new Uint8Array(event.target.result as ArrayBuffer);
            
            // Use CMaps and Standard Fonts to ensure Arabic text renders correctly
            const loadingTask = pdfjsLib.getDocument({
                data: typedarray,
                cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.5.136/cmaps/',
                cMapPacked: true,
                standardFontDataUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.5.136/standard_fonts/',
            });
            const pdf = await loadingTask.promise;
            
            // --- FIX: Ensure file object has correct size if it was 0 initially ---
            const finalFile = selectedFile.size === 0 ? new File([typedarray], selectedFile.name, { type: selectedFile.type }) : selectedFile;
            setFile(finalFile);

            setPageCount(pdf.numPages);
            setPdfDoc(pdf);
            setStartPage(1);
            setEndPage(pdf.numPages);

            try {
              const page1 = await pdf.getPage(1);
              const textContent = await page1.getTextContent();
              const sampleText = textContent.items.map((item: any) => item.str || '').join(' ');
              if (detectMathContent(sampleText, selectedFile.name)) {
                setIsMathMode(true);
              }
            } catch (e) {
              console.warn("Could not sample text:", e);
            }
          }
        } catch (err) {
          console.error("Detailed PDF parsing error:", err);
          setPdfDoc(null);
          setIsParsingFile(false);
          alert("حدث خطأ أثناء قراءة ملف PDF. يرجى التأكد من أن الملف سليم وغير تالف.");
        } finally {
            setIsParsingFile(false);
        }
      };
      fileReader.readAsArrayBuffer(selectedFile);
    } catch (err) {
      console.error("Error reading file:", err);
      setIsParsingFile(false);
      alert("حدث خطأ أثناء تحميل الملف.");
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
        await processFile(selectedFile);
    }
  };

  // Drag and Drop Handlers
  const handleDragOver = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      await processFile(e.dataTransfer.files[0]);
    }
  };
  
  const handleQuestionTypeChange = (type: QuestionType) => {
    if (type === QuestionType.Automatic) {
        // Toggle Automatic
        if (selectedQuestionTypes.includes(QuestionType.Automatic)) {
           // Turn OFF: Default to multiple choice and true/false
           setSelectedQuestionTypes([QuestionType.MultipleChoice, QuestionType.TrueFalse]);
        } else {
           // Turn ON: Clear others and set Automatic
           setSelectedQuestionTypes([QuestionType.Automatic]);
        }
    } else {
        // If Automatic is currently selected, deselect it when a manual type is clicked
        let newTypes = selectedQuestionTypes.filter(t => t !== QuestionType.Automatic);
        
        // Toggle the selected type
        if (newTypes.includes(type)) {
            newTypes = newTypes.filter(t => t !== type);
        } else {
            newTypes = [...newTypes, type];
        }
        
        // If user deselected everything, maybe default back to something or keep empty (validation handles empty)
        setSelectedQuestionTypes(newTypes);
    }
  };

  const extractText = async (): Promise<string | null> => {
    // If PowerPoint (.pptx) presentation
    if (pptxSlides && pptxSlides.length > 0) {
      const maxPage = pageCount || pptxSlides.length;
      const start = Math.max(1, startPage);
      const end = Math.min(Math.max(start, endPage), maxPage);
      let documentContent = '';
      for (let i = start; i <= end; i++) {
        const slide = pptxSlides[i - 1];
        documentContent += `--- شريحة ${i} ---\n` + (slide?.text || '') + '\n\n';
      }
      return documentContent.trim();
    }

    // If Word (.docx) document
    if (docxPages && docxPages.length > 0) {
      const maxPage = pageCount || docxPages.length;
      const start = Math.max(1, startPage);
      const end = Math.min(Math.max(start, endPage), maxPage);
      let documentContent = '';
      for (let i = start; i <= end; i++) {
        documentContent += `--- صفحة ${i} ---\n` + (docxPages[i - 1] || '') + '\n\n';
      }
      return documentContent.trim();
    }

    if (!pdfDoc) return null;
    let documentContent = '';
    // Safety check for page range
    const maxPage = pageCount || pdfDoc.numPages;
    const start = Math.max(1, startPage);
    const end = Math.min(Math.max(start, endPage), maxPage);

    for (let i = start; i <= end; i++) {
      try {
        const page = await pdfDoc.getPage(i);
        const textContent = await page.getTextContent();
        const rawPageText = textContent.items.map((item: any) => 'str' in item ? item.str : '').join(' ');
        const cleanedPageText = repairAlgebraicParentheses(rawPageText.normalize('NFC'));
        documentContent += `--- صفحة ${i} ---\n` + cleanedPageText + '\n\n';
      } catch (err) {
        console.error(`Error extracting text from page ${i}:`, err);
      }
    }
    return documentContent;
  };

  // Function to extract pages as Base64 Images (for Vision AI)
  const extractPagesAsImages = async (): Promise<string[]> => {
    // For PowerPoint presentations, return slide images if available
    if (pptxSlides && pptxSlides.length > 0) {
      const images: string[] = [];
      const maxPage = pageCount || pptxSlides.length;
      const start = Math.max(1, startPage);
      const end = Math.min(Math.max(start, endPage), maxPage);

      for (let i = start; i <= end; i++) {
        const slide = pptxSlides[i - 1];
        if (slide?.primaryImage) {
          const base64Data = slide.primaryImage.split(',')[1];
          if (base64Data) images.push(base64Data);
        }
      }
      if (images.length > 0) return images;
    }

    // For Word documents, generate high-resolution page preview images via 2D canvas
    if (docxPages && docxPages.length > 0) {
      const images: string[] = [];
      const maxPage = pageCount || docxPages.length;
      const start = Math.max(1, startPage);
      const end = Math.min(Math.max(start, endPage), maxPage);

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) return [];
      
      canvas.width = 1200;
      canvas.height = 1600;

      for (let i = start; i <= end; i++) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 30px sans-serif';
        ctx.textAlign = 'right';
        ctx.direction = 'rtl';
        ctx.fillText(`صفحة ${i}`, 1120, 80);

        ctx.font = '22px sans-serif';
        const pageText = docxPages[i - 1] || '';
        const lines = pageText.split('\n');
        let y = 140;
        for (const line of lines) {
          if (y > 1520) break;
          const words = line.split(' ');
          let curLine = '';
          for (const w of words) {
            const testLine = curLine ? curLine + ' ' + w : w;
            if (ctx.measureText(testLine).width > 1040) {
              ctx.fillText(curLine, 1120, y);
              y += 36;
              curLine = w;
              if (y > 1520) break;
            } else {
              curLine = testLine;
            }
          }
          if (curLine && y <= 1520) {
            ctx.fillText(curLine, 1120, y);
            y += 40;
          }
        }
        const base64Image = canvas.toDataURL('image/jpeg', 0.85);
        const base64Data = base64Image.split(',')[1];
        if (base64Data) images.push(base64Data);
      }
      return images;
    }

    if (!pdfDoc) return [];
    const images: string[] = [];
    const maxPage = pageCount || pdfDoc.numPages;
    const start = Math.max(1, startPage);
    const end = Math.min(Math.max(start, endPage), maxPage);

    // Create a temporary canvas
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    
    if (!context) return [];

    for (let i = start; i <= end; i++) {
      try {
        const page = await pdfDoc.getPage(i);
        // Scale 1.5 is usually good enough for OCR/Vision without being too huge
        const viewport = page.getViewport({ scale: 1.5 });
        
        canvas.width = viewport.width;
        canvas.height = viewport.height;

        const renderContext = {
            canvasContext: context,
            viewport: viewport
        };
        
        await page.render(renderContext).promise;
        
        // Convert to base64 JPEG
        const base64Image = canvas.toDataURL('image/jpeg', 0.85);
        // Remove the data URL prefix to get just the base64 string for Gemini
        const base64Data = base64Image.split(',')[1];
        if (base64Data) {
            images.push(base64Data);
        }
      } catch (err) {
        console.error(`Error rendering page ${i} to image:`, err);
      }
    }
    
    return images;
  };

  // Extracts page / slide images map so questions referencing figures or diagrams have visual assets
  const extractPageImagesMap = async (): Promise<Record<number, string>> => {
    const imagesMap: Record<number, string> = {};

    // 1. If PowerPoint: map slide number to its extracted embedded image
    if (pptxSlides && pptxSlides.length > 0) {
      const start = Math.max(1, startPage);
      const end = Math.min(Math.max(start, endPage), pptxSlides.length);
      for (let i = start; i <= end; i++) {
        const slide = pptxSlides[i - 1];
        if (slide?.primaryImage) {
          imagesMap[i] = slide.primaryImage;
        }
      }
      return imagesMap;
    }

    // 2. If PDF: render selected pages onto canvas
    if (pdfDoc) {
      const maxPage = pageCount || pdfDoc.numPages;
      const start = Math.max(1, startPage);
      const end = Math.min(Math.max(start, endPage), maxPage);

      const tempCanvas = document.createElement('canvas');
      const ctx = tempCanvas.getContext('2d');
      if (!ctx) return imagesMap;

      for (let i = start; i <= end; i++) {
        try {
          const page = await pdfDoc.getPage(i);
          const viewport = page.getViewport({ scale: 1.2 });
          tempCanvas.width = viewport.width;
          tempCanvas.height = viewport.height;
          await page.render({ canvasContext: ctx, viewport }).promise;
          imagesMap[i] = tempCanvas.toDataURL('image/jpeg', 0.85);
        } catch (err) {
          console.warn(`Could not render image for PDF page ${i}:`, err);
        }
      }
      return imagesMap;
    }

    return imagesMap;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid || !file) return;

    setIsExtracting(true);
    try {
      let documentContent = await extractText();
      const cleanText = documentContent ? documentContent.replace(/\s/g, '').replace(/---(صفحة|شريحة)\d+---/g, '') : '';

      // 1. Fast path: Normal documents with readable text (generates in 1-2 seconds)
      if (cleanText.length >= 20 && documentContent) {
        const isMath = detectMathContent(documentContent, file.name);
        setIsMathMode(isMath);

        onGenerateQuiz({
            fileName: file.name,
            documentContent,
            startPage,
            endPage,
            questionTypes: selectedQuestionTypes,
            numQuestions,
            durationMinutes,
            studentName: "طالب", 
            isMathMode: isMath,
        }, file);
        return;
      }

      // 2. Fallback path ONLY for scanned/image PDFs where text extraction yields no readable text
      try {
          const images = await extractPagesAsImages();
          if (images && images.length > 0) {
              documentContent = `--- مستند مسح ضوئي مصور يحتوي على ${images.length} صفحات ---`;
              const isMath = detectMathContent(documentContent, file.name);
              setIsMathMode(isMath);
              const pageImagesMap: Record<number, string> = {};
              images.forEach((img, idx) => {
                  pageImagesMap[startPage + idx] = `data:image/jpeg;base64,${img}`;
              });

              onGenerateQuiz({
                  fileName: file.name,
                  documentContent,
                  startPage,
                  endPage,
                  questionTypes: selectedQuestionTypes,
                  numQuestions,
                  durationMinutes,
                  studentName: "طالب", 
                  isMathMode: isMath,
                  pageImagesMap,
              }, file);
              return;
          }
      } catch (imgFallbackErr) {
          console.warn("Scanned PDF fallback extraction failed:", imgFallbackErr);
      }

      alert("تنبيه هام:\nيبدو أن هذا المستند فارغ أو غير مقروء.\n\nيرجى استخدام ملف PDF أو Word أو PowerPoint يحتوي على نصوص ومعلومات دراسية.");
    } catch (err) {
      console.error("Failed to extract text from file:", err);
      alert("حدث خطأ أثناء قراءة الملف. يرجى التأكد من أن الملف سليم.");
    } finally {
      setIsExtracting(false);
    }
  };

  const handleSummaryClick = async () => {
    if (!file || (!pdfDoc && docxPages.length === 0 && pptxSlides.length === 0)) return;
    setIsExtracting(true);
    try {
        let documentContent = await extractText();
        const cleanText = documentContent ? documentContent.replace(/\s/g, '').replace(/---(صفحة|شريحة)\d+---/g, '') : '';

        // 1. Fast path: Normal documents with readable text
        if (cleanText.length >= 20 && documentContent) {
            onGenerateSummary(documentContent, includeExamples, file, startPage, endPage);
            return;
        }

        // 2. Fallback path ONLY for scanned/image PDFs
        try {
            const images = await extractPagesAsImages();
            if (images && images.length > 0) {
                documentContent = `--- مستند مسح ضوئي مصور يحتوي على ${images.length} صفحات ---`;
                const pageImagesMap: Record<number, string> = {};
                images.forEach((img, idx) => {
                    pageImagesMap[startPage + idx] = `data:image/jpeg;base64,${img}`;
                });
                onGenerateSummary(documentContent, includeExamples, file, startPage, endPage, pageImagesMap);
                return;
            }
        } catch (imgFallbackErr) {
            console.warn("Scanned PDF summary fallback extraction failed:", imgFallbackErr);
        }

        alert("تنبيه هام:\nالملف فارغ أو لا يحتوي على نصوص قابلة للقراءة.\nلا يمكن تلخيص المحتوى.");
    } catch (err) {
        console.error("Failed to extract text for summary:", err);
        alert("فشل استخراج النص للتلخيص.");
    } finally {
        setIsExtracting(false);
    }
  };

  const handleExtractExamClick = async () => {
      if (!file || (!pdfDoc && docxPages.length === 0 && pptxSlides.length === 0)) {
          alert("يرجى رفع ملف أولاً.");
          return;
      }
      setIsExtracting(true);
      try {
          // For "Digitize Exam", we ALWAYS prefer visual extraction (images)
          // because even if there is text, layout and circling/checking are visual.
          const images = await extractPagesAsImages();
          
          if (images.length === 0) {
              alert("فشل في تحويل صفحات الملف إلى صور.");
              setIsExtracting(false);
              return;
          }
          
          let isMath = detectMathContent('', file.name);
          try {
              const textContent = await extractText();
              if (textContent) {
                  isMath = detectMathContent(textContent, file.name);
              }
          } catch (e) {
              // Ignore text extraction errors during exam digitize fallback
          }

          onExtractExam(images, isMath, file);

      } catch (err) {
          console.error("Failed to extract exam as images:", err);
          alert("حدث خطأ أثناء معالجة الصور من الملف.");
          setIsExtracting(false);
      }
  };

  const handleExportAnsweredQuiz = async () => {
    if (!file || isExporting) return;
    setIsExporting(true);
    setExportError(null);
    setExportProgress({ done: 0, total: numQuestions });

    try {
      let documentContent = await extractText();
      const cleanText = documentContent ? documentContent.replace(/\s/g, '').replace(/---(صفحة|شريحة)\d+---/g, '') : '';
      let pageImagesMap: Record<number, string> | undefined;

      if (cleanText.length < 20) {
        const images = await extractPagesAsImages();
        if (images && images.length > 0) {
          documentContent = `--- مستند مسح ضوئي مصور يحتوي على ${images.length} صفحات ---`;
          pageImagesMap = {};
          images.forEach((img, idx) => {
            pageImagesMap![startPage + idx] = `data:image/jpeg;base64,${img}`;
          });
        } else {
          setExportError("المستند فارغ أو لا يحتوي على نصوص قابلة للقراءة في نطاق الصفحات المحدد.");
          return;
        }
      }

      if (!documentContent) {
        setExportError("تعذر قراءة محتوى الملف.");
        return;
      }

      const { GoogleGenAI } = await import('@google/genai');
      const ai = process.env.API_KEY ? new GoogleGenAI({ apiKey: process.env.API_KEY }) : null;

      const config: QuizConfig = {
        fileName: file.name,
        documentContent,
        startPage,
        endPage,
        questionTypes: selectedQuestionTypes,
        numQuestions,
        durationMinutes,
        studentName: "طالب",
        isMathMode: detectMathContent(documentContent, file.name),
        pageImagesMap,
      };

      const questions = await generateQuizQuestionsInBatches({
        ai,
        config,
        onProgress: (done, total) => setExportProgress({ done, total }),
      });

      if (!Array.isArray(questions) || questions.length === 0) {
        throw new Error("لم يتم توليد الأسئلة.");
      }

      setAnsweredModalData({
        questions,
        meta: {
          fileName: file.name,
          startPage,
          endPage,
        },
      });
    } catch (err: any) {
      console.error("Export error:", err);
      setExportError(
        err?.message
          ? `حدث خطأ أثناء تجهيز الاختبار المُجاب: ${err.message}`
          : "حدث خطأ أثناء تجهيز الاختبار المُجاب. يرجى المحاولة مرة أخرى."
      );
    } finally {
      setIsExporting(false);
      setExportProgress(null);
    }
  };

  const handlePageChange = (setter: React.Dispatch<React.SetStateAction<number>>, value: string) => {
    const num = parseInt(value, 10);
    if (!isNaN(num)) {
      setter(num);
    }
  };

  const adjustPage = (setter: React.Dispatch<React.SetStateAction<number>>, amount: number) => {
    setter(prev => {
      const newValue = prev + amount;
      if (setter === setStartPage) {
        return Math.max(1, Math.min(newValue, endPage));
      } else { // setter === setEndPage
        return Math.max(startPage, Math.min(newValue, pageCount || newValue));
      }
    });
  };

  const isFormValid = file !== null && startPage > 0 && endPage >= startPage && selectedQuestionTypes.length > 0 && numQuestions > 0 && durationMinutes >= 0;
  
  const getButtonText = () => {
    if (isExtracting) return 'جاري فحص الملف...';
    if (isParsingFile) return 'جاري معالجة الملف...';
    return 'إنشاء اختبار';
  }

  const isAutoModeSelected = selectedQuestionTypes.includes(QuestionType.Automatic);

  return (
    <div className="p-4 sm:p-8 md:p-10 flex-grow flex flex-col justify-center">
      <form onSubmit={handleSubmit} className="space-y-8">
        
        {/* Step 1: File Upload & Library Section */}
        <div>
          <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-xl bg-indigo-50 dark:bg-indigo-950/80 text-indigo-600 dark:text-indigo-400 font-bold text-xs flex items-center justify-center border border-indigo-100 dark:border-indigo-900">
                1
              </span>
              <label className="text-base sm:text-lg font-bold text-slate-800 dark:text-slate-100">
                اختيار الكتاب أو المنهج الدراسي
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={onShowSavedQuizzes}
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 font-semibold px-3 py-1.5 rounded-xl hover:bg-indigo-50/80 dark:hover:bg-indigo-950/50 transition-colors border border-transparent hover:border-indigo-100 dark:hover:border-indigo-900"
              >
                <Bookmark className="w-4 h-4 text-indigo-500 dark:text-indigo-400" />
                <span>بنك الاختبارات المحفوظة</span>
              </button>
            </div>
          </div>

          {/* Active Selected Book Card (if a file is selected) */}
          {file && (
            <div className="flex flex-col sm:flex-row items-center justify-between w-full gap-3 p-3.5 bg-emerald-50/40 dark:bg-emerald-950/30 border border-emerald-300/80 dark:border-emerald-700/80 rounded-2xl mb-3 transition-all">
              <div className="flex items-center gap-3 text-right overflow-hidden">
                <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-900/80 text-emerald-700 dark:text-emerald-300 flex items-center justify-center flex-shrink-0 shadow-xs">
                  <FileText className="w-6 h-6" />
                </div>
                <div className="overflow-hidden">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-600 text-white">
                      الكتاب النشط
                    </span>
                    <p className="font-bold text-slate-800 dark:text-slate-100 text-xs sm:text-sm truncate max-w-xs sm:max-w-md">
                      {file.name}
                    </p>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 mt-1">
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">✓ جاهز لإنشاء الاختبار والتلخيص</span>
                    {pageCount && <span>• {pageCount} صفحة</span>}
                    {file.size > 0 && <span>• {(file.size / (1024 * 1024)).toFixed(1)} ميجابايت</span>}
{file.size === 0 && <span>• جاري حساب الحجم...</span>}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setFile(null);
                  setPdfDoc(null);
                  setPageCount(null);
                }}
                className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 border border-slate-200 dark:border-slate-700 shadow-xs hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:border-rose-200 transition-colors flex-shrink-0"
              >
                إلغاء واختيار كتاب آخر
              </button>
            </div>
          )}

          {/* Mode Switcher Tabs */}
          <div className="flex rounded-2xl bg-slate-100 dark:bg-slate-800 p-1 mb-4 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setInputMode('library')}
              className={`flex-1 py-2.5 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all ${
                inputMode === 'library'
                  ? 'bg-white dark:bg-slate-750 text-indigo-600 dark:text-indigo-400 shadow-xs border border-slate-200/60 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Library className="w-4 h-4 text-indigo-500" />
              <span>مكتبة الكتب المدرسية الجاهزة</span>
            </button>
            <button
              type="button"
              onClick={() => setInputMode('upload')}
              className={`flex-1 py-2.5 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all ${
                inputMode === 'upload'
                  ? 'bg-white dark:bg-slate-750 text-indigo-600 dark:text-indigo-400 shadow-xs border border-slate-200/60 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Upload className="w-4 h-4 text-indigo-500" />
              <span>رفع ملف خارجي (PDF / Word / PPTX)</span>
            </button>
          </div>

          {inputMode === 'library' ? (
            <div className="space-y-4 bg-slate-50/60 dark:bg-slate-800/40 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-700">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <span className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300">
                  اختر المرحلة الدراسية:
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedLibraryGrade('5')}
                    className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                      selectedLibraryGrade === '5'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    الصف الخامس
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedLibraryGrade('8')}
                    className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                      selectedLibraryGrade === '8'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    الصف الثامن
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
                {LIBRARY_BOOKS_DATA[selectedLibraryGrade].map((book) => {
                  const isCurrentBook = file && file.name.includes(book.title);
                  return (
                    <button
                      key={book.name}
                      type="button"
                      disabled={isLoadingLibraryBook}
                      onClick={() => handleSelectLibraryBook(book.name, book.title)}
                      className={`p-3.5 rounded-2xl border text-right transition-all flex items-start gap-3 group ${
                        isCurrentBook
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 shadow-xs'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-indigo-400 dark:hover:border-indigo-600 hover:shadow-sm'
                      }`}
                    >
                      <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center flex-shrink-0 text-lg group-hover:scale-105 transition-transform">
                        {book.icon}
                      </div>
                      <div className="overflow-hidden flex-grow">
                        <p className="font-bold text-xs sm:text-sm text-slate-800 dark:text-slate-100 truncate">
                          {book.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center justify-between">
                          <span>الصف {selectedLibraryGrade === '5' ? 'الخامس' : 'الثامن'}</span>
                          <span className="font-semibold text-indigo-600 dark:text-indigo-400">{book.size}</span>
                        </p>
                      </div>
                      {isCurrentBook && (
                        <div className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center flex-shrink-0 self-center">
                          <Check className="w-3 h-3" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {isLoadingLibraryBook && (
                <div className="p-4 bg-indigo-50/80 dark:bg-indigo-950/60 rounded-2xl border border-indigo-200 dark:border-indigo-800 text-center flex items-center justify-center gap-3 text-indigo-800 dark:text-indigo-200 text-sm">
                  <div className="w-5 h-5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
                  <span className="font-bold">جاري تحميل الكتاب ومعالجة صفحاته فوراً...</span>
                </div>
              )}
            </div>
          ) : (
            /* Upload Box */
            <Tooltip text="اضغط هنا لاختيار ملف PDF أو مستند Word (.docx) أو عرض PowerPoint (.pptx) أو اسحبه وأفلته في هذا المربع">
              <label
                htmlFor="file-upload"
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`flex flex-col items-center justify-center w-full min-h-[140px] p-4 transition-all duration-200 border-2 border-dashed rounded-2xl cursor-pointer select-none
                  ${isDragging 
                    ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40 scale-[1.01] shadow-md' 
                    : file 
                      ? 'border-emerald-300/80 dark:border-emerald-700/80 bg-emerald-50/20 dark:bg-emerald-950/20 hover:border-emerald-400 dark:hover:border-emerald-600' 
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-800/40 hover:bg-slate-50/80 dark:hover:bg-slate-800/80 hover:border-indigo-300 dark:hover:border-indigo-600'
                  }`}
              >
                {file ? (
                  <div className="flex flex-col sm:flex-row items-center justify-between w-full max-w-xl gap-3 p-2">
                    <div className="flex items-center gap-3 text-right">
                      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0 shadow-xs ${
                        isPptxFile(file)
                          ? 'bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300'
                          : isDocxFile(file)
                            ? 'bg-blue-100 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300'
                            : 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300'
                      }`}>
                        {isPptxFile(file) ? (
                          <span className="font-black text-xs tracking-tighter">PPTX</span>
                        ) : isDocxFile(file) ? (
                          <span className="font-black text-sm tracking-tighter">DOCX</span>
                        ) : (
                          <FileText className="w-6 h-6" />
                        )}
                      </div>
                      <div className="overflow-hidden">
                        <p className="font-bold text-slate-800 dark:text-slate-100 text-sm sm:text-base truncate max-w-xs sm:max-w-md">
                          {file.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 mt-0.5">
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">✓ تم تجهيز الملف</span>
                          {pageCount && <span>• {pageCount} {isPptxFile(file) ? 'شريحة' : isDocxFile(file) ? 'صفحة تقديرية' : 'صفحة'}</span>}
                          <span>• {(file.size / (1024 * 1024)).toFixed(1)} ميجابايت</span>
                        </p>
                      </div>
                    </div>

                    <span className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shadow-xs hover:text-indigo-600 dark:hover:text-indigo-400 hover:border-indigo-200 dark:hover:border-indigo-700 flex-shrink-0 transition-colors">
                      تغيير الملف
                    </span>
                  </div>
                ) : (
                  <div className="text-center pointer-events-none py-2">
                    <div className={`w-12 h-12 rounded-2xl mx-auto flex items-center justify-center mb-3 transition-colors ${isDragging ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'}`}>
                      <Upload className="w-6 h-6" />
                    </div>
                    <p className="text-sm sm:text-base font-bold text-slate-700 dark:text-slate-200">
                      {isDragging ? 'أفلت ملف الـ PDF أو Word أو PPTX هنا' : 'انقر لاختيار الكتاب أو المستند أو اسحبه وأفلته هنا'}
                    </p>
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                      يدعم المستندات والكتب بصيغة PDF ومستندات Word (.docx) وعروض PowerPoint (.pptx)
                    </p>
                  </div>
                )}
                <input 
                  id="file-upload" 
                  type="file" 
                  className="hidden" 
                  accept=".pdf,.docx,.doc,.pptx,.ppt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.ms-powerpoint" 
                  onChange={handleFileChange} 
                />
              </label>
            </Tooltip>
          )}

          {/* Math Mode indicator badge */}
          {isMathMode && (
            <div className="mt-2.5 flex items-center gap-2 px-3 py-2 bg-indigo-50/80 border border-indigo-100 rounded-xl text-xs text-indigo-800 animate-fade-in">
              <Calculator className="w-4 h-4 text-indigo-600 flex-shrink-0" />
              <span>
                <strong>نظام الرياضيات الذكي:</strong> تم الكشف عن رموز ومعادلات رياضية؛ سيتم صياغتها وتنسيقها برمجياً عبر LaTeX تلقائياً.
              </span>
            </div>
          )}
        </div>
           
        {(isParsingFile && !pdfDoc && docxPages.length === 0 && pptxSlides.length === 0) && (
           <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 text-center flex items-center justify-center gap-3 text-slate-600 text-sm">
              <div className="w-5 h-5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
              <span className="font-medium">جاري قراءة محتوى وصفحات المستند...</span>
           </div>
        )}

        {/* Document Preview (PDF Canvas, Word Page View, or PowerPoint Slide View) */}
        {(pdfDoc || docxPages.length > 0 || pptxSlides.length > 0) && pageCount && (
          <div className="p-4 bg-slate-50/70 dark:bg-slate-800/50 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 shadow-xs">
            {/* Header: Title, page count, and navigation tip */}
            <div className="flex items-center justify-between mb-3 px-1 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  {pptxSlides.length > 0 ? (
                    <span className="w-4 h-4 rounded bg-amber-600 text-white font-black text-[9px] flex items-center justify-center">P</span>
                  ) : docxPages.length > 0 ? (
                    <span className="w-4 h-4 rounded bg-blue-600 text-white font-black text-[9px] flex items-center justify-center">W</span>
                  ) : (
                    <BookOpen className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  )}
                  {pptxSlides.length > 0 ? 'معاينة شرائح PowerPoint' : docxPages.length > 0 ? 'معاينة صفحات مستند Word' : 'معاينة صفحات الكتاب'}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-200/60 dark:bg-slate-700/60 px-2 py-0.5 rounded-full font-semibold">
                  {pageCount} {pptxSlides.length > 0 ? 'شريحة' : docxPages.length > 0 ? 'صفحة تقديرية' : 'صفحة'}
                </span>
              </div>
              <div className="text-[11px] text-indigo-700 dark:text-indigo-300 bg-indigo-50/90 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-900/60 px-2.5 py-0.5 rounded-full font-medium flex items-center gap-1.5">
                <span>💡 انقر على يمين المستند للسابق، ويساره للتالي</span>
              </div>
            </div>

            {/* Centered Preview Frame */}
            <div className="flex justify-center items-center w-full py-1 overflow-hidden">
              <div
                ref={previewContainerRef}
                style={{
                  width: '70%',
                  maxWidth: '520px',
                  transform: `translateX(${dragOffset}px) rotate(${dragOffset * 0.02}deg)`,
                  transition: isDraggingPreview ? 'none' : 'transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1)',
                  touchAction: 'pan-y'
                }}
                className="group relative bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-md flex justify-center items-center overflow-hidden min-h-[200px] select-none cursor-pointer will-change-transform focus:outline-hidden focus:ring-2 focus:ring-indigo-500/40"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight') {
                    // Right arrow key -> Previous Page (RTL)
                    turnPage('prev');
                  } else if (e.key === 'ArrowLeft') {
                    // Left arrow key -> Next Page (RTL)
                    turnPage('next');
                  }
                }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerCancel}
              >
                {/* Visual click flash effect */}
                {clickEffectSide === 'right' && (
                  <div className="absolute inset-y-0 right-0 w-1/2 z-15 bg-indigo-500/15 pointer-events-none transition-opacity"></div>
                )}
                {clickEffectSide === 'left' && (
                  <div className="absolute inset-y-0 left-0 w-1/2 z-15 bg-indigo-500/15 pointer-events-none transition-opacity"></div>
                )}

                {/* Right Click Zone: Previous Page (الصفحة السابقة) */}
                <div
                  className="absolute inset-y-0 right-0 w-1/2 z-20 cursor-pointer flex items-center justify-end pr-2 sm:pr-3 transition-colors hover:bg-gradient-to-l hover:from-indigo-500/10 hover:to-transparent group/right"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (justSwipedRef.current) return;
                    turnPage('prev');
                  }}
                  title="الصفحة السابقة (انقر هنا)"
                  aria-label="الانتقال إلى الصفحة السابقة"
                >
                  <div className={`pointer-events-none transition-all duration-200 ${previewCurrentPage > 1 ? 'opacity-0 group-hover/right:opacity-100 translate-x-2 group-hover/right:translate-x-0' : 'opacity-0'}`}>
                    <span className="bg-slate-900/85 dark:bg-slate-800/95 text-white backdrop-blur-xs text-[11px] font-bold px-2.5 py-1 rounded-full shadow-md flex items-center gap-1">
                      <span>السابقة</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>

                {/* Left Click Zone: Next Page (الصفحة التالية) */}
                <div
                  className="absolute inset-y-0 left-0 w-1/2 z-20 cursor-pointer flex items-center justify-start pl-2 sm:pl-3 transition-colors hover:bg-gradient-to-r hover:from-indigo-500/10 hover:to-transparent group/left"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (justSwipedRef.current) return;
                    turnPage('next');
                  }}
                  title="الصفحة التالية (انقر هنا)"
                  aria-label="الانتقال إلى الصفحة التالية"
                >
                  <div className={`pointer-events-none transition-all duration-200 ${pageCount && previewCurrentPage < pageCount ? 'opacity-0 group-hover/left:opacity-100 -translate-x-2 group-hover/left:translate-x-0' : 'opacity-0'}`}>
                    <span className="bg-slate-900/85 dark:bg-slate-800/95 text-white backdrop-blur-xs text-[11px] font-bold px-2.5 py-1 rounded-full shadow-md flex items-center gap-1">
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>التالية</span>
                    </span>
                  </div>
                </div>

                {isParsingFile && (
                  <div className="absolute inset-0 bg-white/85 dark:bg-slate-900/85 backdrop-blur-xs flex items-center justify-center z-30">
                    <div className="w-8 h-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
                  </div>
                )}

                {/* Render PPTX slide, docx page text, or PDF canvas */}
                {pptxSlides.length > 0 ? (
                  <div className="w-full min-h-[220px] max-h-[380px] p-4 sm:p-5 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-sans text-xs sm:text-sm leading-relaxed overflow-y-auto text-right pointer-events-none select-none" dir="auto">
                    <div className="flex items-center justify-between pb-2 mb-3 border-b border-slate-100 dark:border-slate-800 text-[11px] text-slate-400">
                      <span className="flex items-center gap-1.5 font-bold text-amber-600 dark:text-amber-400">
                        <FileText className="w-3.5 h-3.5" />
                        عرض PowerPoint (.pptx)
                      </span>
                      <span className="font-mono bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 px-2 py-0.5 rounded-md text-[10px]">
                        شريحة {previewCurrentPage} من {pageCount}
                      </span>
                    </div>

                    {/* Show primary slide diagram/image if embedded in slide */}
                    {pptxSlides[previewCurrentPage - 1]?.primaryImage && (
                      <div className="mb-3 flex justify-center bg-slate-50 dark:bg-slate-800/40 p-2 rounded-xl border border-slate-100 dark:border-slate-800">
                        <img
                          src={pptxSlides[previewCurrentPage - 1]?.primaryImage}
                          alt={`صورة شريحة ${previewCurrentPage}`}
                          className="max-h-48 max-w-full object-contain rounded-lg shadow-2xs"
                        />
                      </div>
                    )}

                    <p className="whitespace-pre-line leading-relaxed text-slate-700 dark:text-slate-200">
                      {pptxSlides[previewCurrentPage - 1]?.text || '(شريحة تحتوي على رسم أو صورة توضيحية)'}
                    </p>
                  </div>
                ) : docxPages.length > 0 ? (
                  <div className="w-full min-h-[220px] max-h-[380px] p-4 sm:p-6 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-sans text-xs sm:text-sm leading-relaxed overflow-y-auto text-right pointer-events-none select-none" dir="auto">
                    <div className="flex items-center justify-between pb-2 mb-3 border-b border-slate-100 dark:border-slate-800 text-[11px] text-slate-400">
                      <span className="flex items-center gap-1.5 font-bold text-blue-600 dark:text-blue-400">
                        <FileText className="w-3.5 h-3.5" />
                        مستند Word (.docx)
                      </span>
                      <span className="font-mono bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded-md text-[10px]">
                        صفحة {previewCurrentPage} من {pageCount}
                      </span>
                    </div>
                    <p className="whitespace-pre-line leading-relaxed text-slate-700 dark:text-slate-200">
                      {docxPages[previewCurrentPage - 1] || 'صفحة فارغة'}
                    </p>
                  </div>
                ) : (
                  <canvas
                    ref={canvasRef}
                    className="max-w-full h-auto rounded-lg shadow-xs pointer-events-none block mx-auto"
                  ></canvas>
                )}
              </div>
            </div>
            
            {/* Interactive Navigation Controls */}
            <div className="flex items-center justify-between mt-3 gap-3 px-1">
               <button
                  type="button"
                  onClick={() => turnPage('prev')}
                  disabled={previewCurrentPage <= 1}
                  className="p-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-600 disabled:opacity-40 disabled:cursor-not-allowed shadow-xs transition-colors"
                  title="الصفحة السابقة"
                >
                  <ChevronRight className="w-4 h-4 text-slate-700 dark:text-slate-200" />
                </button>

                <div className="flex-grow flex items-center gap-3">
                   <span className="text-xs font-mono font-bold text-slate-400">1</span>
                   <input
                      type="range"
                      min="1"
                      max={pageCount}
                      value={previewCurrentPage}
                      onChange={(e) => setPreviewCurrentPage(parseInt(e.target.value))}
                      className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                    />
                    <span className="text-xs font-mono font-bold text-slate-400">{pageCount}</span>
                </div>

                <button
                  type="button"
                  onClick={() => turnPage('next')}
                  disabled={previewCurrentPage >= pageCount}
                  className="p-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-600 disabled:opacity-40 disabled:cursor-not-allowed shadow-xs transition-colors"
                  title="الصفحة التالية"
                >
                  <ChevronLeft className="w-4 h-4 text-slate-700 dark:text-slate-200" />
                </button>
            </div>
            
            <div className="flex items-center justify-center gap-3 mt-2.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              <button
                type="button"
                onClick={() => {
                  setStartPage(previewCurrentPage);
                  if (previewCurrentPage > endPage) {
                    setEndPage(previewCurrentPage);
                  }
                }}
                className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition-colors"
                title="جعل الصفحة الحالية بداية لنطاق الصفحات"
              >
                من
              </button>
              <span>
                صفحة المعاينة الحالية: <strong className="text-slate-800 dark:text-slate-200 font-bold">{previewCurrentPage}</strong> من {pageCount}
              </span>
              <button
                type="button"
                onClick={() => {
                  setEndPage(previewCurrentPage);
                  if (previewCurrentPage < startPage) {
                    setStartPage(previewCurrentPage);
                  }
                }}
                className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition-colors"
                title="جعل الصفحة الحالية نهاية لنطاق الصفحات"
              >
                إلى
              </button>
            </div>
          </div>
        )}
      
        {/* Step 2: Page Selector & Special Modes */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch bg-slate-50/60 dark:bg-slate-800/40 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
          
          {/* Page Range Column */}
          <div className="flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="w-6 h-6 rounded-lg bg-indigo-50 dark:bg-indigo-950/80 text-indigo-600 dark:text-indigo-400 font-bold text-xs flex items-center justify-center border border-indigo-100 dark:border-indigo-900">
                  2
                </span>
                <label className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100">
                  حدد نطاق الصفحات المطلوب
                </label>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                اختر الصفحات المحددة للاختبار أو التلخيص
              </p>

              <div className="flex items-center gap-3">
                {/* Start Page */}
                <div className="relative flex-1">
                  <span className="block text-[11px] font-semibold text-slate-400 dark:text-slate-400 mb-1">من صفحة</span>
                  <div className="relative flex items-center">
                    <button 
                      type="button" 
                      onClick={() => adjustPage(setStartPage, -1)} 
                      disabled={startPage <= 1} 
                      className="absolute left-1 w-7 h-7 flex items-center justify-center font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      value={startPage}
                      onChange={(e) => handlePageChange(setStartPage, e.target.value)}
                      onBlur={() => setStartPage(Math.max(1, Math.min(startPage, endPage)))}
                      className="w-full py-2 px-8 border border-slate-200 dark:border-slate-700 rounded-xl text-center font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 bg-white dark:bg-slate-900 text-sm"
                      min="1"
                      max={endPage}
                    />
                    <button 
                      type="button" 
                      onClick={() => adjustPage(setStartPage, 1)} 
                      disabled={startPage >= endPage} 
                      className="absolute right-1 w-7 h-7 flex items-center justify-center font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition"
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* End Page */}
                <div className="relative flex-1">
                  <span className="block text-[11px] font-semibold text-slate-400 dark:text-slate-400 mb-1">إلى صفحة</span>
                  <div className="relative flex items-center">
                    <button 
                      type="button" 
                      onClick={() => adjustPage(setEndPage, -1)} 
                      disabled={endPage <= startPage} 
                      className="absolute left-1 w-7 h-7 flex items-center justify-center font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      value={endPage}
                      onChange={(e) => handlePageChange(setEndPage, e.target.value)}
                      onBlur={() => setEndPage(Math.max(startPage, Math.min(endPage, pageCount || endPage)))}
                      className="w-full py-2 px-8 border border-slate-200 dark:border-slate-700 rounded-xl text-center font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 bg-white dark:bg-slate-900 text-sm"
                      min={startPage}
                      max={pageCount ?? undefined}
                    />
                    <button 
                      type="button" 
                      onClick={() => adjustPage(setEndPage, 1)} 
                      disabled={!pageCount || endPage >= pageCount} 
                      className="absolute right-1 w-7 h-7 flex items-center justify-center font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {pageCount && (
              <div className="flex items-center gap-2 mt-3 pt-2 border-t border-slate-200/60 dark:border-slate-700/60">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">خيارات سريعة:</span>
                <button
                  type="button"
                  onClick={() => { setStartPage(1); setEndPage(pageCount); }}
                  className="text-[11px] px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 font-medium transition-colors"
                >
                  كامل الملف ({pageCount})
                </button>
                {pageCount > 10 && (
                  <button
                    type="button"
                    onClick={() => { setStartPage(1); setEndPage(Math.min(10, pageCount)); }}
                    className="text-[11px] px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 font-medium transition-colors"
                  >
                    أول 10 صفحات
                  </button>
                )}
              </div>
            )}
          </div>
          
          {/* Quick Smart Actions: Summary & Re-Take Exam */}
          <div className="flex flex-col justify-between border-t lg:border-t-0 lg:border-r border-slate-200/80 dark:border-slate-700/80 pt-4 lg:pt-0 lg:pr-5">
            <div>
              <label className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 block mb-2">
                ميزات ذكية إضافية للصفحات المحددة
              </label>
              
              <div className="space-y-2.5">
                {/* Summary Action */}
                <div className="bg-amber-50/60 dark:bg-amber-950/30 rounded-xl border border-amber-200/80 dark:border-amber-900/60 p-2.5 flex items-center gap-2">
                  <Tooltip text="استخراج ملخص ذكي منظم للمفاهيم في هذه الصفحات" className="flex-grow">
                    <button
                      type="button"
                      onClick={handleSummaryClick}
                      disabled={!file || isExtracting}
                      className="w-full py-2 px-3 rounded-lg text-xs sm:text-sm font-bold text-amber-950 dark:text-amber-100 bg-amber-400 dark:bg-amber-500 hover:bg-amber-500 dark:hover:bg-amber-600 shadow-xs border border-amber-500/80 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 flex items-center justify-center gap-1.5"
                    >
                      <BookOpen className="w-4 h-4 text-amber-950 dark:text-amber-100" />
                      <span>تلخيص المحتوى</span>
                    </button>
                  </Tooltip>

                  <label className="flex items-center cursor-pointer bg-white dark:bg-slate-850 dark:bg-slate-900 px-2.5 py-2 rounded-lg border border-amber-300 dark:border-amber-800 shadow-xs hover:bg-amber-50 dark:hover:bg-slate-800 transition select-none flex-shrink-0">
                    <input 
                      type="checkbox" 
                      id="examplesCheckbox" 
                      checked={includeExamples}
                      onChange={(e) => setIncludeExamples(e.target.checked)}
                      className="w-3.5 h-3.5 text-amber-600 border-slate-300 rounded focus:ring-amber-500 ml-1.5 cursor-pointer"
                    />
                    <span className="text-slate-800 dark:text-slate-200 font-bold text-[11px]">شرح وأمثلة</span>
                  </label>
                </div>

                {/* Exam Digitizer & Export Answered Quiz */}
                <div className="flex items-center gap-2">
                  <Tooltip text="إذا كان لديك نموذج اختبار محلول وتريد إعادة حله إلكترونياً" className="flex-grow">
                    <button
                      type="button"
                      onClick={handleExtractExamClick}
                      disabled={!file || isExtracting || isExporting}
                      className="w-full py-2 px-2.5 rounded-xl text-xs font-bold text-purple-900 dark:text-purple-200 bg-purple-100 dark:bg-purple-950/60 hover:bg-purple-200 dark:hover:bg-purple-900/60 border border-purple-200 dark:border-purple-800 shadow-xs disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 flex items-center justify-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-purple-700 dark:text-purple-300" />
                      <span>{isExtracting ? 'جاري القراءة...' : 'اختبار ملف محلول'}</span>
                    </button>
                  </Tooltip>

                  <Tooltip text="توليد اختبار مُجاب مع التصحيح وأرقام الصفحات وتصديره (Excel / Word / نص / PDF)">
                    <button
                      type="button"
                      onClick={handleExportAnsweredQuiz}
                      disabled={!file || isExtracting || isExporting}
                      title="طباعة وتصدير اختبار مُجاب (Excel / Word / نص / PDF)"
                      className="py-2 px-3 rounded-xl text-xs font-bold text-indigo-900 dark:text-indigo-200 bg-indigo-100 dark:bg-indigo-950/60 hover:bg-indigo-200 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800 shadow-xs disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      {isExporting ? (
                        <Loader2 className="w-4 h-4 text-indigo-700 dark:text-indigo-300 animate-spin" />
                      ) : (
                        <Printer className="w-4 h-4 text-indigo-700 dark:text-indigo-300" />
                      )}
                      <span>
                        {isExporting
                          ? `جاري التجهيز${exportProgress && exportProgress.total > 0 ? ` (${exportProgress.done}/${exportProgress.total})` : '...'}`
                          : 'طباعة اختبار مُجاب'}
                      </span>
                    </button>
                  </Tooltip>
                </div>

                {exportError && (
                  <div className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl px-3 py-2 text-center">
                    {exportError}
                  </div>
                )}
              </div>
            </div>

            {!file && (
              <p className="text-[11px] text-amber-700 font-medium text-center mt-2">
                يرجى رفع ملف وتحديد الصفحات أولاً
              </p>
            )}
          </div>
        </div>

        {/* Step 3: Questions and Duration Section */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Number of Questions */}
          <div className="bg-slate-50/60 dark:bg-slate-850/60 dark:bg-slate-800/40 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-indigo-50 dark:bg-indigo-950/80 text-indigo-600 dark:text-indigo-400 font-bold text-xs flex items-center justify-center border border-indigo-100 dark:border-indigo-900">
                  3
                </span>
                <label className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100">
                  عدد الأسئلة
                </label>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={150}
                  value={numQuestionsInput}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setNumQuestionsInput(raw);
                    const parsed = parseInt(raw, 10);
                    if (!isNaN(parsed) && parsed >= 1) {
                      setNumQuestions(Math.min(150, parsed));
                    }
                  }}
                  onBlur={() => {
                    const parsed = parseInt(numQuestionsInput, 10);
                    const clamped = isNaN(parsed) ? numQuestions : Math.max(1, Math.min(150, parsed));
                    setNumQuestions(clamped);
                    setNumQuestionsInput(String(clamped));
                  }}
                  aria-label="إدخال عدد الأسئلة يدوياً (حتى 150)"
                  className={`w-16 text-center font-bold text-sm px-2 py-1 rounded-xl border transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500/30 ${
                    !QUESTION_COUNT_OPTIONS.some(o => o.val === numQuestions)
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs ring-2 ring-indigo-300 dark:ring-indigo-700'
                      : 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700'
                  }`}
                />
                <span className="font-bold text-sm px-2.5 py-1 rounded-xl bg-slate-700 dark:bg-slate-700 text-white shadow-xs">
                  سؤال
                </span>
              </div>
            </div>

            <SteppedSlider
              options={QUESTION_COUNT_OPTIONS}
              value={numQuestions}
              onChange={(val) => {
                setNumQuestions(val);
                setNumQuestionsInput(String(val));
              }}
              ariaLabel="اختيار عدد الأسئلة"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 text-center">
              يمكنك اختيار حتى 30 سؤالاً من الشريط، أو كتابة أي عدد آخر (مثل 100) في المربع أعلاه عند الحاجة
            </p>
          </div>

          {/* Quiz Duration */}
          <div className="bg-slate-50/60 dark:bg-slate-850/60 dark:bg-slate-800/40 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <label className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100">
                  مدة الاختبار
                </label>
              </div>

              <span className="font-bold text-sm px-3 py-1 rounded-xl bg-slate-800 dark:bg-slate-700 text-white shadow-xs">
                {durationMinutes === 0 ? 'بلا حدود زمنية' : `${durationMinutes} دقيقة`}
              </span>
            </div>

            <SteppedSlider
              options={DURATION_OPTIONS}
              value={durationMinutes}
              onChange={setDurationMinutes}
              ariaLabel="اختيار مدة الاختبار"
            />
          </div>
        </div>

        {/* Step 4: Question Types */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-indigo-50 dark:bg-indigo-950/80 text-indigo-600 dark:text-indigo-400 font-bold text-xs flex items-center justify-center border border-indigo-100 dark:border-indigo-900">
                4
              </span>
              <label className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100">
                أنواع الأسئلة المطلوبة
              </label>
            </div>
            
            {/* Automatic Mode Toggle */}
            <Tooltip text="دع الذكاء الاصطناعي يختار التوزيع الأمثل لأنواع الأسئلة بحسب المادة">
              <button
                type="button"
                onClick={() => handleQuestionTypeChange(QuestionType.Automatic)}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold transition-all border shadow-xs
                  ${isAutoModeSelected 
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-600 shadow-indigo-500/20' 
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-750'}`}
              >
                <Sparkles className={`w-3.5 h-3.5 ${isAutoModeSelected ? 'text-amber-300 animate-spin' : 'text-slate-400'}`} style={{ animationDuration: '4s' }} />
                <span>اختيار تلقائي ذكي</span>
                {isAutoModeSelected && <Check className="w-3.5 h-3.5 ml-0.5" />}
              </button>
            </Tooltip>
          </div>

          <div className={`grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 transition-all duration-300 ${isAutoModeSelected ? 'opacity-40 grayscale pointer-events-none' : ''}`}>
            {Object.values(QuestionType)
              .filter(type => type !== QuestionType.Automatic)
              .map(type => {
                const isSelected = selectedQuestionTypes.includes(type);
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => handleQuestionTypeChange(type)}
                    className={`p-3 rounded-xl border text-center transition-all flex flex-col items-center justify-center gap-1.5 min-h-[72px]
                      ${isSelected 
                        ? 'bg-indigo-50 dark:bg-indigo-950/70 border-indigo-400 dark:border-indigo-600 text-indigo-900 dark:text-indigo-200 shadow-xs' 
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/60 hover:border-slate-300 dark:hover:border-slate-600'}`}
                  >
                    <span className="font-bold text-xs sm:text-sm">{questionTypeLabels[type]}</span>
                    {isSelected ? (
                      <span className="w-4 h-4 rounded-full bg-indigo-600 dark:bg-indigo-500 text-white flex items-center justify-center text-[10px]">
                        <Check className="w-3 h-3" />
                      </span>
                    ) : (
                      <span className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-600"></span>
                    )}
                  </button>
                );
              })}
          </div>
        </div>

        {error && (
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-rose-700 text-center text-sm font-semibold">
            {error}
          </div>
        )}
        
        {/* Submit Button */}
        <div className="pt-2 border-t border-slate-100">
          <Tooltip text="ابدأ توليد الاختبار الذكي الآن" className="w-full">
            <button
              type="submit"
              disabled={!isFormValid || isParsingFile || isExtracting}
              className="w-full py-4 px-6 rounded-2xl shadow-lg shadow-indigo-600/20 text-lg font-bold text-white bg-gradient-to-r from-indigo-600 via-indigo-700 to-blue-600 hover:from-indigo-500 hover:to-blue-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/30 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 flex items-center justify-center gap-2 transform hover:-translate-y-0.5 active:translate-y-0"
            >
              <Sparkles className="w-5 h-5 text-amber-300 animate-pulse" />
              <span>{getButtonText()}</span>
              <ArrowLeft className="w-5 h-5 mr-1" />
            </button>
          </Tooltip>
        </div>
      </form>

      {answeredModalData && (
        <AnsweredQuizModal
          questions={answeredModalData.questions}
          meta={answeredModalData.meta}
          onClose={() => setAnsweredModalData(null)}
        />
      )}
    </div>
  );
};

export default QuizSetup;