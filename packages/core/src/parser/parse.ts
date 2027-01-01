import type { Diagnostic } from '@arcane/schema';
import type {
  ArgNode,
  PipelineNode,
  ProgramNode,
  SpellDefNode,
  StageNode,
  ValueNode,
  WordDefNode,
} from './ast';
import { lex } from './lexer';
import type { Token } from './lexer';

class ParseAbort extends Error {}

export interface ParseResult {
  program: ProgramNode;
  diagnostics: Diagnostic[];
}

class Parser {
  private pos = 0;
  private order = 0;
  readonly diagnostics: Diagnostic[] = [];
  readonly words: WordDefNode[] = [];
  readonly spells: SpellDefNode[] = [];

  constructor(private readonly tokens: Token[]) {}

  private peek(): Token {
    return this.tokens[this.pos] as Token;
  }

  private peekAt(offset: number): Token | undefined {
    return this.tokens[this.pos + offset];
  }

  private next(): Token {
    const token = this.peek();
    if (token.type !== 'eof') this.pos += 1;
    return token;
  }

  private atEof(): boolean {
    return this.peek().type === 'eof';
  }

  private isKeyword(lower: string): boolean {
    const token = this.peek();
    return token.type === 'ident' && token.text.toLowerCase() === lower;
  }

  private matchPunct(text: string): boolean {
    const token = this.peek();
    if (token.type === 'punct' && token.text === text) {
      this.pos += 1;
      return true;
    }
    return false;
  }

  private fail(message: string, token: Token): never {
    this.diagnostics.push({
      code: 'PARSE_ERROR',
      message,
      severity: 'error',
      line: token.line,
      column: token.column,
    });
    throw new ParseAbort();
  }

  private expectPunct(text: string, context: string): Token {
    const token = this.peek();
    if (token.type === 'punct' && token.text === text) {
      return this.next();
    }
    this.fail(`Expected "${text}" ${context} but found ${describeToken(token)}`, token);
  }

  private expectIdent(context: string): Token {
    const token = this.peek();
    if (token.type === 'ident') return this.next();
    this.fail(`Expected ${context} but found ${describeToken(token)}`, token);
  }

  parseProgram(): ProgramNode {
    while (!this.atEof()) {
      try {
        this.parseStatement();
      } catch (error) {
        if (!(error instanceof ParseAbort)) throw error;
        this.recoverToStatement();
      }
    }
    return { words: this.words, spells: this.spells };
  }

  private recoverToStatement(): void {
    while (!this.atEof() && !this.isKeyword('word') && !this.isKeyword('spell')) {
      this.next();
    }
  }

  private parseStatement(): void {
    const order = this.order;
    this.order += 1;
    if (this.isKeyword('word')) {
      this.next();
      this.words.push(this.parseWordDef(order));
      return;
    }
    if (this.isKeyword('spell')) {
      this.next();
      this.spells.push(this.parseSpellDef(order));
      return;
    }
    this.fail(
      `Expected "word" or "spell" definition but found ${describeToken(this.peek())}`,
      this.peek(),
    );
  }

  private parseWordDef(order: number): WordDefNode {
    const nameToken = this.expectIdent('a word name');
    this.expectPunct('(', 'after word name');
    const params: string[] = [];
    if (!this.matchPunct(')')) {
      for (;;) {
        const paramToken = this.expectIdent('a parameter name');
        const lower = paramToken.text.toLowerCase();
        if (params.includes(lower)) {
          this.fail(`Duplicate parameter "${paramToken.text}" in word "${nameToken.text}"`, paramToken);
        }
        params.push(lower);
        if (this.matchPunct(')')) break;
        this.expectPunct(',', 'between word parameters');
      }
    }
    this.expectPunct('=', `after word "${nameToken.text}" parameters`);
    const body = this.parsePipeline();
    return {
      name: nameToken.text,
      params,
      body,
      order,
      line: nameToken.line,
      column: nameToken.column,
    };
  }

  private parseSpellDef(order: number): SpellDefNode {
    const nameToken = this.expectIdent('a spell name');
    this.expectPunct('=', `after spell name "${nameToken.text}"`);
    const body = this.parsePipeline();
    return {
      name: nameToken.text,
      body,
      order,
      line: nameToken.line,
      column: nameToken.column,
    };
  }

  private parsePipeline(): PipelineNode {
    const stages: StageNode[] = [this.parseStage()];
    while (this.matchPunct('|>')) {
      stages.push(this.parseStage());
    }
    return { stages };
  }

  private parseStage(): StageNode {
    const nameToken = this.expectIdent('a rune or word name');
    this.expectPunct('(', `after "${nameToken.text}"`);
    const args: ArgNode[] = [];
    if (!this.matchPunct(')')) {
      for (;;) {
        args.push(this.parseArg());
        if (this.matchPunct(')')) break;
        this.expectPunct(',', 'between arguments');
      }
    }
    return {
      name: nameToken.text,
      args,
      line: nameToken.line,
      column: nameToken.column,
    };
  }

  private parseArg(): ArgNode {
    const token = this.peek();
    const nextToken = this.peekAt(1);
    if (
      token.type === 'ident' &&
      nextToken !== undefined &&
      nextToken.type === 'punct' &&
      nextToken.text === '='
    ) {
      this.next();
      this.next();
      const value = this.parseValue();
      return { name: token.text, value, line: token.line, column: token.column };
    }
    const value = this.parseValue();
    return { value, line: token.line, column: token.column };
  }

  private parseValue(): ValueNode {
    const token = this.peek();
    if (token.type === 'number') {
      this.next();
      return {
        kind: 'number',
        value: token.value ?? Number.NaN,
        text: token.text,
        line: token.line,
        column: token.column,
      };
    }
    if (token.type === 'duration') {
      this.next();
      return {
        kind: 'duration',
        ms: token.value ?? Number.NaN,
        text: token.text,
        line: token.line,
        column: token.column,
      };
    }
    if (token.type === 'ident') {
      this.next();
      return { kind: 'ident', text: token.text, line: token.line, column: token.column };
    }
    this.fail(`Expected a value but found ${describeToken(token)}`, token);
  }
}

function describeToken(token: Token): string {
  if (token.type === 'eof') return 'end of file';
  return `"${token.text}"`;
}

export function parseProgram(source: string): ParseResult {
  const lexed = lex(source);
  if (lexed.diagnostics.length > 0) {
    return {
      program: { words: [], spells: [] },
      diagnostics: lexed.diagnostics,
    };
  }
  const parser = new Parser(lexed.tokens);
  const program = parser.parseProgram();
  return { program, diagnostics: parser.diagnostics };
}
