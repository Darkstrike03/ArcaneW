export type ValueNode =
  | { kind: 'number'; value: number; text: string; line: number; column: number }
  | { kind: 'duration'; ms: number; text: string; line: number; column: number }
  | { kind: 'ident'; text: string; line: number; column: number };

export interface ArgNode {
  name?: string;
  value: ValueNode;
  line: number;
  column: number;
}

export interface StageNode {
  name: string;
  args: ArgNode[];
  line: number;
  column: number;
}

export interface PipelineNode {
  stages: StageNode[];
}

export interface WordDefNode {
  name: string;
  params: string[];
  body: PipelineNode;
  order: number;
  line: number;
  column: number;
}

export interface SpellDefNode {
  name: string;
  body: PipelineNode;
  order: number;
  line: number;
  column: number;
}

export interface ProgramNode {
  words: WordDefNode[];
  spells: SpellDefNode[];
}
