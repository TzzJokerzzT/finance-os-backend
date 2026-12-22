import { inflateSync } from 'node:zlib';

function decodePdfHexString(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  return Buffer.from(padded, 'hex').toString('latin1');
}

function extractTextFromPdfStream(streamText: string): string {
  const lines: string[] = [];
  const tjArrayRegex = /\[([^\]]+)\]\s*TJ/g;
  for (const match of streamText.matchAll(tjArrayRegex)) {
    const inner = match[1];
    if (!inner) {
      continue;
    }
    let decoded = '';
    const tokenRegex = /<([0-9a-fA-F\s]+)>|\(([^)]*)\)/g;
    for (const token of inner.matchAll(tokenRegex)) {
      if (token[1] !== undefined) {
        decoded += decodePdfHexString(token[1]);
      } else if (token[2] !== undefined) {
        decoded += token[2];
      }
    }
    if (decoded.length > 0) {
      lines.push(decoded);
    }
  }

  return lines.join('\n');
}

/**
 * Extrae el texto renderizado de un PDF generado por PDFKit descomprimiendo streams
 * FlateDecode y decodificando literales hexadecimales `TJ`.
 */
export function extractPdfText(buffer: Buffer): string {
  const raw = buffer.toString('latin1');
  const extracted: string[] = [];
  const streamRegex = /stream\r?\n([\s\S]*?)endstream/g;

  for (const match of raw.matchAll(streamRegex)) {
    const chunk = match[1];
    if (!chunk) {
      continue;
    }
    try {
      const inflated = inflateSync(Buffer.from(chunk, 'latin1')).toString('latin1');
      extracted.push(extractTextFromPdfStream(inflated));
    } catch {
      extracted.push(extractTextFromPdfStream(chunk));
    }
  }

  return extracted.join('\n');
}
