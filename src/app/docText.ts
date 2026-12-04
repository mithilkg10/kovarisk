/**
 * Reads the text of an uploaded policy in the browser. Nothing is uploaded anywhere.
 * Text and Markdown are read directly, Word (.docx) from its XML, and PDF with PDF.js,
 * which is loaded from this site only when a PDF is opened.
 */
import JSZip from 'jszip';

function vendorUrl(f: string) {
  // Works for the normal site (/assets/vendor/...) and for the single page copy (kovarisk.html next to assets/).
  const base = location.origin + location.pathname.replace(/[^/]*$/, '');
  return base + 'assets/vendor/' + f;
}

export async function readDocument(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (/\.(txt|md|text)$/.test(name)) return file.text();
  if (name.endsWith('.docx')) return readDocx(file);
  if (name.endsWith('.pdf')) return readPdf(file);
  throw new Error('Upload a PDF, a Word file (.docx) or a text file (.txt).');
}

async function readDocx(file: File): Promise<string> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const xml = await zip.file('word/document.xml')?.async('string');
  if (!xml) throw new Error('This Word file has no readable document text.');
  const paras = xml.split(/<\/w:p>/).map((p) => [...p.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]).join(''));
  const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  return paras.map(decode).map((p) => p.trim()).filter(Boolean).join('\n');
}

type PdfJs = { getDocument: (src: { data: ArrayBuffer }) => { promise: Promise<PdfDoc> }; GlobalWorkerOptions: { workerSrc: string } };
type PdfDoc = { numPages: number; getPage: (n: number) => Promise<{ getTextContent: () => Promise<{ items: { str?: string; hasEOL?: boolean; transform?: number[] }[] }> }> };

async function readPdf(file: File): Promise<string> {
  const url = vendorUrl('pdf.min.js');
  const pdfjs = (await import(/* @vite-ignore */ url)) as PdfJs;
  pdfjs.GlobalWorkerOptions.workerSrc = vendorUrl('pdf.worker.min.js');
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  if (doc.numPages > 80) throw new Error('This PDF has more than 80 pages. Upload the AML policy section only.');
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    let line = '';
    const lines: string[] = [];
    let lastY: number | undefined;
    for (const it of content.items) {
      const y = it.transform?.[5];
      if (lastY !== undefined && y !== undefined && Math.abs(y - lastY) > 2 && line.trim()) { lines.push(line.trim()); line = ''; }
      line += it.str ?? '';
      if (it.hasEOL) { lines.push(line.trim()); line = ''; }
      lastY = y;
    }
    if (line.trim()) lines.push(line.trim());
    pages.push(lines.join('\n'));
  }
  const text = pages.join('\n').replace(/[ \t]+/g, ' ').trim();
  if (text.length < 40) throw new Error('No text found in this PDF. It may be a scanned image: paste the text instead.');
  return text;
}
