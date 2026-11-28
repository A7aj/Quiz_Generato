import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { QuestionType, questionTypeLabels, type Question } from '../types';
import { sortQuestionsByType } from './geminiService';

export interface ExportMeta {
  fileName: string;
  startPage: number;
  endPage: number;
}

const OPTION_LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];

export const SECTION_TITLES: Record<string, string> = {
  [QuestionType.TrueFalse]: 'أسئلة الصواب والخطأ',
  [QuestionType.MultipleChoice]: 'أسئلة الاختيار من متعدد',
  [QuestionType.Definition]: 'أسئلة التعريفات',
  [QuestionType.Term]: 'أسئلة المصطلح العلمي',
  [QuestionType.Essay]: 'الأسئلة المقالية',
};

const sanitizeBaseFileName = (fileName: string): string => {
  const withoutExt = (fileName || 'اختبار').replace(/\.[^/.]+$/, '');
  return withoutExt.replace(/[\\/:*?"<>|]/g, '_').trim() || 'اختبار';
};

/**
 * Formats sourcePage into concise "(ص13)" label digits, e.g. "ص13".
 */
export const formatSourcePage = (sourcePage?: string): string => {
  if (!sourcePage) return '';
  const digits = String(sourcePage).replace(/[^\d\-–]/g, '').trim();
  if (digits) return `ص${digits}`;
  const cleaned = String(sourcePage).replace(/^(?:صفحة|ص|page|p)\s*[:.]?\s*/i, '').trim();
  return cleaned ? `ص${cleaned}` : '';
};

const isFalseAnswer = (answer?: string): boolean => {
  const norm = (answer || '').trim().toLowerCase();
  return norm === 'خطأ' || norm === 'خطا' || norm === 'false' || norm === 'f' || norm === 'خ';
};

const isTrueAnswer = (answer?: string): boolean => {
  const norm = (answer || '').trim().toLowerCase();
  return norm === 'صح' || norm === 'صحيح' || norm === 'true' || norm === 't' || norm === 'ص';
};

/**
 * Builds the concise answer summary suffix for True/False:
 * e.g. "صح (ص13)" or "خطأ؛ الصواب: الحسنة بعشر أمثالها (ص13)"
 */
export const formatTrueFalseVerdict = (q: Question): string => {
  const pageTag = formatSourcePage(q.sourcePage);
  const pageSuffix = pageTag ? ` (${pageTag})` : '';

  if (isFalseAnswer(q.answer)) {
    const cleanCorrection = (q.correction || '')
      .replace(/^(?:الصواب|التصحيح)\s*[:：]\s*/i, '')
      .trim();
    const verdict = cleanCorrection ? `خطأ؛ الصواب: ${cleanCorrection}` : 'خطأ';
    return `${verdict}${pageSuffix}`;
  }

  if (isTrueAnswer(q.answer)) {
    return `صح${pageSuffix}`;
  }

  return `${(q.answer || '').trim()}${pageSuffix}`;
};

const triggerBlobDownload = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};

/**
 * Strips $ delimiters for plain-text / Excel cells while keeping clean readable math.
 */
const toPlainText = (text?: string): string => {
  if (!text) return '';
  return String(text).replace(/\$/g, '').trim();
};

const escapeHtml = (str: string): string => {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
};

const escapeXml = (str: string): string => {
  return String(str)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
};

/**
 * Generates and downloads a real multi-page A4 RTL PDF from rendered DOM items
 * (preserving exact Arabic shaping, emojis, and KaTeX math without needing browser print popups).
 */
export const downloadQuizAsPdf = async (
  questions: Question[],
  meta: ExportMeta,
  sourceContainerEl?: HTMLElement | null
) => {
  const sortedQuestions = sortQuestionsByType(questions);
  const a4WidthPx = 960;
  const a4HeightPx = Math.round((a4WidthPx * 297) / 210); // ~1358px
  const pagePaddingX = 44;
  const pagePaddingY = 40;
  const contentMaxHeightPx = a4HeightPx - pagePaddingY * 2;

  // Build fallback DOM if sourceContainerEl wasn't provided
  let tempRoot: HTMLDivElement | null = null;
  let itemNodes: HTMLElement[] = [];

  if (sourceContainerEl) {
    itemNodes = Array.from(
      sourceContainerEl.querySelectorAll<HTMLElement>('.pdf-block-item')
    );
  }

  if (itemNodes.length === 0) {
    tempRoot = document.createElement('div');
    tempRoot.dir = 'rtl';
    tempRoot.style.cssText = `position:fixed;left:-99999px;top:0;width:${a4WidthPx - pagePaddingX * 2}px;background:#ffffff;color:#0f172a;font-family:Tahoma,Arial,sans-serif;box-sizing:border-box;`;
    let lastType: string | null = null;
    sortedQuestions.forEach((q, idx) => {
      if (q.type !== lastType) {
        lastType = q.type;
        const sec = document.createElement('div');
        sec.className = 'pdf-block-item';
        sec.style.cssText = 'font-weight:800;font-size:15px;color:#312e81;border-bottom:2px solid #c7d2fe;padding:6px 0 4px 0;margin-top:8px;margin-bottom:6px;';
        sec.textContent = SECTION_TITLES[q.type] || questionTypeLabels[q.type] || q.type;
        tempRoot!.appendChild(sec);
      }
      const card = document.createElement('div');
      card.className = 'pdf-block-item';
      card.style.cssText = 'border:1px solid #cbd5e1;border-radius:8px;padding:8px 12px;margin-bottom:8px;background:#ffffff;font-size:13px;line-height:1.65;';
      if (q.type === QuestionType.TrueFalse) {
        card.textContent = `${idx + 1}. ${toPlainText(q.question)} — ${formatTrueFalseVerdict(q)}`;
      } else {
        const optsHtml = Array.isArray(q.options) && q.options.length > 0
          ? `<div style="margin:5px 12px 5px 0;">${q.options
              .map((o, oi) => `<div><strong>${OPTION_LETTERS[oi] || oi + 1})</strong> ${escapeHtml(toPlainText(o))}</div>`)
              .join('')}</div>`
          : '';
        const pageTag = formatSourcePage(q.sourcePage);
        card.innerHTML = `<div><strong>${idx + 1}.</strong> ${escapeHtml(toPlainText(q.question))} ${pageTag ? `(${escapeHtml(pageTag)})` : ''}</div>${optsHtml}<div style="color:#065f46;font-weight:bold;">الإجابة الصحيحة: ${escapeHtml(toPlainText(q.answer))} ${pageTag ? `(${escapeHtml(pageTag)})` : ''}</div>`;
      }
      tempRoot!.appendChild(card);
    });
    document.body.appendChild(tempRoot);
    itemNodes = Array.from(tempRoot.querySelectorAll<HTMLElement>('.pdf-block-item'));
  }

  // Staging A4 container for clean page-by-page rendering
  const stagePage = document.createElement('div');
  stagePage.dir = 'rtl';
  stagePage.lang = 'ar';
  stagePage.style.cssText = `position:fixed;left:-99999px;top:0;width:${a4WidthPx}px;min-height:${a4HeightPx}px;padding:${pagePaddingY}px ${pagePaddingX}px;background:#ffffff;color:#0f172a;font-family:Tahoma,Arial,sans-serif;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;`;
  document.body.appendChild(stagePage);

  try {
    const createHeaderClone = (pageNumber: number) => {
      const header = document.createElement('div');
      header.style.cssText = 'text-align:center;border-bottom:2px solid #cbd5e1;padding-bottom:8px;margin-bottom:12px;';
      header.innerHTML =
        pageNumber === 1
          ? `<h1 style="margin:0 0 4px 0;font-size:19px;font-weight:800;color:#312e81;">نموذج اختبار مُجاب</h1>
             <div style="font-size:12px;color:#475569;">المرجع: ${escapeHtml(meta.fileName)} &nbsp;|&nbsp; الصفحات: ${meta.startPage} إلى ${meta.endPage} &nbsp;|&nbsp; عدد الأسئلة: ${sortedQuestions.length}</div>`
          : `<div style="font-size:11.5px;color:#64748b;display:flex;justify-content:space-between;">
               <span>نموذج اختبار مُجاب — ${escapeHtml(meta.fileName)}</span>
               <span>تابع (${sortedQuestions.length} سؤالاً)</span>
             </div>`;
      return header;
    };

    const createFooterClone = (pageNumber: number, totalPagesPlaceholder?: string) => {
      const footer = document.createElement('div');
      footer.style.cssText = 'text-align:center;font-size:11px;color:#94a3b8;padding-top:8px;border-top:1px solid #e2e8f0;margin-top:8px;';
      footer.textContent = totalPagesPlaceholder
        ? `صفحة ${pageNumber} من ${totalPagesPlaceholder}`
        : `صفحة ${pageNumber}`;
      return footer;
    };

    // Group itemNodes into A4 pages cleanly by measuring actual rendered height
    const pagesItems: HTMLElement[][] = [];
    let currentBucket: HTMLElement[] = [];

    // Measure header heights (page 1 vs subsequent pages) + footer
    stagePage.innerHTML = '';
    const firstHeader = createHeaderClone(1);
    const nextHeader = createHeaderClone(2);
    const sampleFooter = createFooterClone(1);
    stagePage.appendChild(firstHeader);
    const firstHeaderH = firstHeader.offsetHeight + 12;
    stagePage.innerHTML = '';
    stagePage.appendChild(nextHeader);
    const nextHeaderH = nextHeader.offsetHeight + 12;
    stagePage.innerHTML = '';
    stagePage.appendChild(sampleFooter);
    const footerH = sampleFooter.offsetHeight + 10;

    const getMaxBodyHeight = (pageIdx: number) =>
      contentMaxHeightPx - (pageIdx === 0 ? firstHeaderH : nextHeaderH) - footerH;

    let currentBodyH = 0;
    for (const node of itemNodes) {
      const nodeHeight = Math.ceil(node.getBoundingClientRect().height || node.offsetHeight || 50) + 8;
      const limit = getMaxBodyHeight(pagesItems.length);

      if (currentBucket.length > 0 && currentBodyH + nodeHeight > limit) {
        pagesItems.push(currentBucket);
        currentBucket = [];
        currentBodyH = 0;
      }

      currentBucket.push(node);
      currentBodyH += nodeHeight;
    }
    if (currentBucket.length > 0) {
      pagesItems.push(currentBucket);
    }

    const totalPages = Math.max(1, pagesItems.length);
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    for (let pIdx = 0; pIdx < totalPages; pIdx++) {
      stagePage.innerHTML = '';
      const topWrapper = document.createElement('div');
      topWrapper.appendChild(createHeaderClone(pIdx + 1));

      const bodyWrapper = document.createElement('div');
      bodyWrapper.style.cssText = 'display:block;';
      const bucket = pagesItems[pIdx] || [];
      bucket.forEach((node) => {
        const cloned = node.cloneNode(true) as HTMLElement;
        bodyWrapper.appendChild(cloned);
      });
      topWrapper.appendChild(bodyWrapper);

      stagePage.appendChild(topWrapper);
      stagePage.appendChild(createFooterClone(pIdx + 1, String(totalPages)));

      const canvas = await html2canvas(stagePage, {
        scale: 1.8,
        useCORS: true,
        backgroundColor: '#ffffff',
        width: a4WidthPx,
        windowWidth: a4WidthPx,
        logging: false,
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.92);
      if (pIdx > 0) {
        pdf.addPage();
      }
      const pdfWidth = 210;
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, Math.min(297, pdfHeight));
    }

    const pdfBlob = pdf.output('blob');
    triggerBlobDownload(pdfBlob, `اختبار_مجاب_${sanitizeBaseFileName(meta.fileName)}.pdf`);
  } finally {
    if (stagePage.parentNode) stagePage.parentNode.removeChild(stagePage);
    if (tempRoot && tempRoot.parentNode) tempRoot.parentNode.removeChild(tempRoot);
  }
};

