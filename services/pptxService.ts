import JSZip from 'jszip';

export interface PptxSlide {
  slideNumber: number;
  text: string;
  images: string[]; // Base64 data URLs of images in this slide
  primaryImage?: string; // Best/first image on this slide (diagram, figure, etc.)
}

export interface ParsedPptx {
  slides: PptxSlide[];
  totalSlides: number;
  fullText: string;
  slideImagesMap: Record<number, string>; // Maps slideNumber -> image data URL
}

/**
 * Checks if a given file is a PowerPoint presentation (.pptx or .ppt)
 */
export const isPptxFile = (f: File | null | undefined): boolean => {
  if (!f) return false;
  const name = f.name.toLowerCase();
  return (
    name.endsWith('.pptx') ||
    name.endsWith('.ppt') ||
    f.type === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
    f.type === 'application/vnd.ms-powerpoint'
  );
};

/**
 * Parses a PPTX file and extracts slides text, order, and embedded images
 */
export const parsePptx = async (file: File): Promise<ParsedPptx> => {
  const arrayBuffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(arrayBuffer);

  // 1. Identify slide XML files in ppt/slides/slide{N}.xml
  const slideEntries: { path: string; num: number }[] = [];
  const slidePattern = /^ppt\/slides\/slide(\d+)\.xml$/i;

  zip.forEach((relativePath) => {
    const match = relativePath.match(slidePattern);
    if (match) {
      slideEntries.push({
        path: relativePath,
        num: parseInt(match[1], 10),
      });
    }
  });

  // Sort slides numerically by slide number
  slideEntries.sort((a, b) => a.num - b.num);

  const slides: PptxSlide[] = [];
  const slideImagesMap: Record<number, string> = {};
  const parser = typeof window !== 'undefined' ? new DOMParser() : null;

  for (let idx = 0; idx < slideEntries.length; idx++) {
    const entry = slideEntries[idx];
    const slideNumber = idx + 1; // 1-based sequential display slide number

    // Extract slide text
    let slideText = '';
    const xmlContent = await zip.file(entry.path)?.async('string');

    if (xmlContent) {
      if (parser) {
        try {
          const xmlDoc = parser.parseFromString(xmlContent, 'text/xml');
          const paragraphs = Array.from(xmlDoc.getElementsByTagName('a:p'));
          const lines: string[] = [];

          for (const p of paragraphs) {
            const textNodes = Array.from(p.getElementsByTagName('a:t'));
            const line = textNodes.map(t => t.textContent || '').join('').trim();
            if (line) {
              lines.push(line);
            }
          }

          slideText = lines.join('\n');
        } catch {
          // Fallback regex if XML parser fails
          const matches = xmlContent.match(/<a:t[^>]*>(.*?)<\/a:t>/gi);
          if (matches) {
            slideText = matches
              .map(m => m.replace(/<\/?[^>]+(>|$)/g, '').trim())
              .filter(Boolean)
              .join(' ');
          }
        }
      } else {
        const matches = xmlContent.match(/<a:t[^>]*>(.*?)<\/a:t>/gi);
        if (matches) {
          slideText = matches
            .map(m => m.replace(/<\/?[^>]+(>|$)/g, '').trim())
            .filter(Boolean)
            .join(' ');
        }
      }
    }

    // Extract embedded slide images via relationships
    const relsPath = `ppt/slides/_rels/slide${entry.num}.xml.rels`;
    const relsFile = zip.file(relsPath);
    const slideImages: string[] = [];

    if (relsFile) {
      const relsXml = await relsFile.async('string');
      // Match all Target="..." in relationships of Type ".../image"
      const imageRelMatches = relsXml.matchAll(/Target="([^"]+)"[^>]*Type="[^"]*\/relationships\/image"/gi);
      const allTargetMatches = relsXml.matchAll(/Type="[^"]*\/relationships\/image"[^>]*Target="([^"]+)"/gi);

      const targets = new Set<string>();
      for (const m of Array.from(imageRelMatches)) if (m[1]) targets.add(m[1]);
      for (const m of Array.from(allTargetMatches)) if (m[1]) targets.add(m[1]);

      for (const rawTarget of targets) {
        // Targets are typically like "../media/image1.png" or "media/image1.png"
        const filename = rawTarget.split('/').pop();
        if (!filename) continue;

        const mediaPath = `ppt/media/${filename}`;
        const mediaFile = zip.file(mediaPath);

        if (mediaFile) {
          try {
            const ext = filename.split('.').pop()?.toLowerCase() || 'png';
            let mime = 'image/png';
            if (ext === 'jpg' || ext === 'jpeg') mime = 'image/jpeg';
            else if (ext === 'svg') mime = 'image/svg+xml';
            else if (ext === 'gif') mime = 'image/gif';
            else if (ext === 'webp') mime = 'image/webp';

            const base64Data = await mediaFile.async('base64');
            const dataUrl = `data:${mime};base64,${base64Data}`;
            slideImages.push(dataUrl);
          } catch (imgErr) {
            console.warn(`Could not load media ${mediaPath}:`, imgErr);
          }
        }
      }
    }

    const primaryImage = slideImages.length > 0 ? slideImages[0] : undefined;
    if (primaryImage) {
      slideImagesMap[slideNumber] = primaryImage;
    }

    slides.push({
      slideNumber,
      text: slideText,
      images: slideImages,
      primaryImage,
    });
  }

  // Construct full text with slide markings
  const fullText = slides
    .map(s => `--- شريحة ${s.slideNumber} ---\n${s.text || '(شريحة تحتوي على رسم أو صورة توضيحية)'}\n`)
    .join('\n');

  return {
    slides,
    totalSlides: Math.max(1, slides.length),
    fullText,
    slideImagesMap,
  };
};
