export interface Chunk {
  index: number;
  heading: string | null;
  content: string;
  tokenEstimate: number;
}

const MAX_CHUNK_CHARS = 1600;
const OVERLAP_CHARS = 200;

/** Rough token estimate (~4 chars per token for English/German prose). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

interface Section {
  heading: string | null;
  body: string;
}

/** Split a markdown document into sections at h2/h3 boundaries. */
function splitSections(markdown: string): Section[] {
  const lines = markdown.split(/\r?\n/);
  const sections: Section[] = [];
  let heading: string | null = null;
  let buffer: string[] = [];

  const flush = () => {
    const body = buffer.join('\n').trim();
    if (body) sections.push({ heading, body });
    buffer = [];
  };

  for (const line of lines) {
    const match = /^(##+)\s+(.*)$/.exec(line);
    if (match) {
      flush();
      heading = match[2].trim();
    } else {
      buffer.push(line);
    }
  }
  flush();
  return sections;
}

/** Hard-split a single oversized paragraph at sentence boundaries. */
function splitLongParagraph(paragraph: string): string[] {
  const sentences = paragraph.split(/(?<=[.!?])\s+/);
  const parts: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length > MAX_CHUNK_CHARS && current) {
      parts.push(current);
      current = current.slice(-OVERLAP_CHARS) + ' ' + sentence;
    } else {
      current = candidate;
    }
  }
  if (current.trim()) parts.push(current);
  return parts;
}

/** Split an oversized section on paragraph boundaries with a sliding overlap. */
function splitLongText(text: string): string[] {
  if (text.length <= MAX_CHUNK_CHARS) return [text];

  const paragraphs = text
    .split(/\n{2,}/)
    .flatMap((para) => (para.length > MAX_CHUNK_CHARS ? splitLongParagraph(para) : [para]));
  const parts: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    const candidate = current ? `${current}\n\n${para}` : para;
    if (candidate.length > MAX_CHUNK_CHARS && current) {
      parts.push(current);
      // Carry a tail of the previous chunk so context is not cut mid-topic.
      current = current.slice(-OVERLAP_CHARS) + '\n\n' + para;
    } else {
      current = candidate;
    }
  }
  if (current.trim()) parts.push(current);
  return parts;
}

/**
 * Heading-aware markdown chunker. Keeps each section under one heading
 * together when possible, prefixes chunks with their heading so retrieved
 * text is self-describing, and overlaps splits inside long sections.
 */
export function chunkMarkdown(markdown: string, documentTitle: string): Chunk[] {
  const sections = splitSections(markdown);
  const chunks: Chunk[] = [];

  for (const section of sections) {
    for (const part of splitLongText(section.body)) {
      const prefix = section.heading
        ? `${documentTitle} — ${section.heading}\n\n`
        : `${documentTitle}\n\n`;
      const content = (prefix + part).trim();
      chunks.push({
        index: chunks.length,
        heading: section.heading,
        content,
        tokenEstimate: estimateTokens(content),
      });
    }
  }
  return chunks;
}
