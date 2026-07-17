import { Injectable } from '@nestjs/common';

export interface Chunk {
  text: string;
  sectionPath: string;
  index: number;
  tokenCount: number;
}

/** Recursive markdown-aware chunker. */
@Injectable()
export class MarkdownChunker {
  private readonly TARGET_SIZE = 1000;
  private readonly OVERLAP = 150;

  split(text: string): Chunk[] {
    const lines = text.split('\n');
    const chunks: Chunk[] = [];
    let current: string[] = [];
    let currentSection = '';
    let currentTokens = 0;
    let idx = 0;

    for (const line of lines) {
      const isHeading = /^#{1,6}\s/.test(line);
      const trimmed = line.trim();
      if (!trimmed) continue;

      if (isHeading) {
        // Flush current chunk if large enough
        if (current.length > 0 && currentTokens >= this.TARGET_SIZE * 0.5) {
          chunks.push(this.makeChunk(current, currentSection, idx++));
          // Keep overlap from last chunk
          const overlapLines = current.slice(-Math.ceil(this.OVERLAP / 10));
          current = [...overlapLines];
          currentTokens = overlapLines.reduce((s, l) => s + this.estimateTokens(l), 0);
        }
        currentSection = trimmed;
      }

      current.push(trimmed);
      currentTokens += this.estimateTokens(trimmed);

      if (currentTokens >= this.TARGET_SIZE && !isHeading) {
        chunks.push(this.makeChunk(current, currentSection, idx++));
        const overlapLines = current.slice(-Math.ceil(this.OVERLAP / 10));
        current = [...overlapLines];
        currentTokens = overlapLines.reduce((s, l) => s + this.estimateTokens(l), 0);
      }
    }

    if (current.length > 0) {
      chunks.push(this.makeChunk(current, currentSection, idx));
    }

    return chunks;
  }

  private makeChunk(lines: string[], section: string, index: number): Chunk {
    const text = lines.join('\n');
    return { text, sectionPath: section, index, tokenCount: this.estimateTokens(text) };
  }

  /** Rough estimate: ~4 chars per token. */
  private estimateTokens(text: string): number {
    return Math.ceil(text.length / 4);
  }
}
