import React, { memo, useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

/**
 * Automatically repairs inverted brackets, malformed algebraic notation, and powers
 * resulting from Arabic font layout in PDFs and RTL text input.
 */
export function repairAlgebraicParentheses(text: string): string {
  if (!text || typeof text !== 'string') return '';
  let s = text;

  // 1. Inverted bracket with trailing variable from PDF visual font layout:
  // e.g. ") ص - س ( ب" -> "ب(ص - س)" or ") 4 - ب 3 ( 8" -> "8(4 - 3ب)"
  s = s.replace(/\)\s*([^()\n]+?)\s*\(\s*([0-9]*(?:هـ|[\u0600-\u06FFa-zA-Z]))(?![\u0600-\u06FFa-zA-Z])/g, '$2($1)');

  // 2. Isolated inverted bracket: e.g. ") ص - س (" -> "(ص - س)"
  s = s.replace(/(^|[\s+\-*\/=,;،؛])\)\s*([^()\n]+?)\s*\((?=[\s+\-*\/=,;،؛]|$)/g, '$1($2)');

  // 3. Inverted opening bracket after multiplier/variable:
  // e.g. "س)أ - ص)" -> "س(أ - ص)" or "6أ)3أ + 1)" -> "6أ(3أ + 1)"
  s = s.replace(/(^|[\s+\-*\/=,;،؛])([0-9]*(?:هـ|[\u0600-\u06FFa-zA-Z]))\s*\)\s*([^()]+?)\s*\)/g, '$1$2($3)');

  // 4. Trailing multiplier after normal bracket: e.g. "(ص - س) ب" -> "ب(ص - س)" or "(4 - 3ب) 8" -> "8(4 - 3ب)"
  s = s.replace(/\(([^()]+)\)\s*([0-9]+|[0-9]*(?:هـ|[\u0600-\u06FFa-zA-Z]))(?=\s*[+\-*\/=]|$)/g, '$2($1)');

  // 5. Inverted digit/variable inside algebraic expression only: e.g. "ب 3 + 1" -> "3ب + 1"
  if (/[+\-*\/=^]/.test(s)) {
    s = s.replace(/(^|[^\u0600-\u06FFa-zA-Z0-9])([\u0600-\u06FFa-zA-Z])\s+(\d+)(?=\s*[+\-*\/=)\]]|$)/g, '$1$3$2');
  }

  // 6. Normalize Arabic/Unicode superscripts to standard LaTeX caret notation:
  // e.g. ² -> ^2, ³ -> ^3, ⁴ -> ^4
  s = s.replace(/²/g, '^2').replace(/³/g, '^3').replace(/⁴/g, '^4');

  return s;
}

/**
 * Verifies whether a candidate $...$ segment actually contains mathematical syntax
 * rather than natural Arabic or English prose accidentally wrapped in dollar signs.
 * Prevents KaTeX math-mode from stripping spaces out of Arabic sentences/choices.
 */
