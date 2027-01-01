import type { Diagnostic } from '@arcane/schema';

export type TokenType = 'ident' | 'number' | 'duration' | 'punct' | 'eof';

export interface Token {
  type: TokenType;
  text: string;
  value?: number;
  line: number;
  column: number;
}

export interface LexResult {
  tokens: Token[];
  diagnostics: Diagnostic[];
}

const IDENT_START = /[A-Za-z_]/;
const IDENT_PART = /[A-Za-z0-9_]/;
const NUMBER_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)/;

function parseError(message: string, line: number, column: number): Diagnostic {
  return { code: 'PARSE_ERROR', message, severity: 'error', line, column };
}

export function lex(source: string): LexResult {
  const tokens: Token[] = [];
  const diagnostics: Diagnostic[] = [];
  let i = 0;
  let line = 1;
  let column = 1;

  const advance = (count = 1): void => {
    for (let k = 0; k < count; k += 1) {
      const ch = source[i];
      if (ch === '\n') {
        line += 1;
        column = 1;
      } else {
        column += 1;
      }
      i += 1;
    }
  };

  while (i < source.length) {
    const ch = source[i] as string;

    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      advance();
      continue;
    }

    if (ch === '/' && source[i + 1] === '/') {
      while (i < source.length && source[i] !== '\n') advance();
      continue;
    }

    const startLine = line;
    const startColumn = column;

    if (ch === '(' || ch === ')' || ch === ',' || ch === '=') {
      tokens.push({ type: 'punct', text: ch, line: startLine, column: startColumn });
      advance();
      continue;
    }

    if (ch === '|' && source[i + 1] === '>') {
      tokens.push({ type: 'punct', text: '|>', line: startLine, column: startColumn });
      advance(2);
      continue;
    }

    const startsNumber =
      /[0-9]/.test(ch) ||
      ((ch === '+' || ch === '-' || ch === '.') && /[0-9]/.test(source[i + 1] ?? ''));

    if (startsNumber) {
      const match = NUMBER_RE.exec(source.slice(i));
      if (!match) {
        diagnostics.push(parseError(`Invalid number near "${source.slice(i, i + 8)}"`, startLine, startColumn));
        advance();
        continue;
      }
      const numText = match[0];
      let end = i + numText.length;
      let unitMs = 0;
      let unitText = '';
      if (source.startsWith('ms', end) && !IDENT_PART.test(source[end + 2] ?? '')) {
        unitMs = 1;
        unitText = 'ms';
        end += 2;
      } else if (source[end] === 's' && !IDENT_PART.test(source[end + 1] ?? '')) {
        unitMs = 1000;
        unitText = 's';
        end += 1;
      }
      if (!unitText && IDENT_START.test(source[end] ?? '')) {
        diagnostics.push(
          parseError(`Invalid numeric literal "${source.slice(i, end + 1)}"`, startLine, startColumn),
        );
        advance(numText.length + 1);
        continue;
      }
      const numeric = Number(numText);
      if (!Number.isFinite(numeric)) {
        diagnostics.push(parseError(`Number out of range: "${numText}"`, startLine, startColumn));
      }
      const tokenText = source.slice(i, end);
      if (unitText) {
        tokens.push({
          type: 'duration',
          text: tokenText,
          value: numeric * unitMs,
          line: startLine,
          column: startColumn,
        });
      } else {
        tokens.push({
          type: 'number',
          text: tokenText,
          value: numeric,
          line: startLine,
          column: startColumn,
        });
      }
      advance(end - i);
      continue;
    }

    if (IDENT_START.test(ch)) {
      let end = i + 1;
      while (end < source.length && IDENT_PART.test(source[end] as string)) end += 1;
      const text = source.slice(i, end);
      tokens.push({ type: 'ident', text, line: startLine, column: startColumn });
      advance(end - i);
      continue;
    }

    diagnostics.push(parseError(`Unexpected character "${ch}"`, startLine, startColumn));
    advance();
  }

  tokens.push({ type: 'eof', text: '', line, column });
  return { tokens, diagnostics };
}
