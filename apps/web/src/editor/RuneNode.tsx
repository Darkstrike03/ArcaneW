import { Handle, Position } from '@xyflow/react';
import type { Node, NodeProps } from '@xyflow/react';
import type { RuneKind, RuneName } from '@arcane/schema';

export interface RuneNodeData extends Record<string, unknown> {
  rune: RuneName;
  kind: RuneKind;
  glyph: string;
  displayName: string;
  summary: string;
  selected: boolean;
  issue?: string;
  isFirst: boolean;
  isLast: boolean;
}

export type RuneFlowNode = Node<RuneNodeData, 'rune'>;

export function RuneNode({ data }: NodeProps<RuneFlowNode>) {
  const hasIssue = data.issue !== undefined;
  const classes = ['rune-node', `kind-${data.kind}`];
  if (data.selected) classes.push('selected');
  if (hasIssue) classes.push('has-issue');

  return (
    <div
      className={classes.join(' ')}
      data-rune={data.rune}
      title={hasIssue ? data.issue : `${data.displayName} ${data.summary}`}
    >
      {!data.isFirst && <Handle type="target" position={Position.Top} isConnectable={false} />}
      <span className="rune-node-glyph" aria-hidden="true">
        {data.glyph}
      </span>
      <span className="rune-node-body">
        <span className="rune-node-title">{data.displayName}</span>
        <span className="rune-node-summary">{hasIssue ? data.issue : data.summary || 'no parameters'}</span>
      </span>
      {hasIssue && (
        <span className="rune-node-flag" aria-label="Has issues">
          !
        </span>
      )}
      {!data.isLast && <Handle type="source" position={Position.Bottom} isConnectable={false} />}
    </div>
  );
}