export function isGenuineMathToken(expr: string): boolean {
  if (!expr || typeof expr !== 'string') return false;
  const trimmed = expr.trim();
  if (!trimmed) return false;

  const hasLatexCmd = /\\(?:frac|sqrt|pm|times|div|cdot|approx|neq|le|ge|sum|int|pi|alpha|beta|theta|left|right|overline|text|mathrm|mathbf)/.test(trimmed);
  const hasStrongMathOp = /[+=*^_÷×≠≈≤≥√<>²³⁴]/.test(trimmed);
  const hasSlashFraction = /\d+\s*\/\s*\d+/.test(trimmed);
  const hasMathMinus = /(?:^|[\d(a-zA-Z\u0621-\u064A])\s*-\s*(?:\\|[\da-zA-Z(]|[\u0621-\u064A](?![\u0621-\u064A\u064B-\u065F]))/.test(trimmed);

  // If the token contains Arabic characters, guard against multi-word Arabic prose
  if (/[\u0600-\u06FF]/.test(trimmed)) {
    const proseWords = trimmed.match(/(?!هـ\b)[\u0621-\u064A\u064B-\u065F]{3,}/g) || [];
    if (hasLatexCmd || hasStrongMathOp || hasSlashFraction) {
      // If there are multiple multi-letter Arabic words without genuine LaTeX/powers/equations, treat as prose
      if (proseWords.length >= 2 && !hasLatexCmd && !/[+=*^_÷×≠≈≤≥√<>²³⁴]/.test(trimmed)) {
        return false;
      }
      // If a phrase has non-math multi-word Arabic prose like "لا شيء مما ذكر" or "أو", keep plain text
      if (proseWords.length >= 2 && !hasLatexCmd && !/\^|²|³|⁴|\(/.test(trimmed)) {
        return false;
      }
      return true;
    }
    if (hasMathMinus) {
      const twoPlusArabicWords = trimmed.match(/(?!هـ\b)[\u0621-\u064A\u064B-\u065F]{2,}/g) || [];
      return twoPlusArabicWords.length === 0;
    }
    // Single Arabic math variable (like "س", "ص", "2هـ") without multi-letter prose words
    const strippedHe = trimmed.replace(/هـ/g, '');
    return !/[\u0621-\u064A\u064B-\u065F]{2,}/.test(strippedHe);
  }

  // Non-Arabic text: reject plain multi-word English prose accidentally wrapped in $...$
  if (!hasLatexCmd && !hasStrongMathOp && !hasSlashFraction && !hasMathMinus) {
    const englishWords = trimmed.match(/[a-zA-Z]{2,}/g) || [];
    if (englishWords.length >= 2) {
      return false;
    }
  }

  return true;
}

/**
 * Checks whether an entire string (such as an answer option or formula)
 * represents an algebraic/math expression that should be rendered in math mode.
 */
export function isPureMathExpression(str: string): boolean {
  if (!str || typeof str !== 'string') return false;
  const trimmed = str.trim();
  if (trimmed.length > 80) return false;

  // Exclude common Arabic question/discourse words and non-math statements
  if (/(ما|هو|هي|علل|عرف|اذكر|الذي|التي|في|من|إلى|على|عوامله|تحليل|صح|خطأ|أولية|السؤال|المقدار|قارن|وضح|لماذا)/.test(trimmed)) {
    return false;
  }

  // Math indicators (must actually contain math syntax, not plain Arabic prose in parentheses)
  const hasMathOpOrLatex = /[+\-*\/×÷=^]|\\(?:frac|sqrt|pm|times|div|cdot)/.test(trimmed);
  const hasParenMath = hasMathOpOrLatex && /\([0-9\u0600-\u06FFa-zA-Z\s+\-*\/×÷=^]+\)/.test(trimmed);
  const hasFraction = /\\frac|\b\d+\/\d+\b/.test(trimmed);
  const hasPower = /[\^²³⁴]/.test(trimmed);
  const hasOperators = /[+\-*\/×÷=]/.test(trimmed) && /[0-9\u0600-\u06FFa-zA-Z]/.test(trimmed);
  const isMonomial = /^[0-9]+[a-zA-Z\u0621-\u064A](?:\^[0-9]+)?$/.test(trimmed);

  return (hasParenMath || hasFraction || hasPower || isMonomial || (hasOperators && trimmed.length < 40)) && isGenuineMathToken(trimmed);
}

/**
 * Normalizes corrupted LaTeX from JSON parsing & OCR:
 * 1. Repairs inverted algebraic parentheses and superscripts
 * 2. Strips FormFeed control characters (\x0c, \u000c)
 * 3. Repairs corrupted fractions
 * 4. Normalizes double backslashes
 */
export function normalizeMathString(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';

  let cleaned = repairAlgebraicParentheses(raw);

  // 1. Strip FormFeed (\x0c, \u000c) and unprintable control characters
  cleaned = cleaned.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFD\u25A0-\u25FF]/g, '');

  // 2. Specific fix for known malformed fractions like \rac927 or \frac927
  cleaned = cleaned.replace(/\\*rac927\b/g, '\\frac{27}{9}');
  cleaned = cleaned.replace(/\\*frac927\b/g, '\\frac{27}{9}');
  cleaned = cleaned.replace(/\\*rac279\b/g, '\\frac{27}{9}');
  cleaned = cleaned.replace(/\\*frac279\b/g, '\\frac{27}{9}');
  cleaned = cleaned.replace(/(^|[^\w\\])rac927\b/g, '$1\\frac{27}{9}');
  cleaned = cleaned.replace(/(^|[^\w\\])frac927\b/g, '$1\\frac{27}{9}');

  // 3. Remove any rogue \f or f preceding \frac or frac or rac
  cleaned = cleaned.replace(/\\+f\s*\\+frac/g, '\\frac');
  cleaned = cleaned.replace(/\\+f\s*frac/g, '\\frac');
  cleaned = cleaned.replace(/\\+f\s*\\*f?rac/g, '\\frac');
  cleaned = cleaned.replace(/(^|[^\w\\])f\s*\\+frac/g, '$1\\frac');
  cleaned = cleaned.replace(/(^|[^\w\\])f\s*frac/g, '$1\\frac');
  cleaned = cleaned.replace(/(^|[^\w\\])f\s*rac/g, '$1\\frac');

  // 4. Any remaining \rac or rac before {num}{den} -> \frac{num}{den}
  cleaned = cleaned.replace(/\\+rac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '\\frac{$1}{$2}');
  cleaned = cleaned.replace(/(^|[^\w\\])rac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '$1\\frac{$2}{$3}');

  // 5. Any standalone \rac followed by non-alpha -> \frac
  cleaned = cleaned.replace(/\\+rac(?=[^a-zA-Z]|$)/g, '\\frac');

  // 6. Unslashed frac{
  cleaned = cleaned.replace(/(^|[^\\])frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '$1\\frac{$2}{$3}');

  // 7. Fix space-separated or slash-separated fraction parameters without curly braces
  cleaned = cleaned.replace(/\\frac\s*\{?(\d+)\}?\s*[\/\s]\s*\{?(\d+)\}?/g, '\\frac{$1}{$2}');

  // 8. Plain slash fractions like 27/9 or -27/9 (avoid dates like 14/10/2024)
  cleaned = cleaned.replace(/(^|\s|\$)(-?\d+)\/(\d+)(?!\/\d)(?=$|\s|\$|[.,?!;:؛،؟)\]\}])/g, '$1\\frac{$2}{$3}');

  // 9. Double backslashes to single backslash
  cleaned = cleaned.replace(/\\\\(frac|sqrt|pm|times|div|cdot|approx|neq|le|ge|[a-zA-Z]+)/g, '\\$1');

  // 10. Fix minus sign spacing with fraction
  cleaned = cleaned.replace(/-\s*\\frac/g, '-\\frac');

  // 11. Remove any standalone \f that might be rendered as red \f in KaTeX
  cleaned = cleaned.replace(/\\f(?![a-zA-Z])/g, '');

  // 12. Strip spurious $...$ wrappers around natural prose (non-math text) so spaces are never stripped
  if (cleaned.includes('$')) {
    cleaned = cleaned.replace(/\$([^$]+)\$/g, (_, inner) => {
      const trimmedInner = inner.trim();
      return isGenuineMathToken(trimmedInner) ? `$${trimmedInner}$` : trimmedInner;
    });
  }

  return cleaned;
}