/**
 * Exports answered quiz as a clean UTF-8 .txt file grouped by question type:
 * All True/False consecutively, then Multiple Choice, etc.
 */
export const downloadQuizAsText = (questions: Question[], meta: ExportMeta) => {
  const sortedQuestions = sortQuestionsByType(questions);
  const lines: string[] = [];
  lines.push('نموذج اختبار مُجاب (للقراءة والمراجعة)');
  lines.push(`المرجع: ${meta.fileName} | النطاق: من صفحة ${meta.startPage} إلى ${meta.endPage} | عدد الأسئلة: ${sortedQuestions.length}`);
  lines.push('============================================================');
  lines.push('');

  let lastType: string | null = null;
  sortedQuestions.forEach((q, idx) => {
    if (q.type !== lastType) {
      lastType = q.type;
      const secTitle = SECTION_TITLES[q.type] || questionTypeLabels[q.type] || q.type;
      lines.push(`--- ${secTitle} ---`);
      lines.push('');
    }

    const num = idx + 1;
    const pageTag = formatSourcePage(q.sourcePage);
    const pageSuffix = pageTag ? ` (${pageTag})` : '';

    if (q.type === QuestionType.TrueFalse) {
      lines.push(`${num}. ${toPlainText(q.question)} — ${formatTrueFalseVerdict(q)}`);
      lines.push('');
      return;
    }

    lines.push(`${num}. ${toPlainText(q.question)}${pageSuffix}`);
    if (Array.isArray(q.options) && q.options.length > 0) {
      q.options.forEach((opt, oi) => {
        const letter = OPTION_LETTERS[oi] || String(oi + 1);
        lines.push(`   ${letter}) ${toPlainText(opt)}`);
      });
    }
    lines.push(`   الإجابة الصحيحة: ${toPlainText(q.answer)}${pageSuffix}`);
    lines.push('');
  });

  const content = '\ufeff' + lines.join('\n');
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  triggerBlobDownload(blob, `اختبار_مجاب_${sanitizeBaseFileName(meta.fileName)}.txt`);
};