/**
 * Automatically detects math segments (expressions, fractions, algebra with variables/parentheses)
 * even if Gemini forgot to wrap them in $...$.
 */
function tokenizeTextWithMath(text: string): { isMath: boolean; content: string }[] {
  const normalized = normalizeMathString(text);

  // 1. If text has valid $...$ math segments, split by $ delimiters and validate each
  if (normalized.includes('$')) {
    const rawTokens = normalized.split(/(\$[^$]+\$)/g);
    return rawTokens.map(token => {
      if (token.startsWith('$') && token.endsWith('$')) {
        const inner = token.slice(1, -1).trim();
        return { isMath: isGenuineMathToken(inner), content: inner };
      }
      return { isMath: false, content: token };
    }).filter(t => t.content.length > 0);
  }

  // 2. If the entire string is an isolated math expression / option (e.g. "6أ(3أ + 1)", "(أ + ب)(س - ص)")
  if (isPureMathExpression(normalized)) {
    return [{ isMath: true, content: normalized.trim() }];
  }

  // 3. Scan for genuine inline math expressions inside sentences (must contain math operators or LaTeX)
  const inlineMathPattern = /(-?\s*\\(?:frac\{[^{}]+\}\{[^{}]+\}|sqrt\{[^{}]+\}|pm|times|div|cdot[a-zA-Z]*)|(?:[0-9]*[a-zA-Z\u0621-\u064A]{0,2}(?:\^[0-9]+)?\s*\([^\(\)\n]*[+\-*\/×÷=^][^\(\)\n]*\)(?:\s*[\^0-9]+)*(?:\s*[+\-*\/×÷=]\s*[0-9]*[a-zA-Z\u0621-\u064A]{0,2}(?:\^[0-9]+)?\s*\([^\(\)\n]+\))*)|(?:[0-9]+[a-zA-Z\u0621-\u064A]*(?:\^[0-9]+)?\s*[+\-*\/×÷=]\s*[0-9]+[a-zA-Z\u0621-\u064A]*(?:\^[0-9]+)?(?:\s*[+\-*\/×÷=]\s*[0-9]+[a-zA-Z\u0621-\u064A]*(?:\^[0-9]+)?)*))/g;

  if (inlineMathPattern.test(normalized)) {
    const result: { isMath: boolean; content: string }[] = [];
    let lastIndex = 0;
    inlineMathPattern.lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = inlineMathPattern.exec(normalized)) !== null) {
      const candidate = match[0].trim();
      // Safety guard: never treat Arabic prose words inside parentheses (without LaTeX or digits/operators) as math
      const looksLikeMath = isGenuineMathToken(candidate) && /\\(?:frac|sqrt|pm|times|div|cdot)|[+=^×÷*\/]|\d\s*-\s*\d|[a-zA-Z\u0621-\u064A]\s*-\s*[a-zA-Z\u0621-\u064A]/.test(candidate);
      if (!looksLikeMath) {
        continue;
      }

      const matchStart = match.index;
      const matchEnd = inlineMathPattern.lastIndex;

      if (matchStart > lastIndex) {
        result.push({ isMath: false, content: normalized.substring(lastIndex, matchStart) });
      }

      result.push({ isMath: true, content: candidate });
      lastIndex = matchEnd;
    }

    if (lastIndex < normalized.length) {
      result.push({ isMath: false, content: normalized.substring(lastIndex) });
    }

    return result.length > 0 ? result : [{ isMath: false, content: normalized }];
  }

  // Pure text
  return [{ isMath: false, content: normalized }];
}