/**
 * Exports answered quiz as an RTL Word (.doc) document grouped by question type.
 */
export const downloadQuizAsWord = (questions: Question[], meta: ExportMeta) => {
  const sortedQuestions = sortQuestionsByType(questions);
  let lastType: string | null = null;

  const blocksHtml = sortedQuestions
    .map((q, idx) => {
      let sectionHtml = '';
      if (q.type !== lastType) {
        lastType = q.type;
        const secTitle = SECTION_TITLES[q.type] || questionTypeLabels[q.type] || q.type;
        sectionHtml = `<h2 class="sec-title">${escapeHtml(secTitle)}</h2>`;
      }

      const num = idx + 1;
      const pageTag = formatSourcePage(q.sourcePage);
      const pageBadge = pageTag ? ` <span class="page-ref">(${escapeHtml(pageTag)})</span>` : '';

      if (q.type === QuestionType.TrueFalse) {
        const isFalse = isFalseAnswer(q.answer);
        const cleanCorrection = (q.correction || '')
          .replace(/^(?:الصواب|التصحيح)\s*[:：]\s*/i, '')
          .trim();
        const verdictText = isFalse
          ? cleanCorrection
            ? `خطأ؛ الصواب: ${escapeHtml(toPlainText(cleanCorrection))}`
            : 'خطأ'
          : isTrueAnswer(q.answer)
            ? 'صح'
            : escapeHtml(toPlainText(q.answer));

        return `
          ${sectionHtml}
          <div class="q-item tf-item">
            <p class="q-line">
              <strong>${num}.</strong> ${escapeHtml(toPlainText(q.question))}
              <span class="verdict ${isFalse ? 'verdict-false' : 'verdict-true'}"> — ${verdictText}</span>${pageBadge}
            </p>
          </div>
        `;
      }

      const typeLabel = questionTypeLabels[q.type] || q.type;
      const optionsHtml =
        Array.isArray(q.options) && q.options.length > 0
          ? `<div class="options">${q.options
              .map((opt, oi) => {
                const letter = OPTION_LETTERS[oi] || String(oi + 1);
                return `<div class="opt"><strong>${letter})</strong> ${escapeHtml(toPlainText(opt))}</div>`;
              })
              .join('')}</div>`
          : '';

      return `
        ${sectionHtml}
        <div class="q-item">
          <div class="q-type">${escapeHtml(typeLabel)}</div>
          <p class="q-line"><strong>${num}.</strong> ${escapeHtml(toPlainText(q.question))}${pageBadge}</p>
          ${optionsHtml}
          <div class="answer-line">الإجابة الصحيحة: <strong>${escapeHtml(toPlainText(q.answer))}</strong>${pageBadge}</div>
        </div>
      `;
    })
    .join('');

  const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:w="urn:schemas-microsoft-com:office:word"
          xmlns="http://www.w3.org/TR/REC-html40"
          dir="rtl" lang="ar">
    <head>
      <meta charset="UTF-8">
      <title>اختبار مجاب - ${escapeHtml(meta.fileName)}</title>
      <style>
        body { font-family: "Traditional Arabic", "Tahoma", Arial, sans-serif; direction: rtl; color: #1e293b; line-height: 1.75; padding: 24px; }
        h1 { text-align: center; color: #312e81; font-size: 20pt; margin-bottom: 4px; }
        .meta { text-align: center; color: #475569; font-size: 11pt; border-bottom: 2px solid #cbd5e1; padding-bottom: 10px; margin-bottom: 20px; }
        .sec-title { color: #312e81; font-size: 14pt; border-bottom: 2px solid #c7d2fe; padding-bottom: 4px; margin: 18px 0 10px 0; }
        .q-item { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 14px; margin-bottom: 12px; background: #ffffff; page-break-inside: avoid; }
        .tf-item { background: #f8fafc; }
        .q-type { font-size: 9.5pt; color: #4f46e5; font-weight: bold; margin-bottom: 3px; }
        .q-line { margin: 0 0 6px 0; font-size: 13pt; }
        .verdict { font-weight: bold; }
        .verdict-true { color: #047857; }
        .verdict-false { color: #b91c1c; }
        .page-ref { color: #4f46e5; font-weight: bold; font-size: 11pt; }
        .options { margin-right: 18px; margin-bottom: 8px; }
        .opt { font-size: 12pt; margin-bottom: 3px; color: #334155; }
        .answer-line { background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; padding: 5px 10px; border-radius: 4px; font-size: 12pt; display: inline-block; }
      </style>
    </head>
    <body>
      <h1>نموذج اختبار مُجاب</h1>
      <div class="meta">المرجع: ${escapeHtml(meta.fileName)} &nbsp;|&nbsp; الصفحات: ${meta.startPage} إلى ${meta.endPage} &nbsp;|&nbsp; عدد الأسئلة: ${sortedQuestions.length}</div>
      ${blocksHtml}
    </body>
    </html>
  `;

  const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
  triggerBlobDownload(blob, `اختبار_مجاب_${sanitizeBaseFileName(meta.fileName)}.doc`);
};

const colNumberToName = (col: number): string => {
  let name = '';
  let n = col;
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
};

/**
 * Generates and downloads a genuine RTL Excel (.xlsx) workbook using JSZip (OOXML),
 * grouped by question type.
 */
export const downloadQuizAsExcel = async (questions: Question[], meta: ExportMeta) => {
  const sortedQuestions = sortQuestionsByType(questions);
  const headers = [
    '#',
    'نوع السؤال',
    'السؤال',
    'الخيار أ',
    'الخيار ب',
    'الخيار ج',
    'الخيار د',
    'الإجابة الصحيحة',
    'التصحيح (الصواب)',
    'رقم الصفحة',
  ];

  const rows: (string | number)[][] = [headers];

  sortedQuestions.forEach((q, idx) => {
    const opts = Array.isArray(q.options) ? q.options : [];
    const typeLabel = questionTypeLabels[q.type] || q.type;
    const isTf = q.type === QuestionType.TrueFalse;
    const cleanCorrection = isTf && isFalseAnswer(q.answer)
      ? (q.correction || '').replace(/^(?:الصواب|التصحيح)\s*[:：]\s*/i, '').trim()
      : '';
    const pageTag = formatSourcePage(q.sourcePage);

    rows.push([
      idx + 1,
      typeLabel,
      toPlainText(q.question),
      isTf ? 'صح' : toPlainText(opts[0] || ''),
      isTf ? 'خطأ' : toPlainText(opts[1] || ''),
      isTf ? '' : toPlainText(opts[2] || ''),
      isTf ? '' : toPlainText(opts[3] || ''),
      toPlainText(q.answer),
      toPlainText(cleanCorrection),
      pageTag,
    ]);
  });

  const rowsXml = rows
    .map((row, rIdx) => {
      const rowNum = rIdx + 1;
      const isHeader = rIdx === 0;
      const styleAttr = isHeader ? ' s="1"' : ' s="2"';
      const cellsXml = row
        .map((val, cIdx) => {
          const ref = `${colNumberToName(cIdx + 1)}${rowNum}`;
          if (typeof val === 'number') {
            return `<c r="${ref}"${styleAttr}><v>${val}</v></c>`;
          }
          return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t xml:space="preserve">${escapeXml(String(val))}</t></is></c>`;
        })
        .join('');
      const heightAttr = isHeader ? ' ht="26" customHeight="1"' : '';
      return `<row r="${rowNum}"${heightAttr}>${cellsXml}</row>`;
    })
    .join('');

  const colWidths = [6, 16, 52, 22, 22, 22, 22, 24, 34, 14];
  const colsXml = colWidths
    .map((w, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`)
    .join('');

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews>
    <sheetView workbookViewId="0" rightToLeft="1"/>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="20"/>
  <cols>${colsXml}</cols>
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Tahoma"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF4338CA"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFD1D5DB"/></left>
      <right style="thin"><color rgb="FFD1D5DB"/></right>
      <top style="thin"><color rgb="FFD1D5DB"/></top>
      <bottom style="thin"><color rgb="FFD1D5DB"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">
      <alignment horizontal="right" vertical="center" wrapText="1"/>
    </xf>
  </cellXfs>
</styleSheet>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="الاختبار المجاب" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', rootRelsXml);
  zip.file('xl/_rels/workbook.xml.rels', workbookRelsXml);
  zip.file('xl/workbook.xml', workbookXml);
  zip.file('xl/styles.xml', stylesXml);
  zip.file('xl/worksheets/sheet1.xml', sheetXml);

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, `اختبار_مجاب_${sanitizeBaseFileName(meta.fileName)}.xlsx`);
};