/**
 * Pure CSS fallback fraction renderer in case KaTeX fails on malformed input
 */
const FallbackFraction: React.FC<{ numerator: string; denominator: string; isNegative?: boolean }> = ({ numerator, denominator, isNegative }) => (
  <span className="inline-flex items-center mx-1 font-mono align-middle" dir="ltr" style={{ unicodeBidi: 'isolate' }}>
    {isNegative && <span className="mr-1 text-base font-bold">-</span>}
    <span className="inline-flex flex-col items-center justify-center text-xs sm:text-sm font-bold leading-none">
      <span className="border-b border-current px-1 pb-0.5">{numerator}</span>
      <span className="px-1 pt-0.5">{denominator}</span>
    </span>
  </span>
);

interface MathTextProps {
  text?: string;
  className?: string;
}

export const MathText: React.FC<MathTextProps> = memo(({ text = '', className = '' }) => {
  const tokens = useMemo(() => tokenizeTextWithMath(text), [text]);

  return (
    <span className={`inline ${className}`} dir="auto">
      {tokens.map((token, index) => {
        if (!token.isMath) {
          return <span key={index}>{token.content}</span>;
        }

        const cleanedContent = normalizeMathString(token.content);

        // Render math via KaTeX
        try {
          const renderedHtml = katex.renderToString(cleanedContent, {
            throwOnError: false,
            displayMode: false,
            output: 'htmlAndMathml',
          });

          // If KaTeX rendered an error (red text), fallback gracefully
          if (renderedHtml.includes('color:#cc0000') || renderedHtml.includes('katex-error')) {
            const fracMatch = cleanedContent.match(/(-?)\s*\\?f?rac\{([^{}]+)\}\{([^{}]+)\}/) ||
                              cleanedContent.match(/(-?)\s*\\?f?rac\s*(\d+)\s+(\d+)/) ||
                              cleanedContent.match(/(-?)\s*(\d+)\s*\/\s*(\d+)/);
            if (fracMatch) {
              return (
                <FallbackFraction
                  key={index}
                  isNegative={fracMatch[1] === '-'}
                  numerator={fracMatch[2]}
                  denominator={fracMatch[3]}
                />
              );
            }

            // Fallback for non-fraction math: render with LTR isolation to prevent parenthesis/number inversion
            return (
              <span
                key={index}
                dir="ltr"
                style={{ unicodeBidi: 'isolate' }}
                className="inline-block mx-1 font-mono align-middle text-indigo-900 dark:text-indigo-200"
              >
                {cleanedContent}
              </span>
            );
          }

          return (
            <span
              key={index}
              dir="ltr"
              style={{ unicodeBidi: 'isolate' }}
              className="inline-block mx-1 font-mono align-middle text-indigo-900 dark:text-indigo-200"
              dangerouslySetInnerHTML={{ __html: renderedHtml }}
            />
          );
        } catch {
          // Graceful fallback for fractions
          const fracMatch = cleanedContent.match(/(-?)\s*\\?f?rac\{([^{}]+)\}\{([^{}]+)\}/) ||
                            cleanedContent.match(/(-?)\s*\\?f?rac\s*(\d+)\s+(\d+)/) ||
                            cleanedContent.match(/(-?)\s*(\d+)\s*\/\s*(\d+)/);
          if (fracMatch) {
            return (
              <FallbackFraction
                key={index}
                isNegative={fracMatch[1] === '-'}
                numerator={fracMatch[2]}
                denominator={fracMatch[3]}
              />
            );
          }

          // Plain text fallback with strict LTR isolation
          return (
            <span
              key={index}
              dir="ltr"
              style={{ unicodeBidi: 'isolate' }}
              className="inline-block mx-1 font-mono align-middle"
            >
              {cleanedContent}
            </span>
          );
        }
      })}
    </span>
  );
});

MathText.displayName = 'MathText';
export default MathText;
