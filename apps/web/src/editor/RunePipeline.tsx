import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react';
import type { Edge, FitViewOptions, NodeTypes, OnNodesChange, XYPosition } from '@xyflow/react';
import type { CompileResult } from '@arcane/schema';
import { runeCatalog } from './catalog';
import { stageIssues, stageSummary } from './pipeline';
import { RuneNode } from './RuneNode';
import type { RuneFlowNode } from './RuneNode';
import { useEditorStore } from './store';

const NODE_PITCH = 60;
const NODE_WIDTH = 176;
const NODE_HEIGHT = 46;
const EDGE_COLOR = '#7c86b8';
const NODE_TYPES: NodeTypes = { rune: RuneNode };
const FIT_VIEW_OPTIONS: FitViewOptions = {
  padding: '8%',
  includeHiddenNodes: true,
  duration: 0,
};

function FitViewOnChange({ orderKey }: { orderKey: string }) {
  const { fitView } = useReactFlow();
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      void fitView(FIT_VIEW_OPTIONS);
    });
    return () => cancelAnimationFrame(frame);
  }, [fitView, orderKey]);
  return null;
}

function PipelineCanvas({ compiled }: { compiled: CompileResult }) {
  const stages = useEditorStore((state) => state.stages);
  const selectedStageId = useEditorStore((state) => state.selectedStageId);
  const selectStage = useEditorStore((state) => state.selectStage);
  const [positions, setPositions] = useState<Record<string, XYPosition>>({});

  const orderKey = stages.map((stage) => stage.id).join('|');

  useEffect(() => {
    setPositions({});
  }, [orderKey]);

  const nodes = useMemo<RuneFlowNode[]>(() => {
    const localIssues = stages.map((stage) => stageIssues(stage)[0]);
    return stages.map((stage, index) => {
      const entry = runeCatalog[stage.rune];
      const localIssue = localIssues[index];
      const stageDiagnostic = compiled.diagnostics.find(
        (diagnostic) => diagnostic.stageIndex === index && localIssue === undefined,
      );
      const issue = localIssue?.message ?? stageDiagnostic?.message;
      const position = positions[stage.id] ?? { x: 0, y: index * NODE_PITCH };
      return {
        id: stage.id,
        type: 'rune' as const,
        position,
        initialWidth: NODE_WIDTH,
        initialHeight: NODE_HEIGHT,
        draggable: true,
        connectable: false,
        selectable: false,
        data: {
          rune: stage.rune,
          kind: entry.kind,
          glyph: entry.glyph,
          displayName: entry.displayName,
          summary: stageSummary(stage),
          selected: stage.id === selectedStageId,
          issue,
          isFirst: index === 0,
          isLast: index === stages.length - 1,
        },
      };
    });
  }, [stages, selectedStageId, positions, compiled]);

  const edges = useMemo<Edge[]>(() => {
    const result: Edge[] = [];
    for (let index = 0; index < stages.length - 1; index += 1) {
      const source = stages[index];
      const target = stages[index + 1];
      if (!source || !target) continue;
      result.push({
        id: `${source.id}->${target.id}`,
        source: source.id,
        target: target.id,
        type: 'default',
        markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: EDGE_COLOR },
        style: { stroke: EDGE_COLOR, strokeWidth: 1.5 },
      });
    }
    return result;
  }, [stages]);

  const handleNodesChange = useCallback<OnNodesChange<RuneFlowNode>>((changes) => {
    setPositions((previous) => {
      let next: Record<string, XYPosition> | null = null;
      for (const change of changes) {
        if (change.type === 'position' && change.position) {
          next ??= { ...previous };
          next[change.id] = change.position;
        }
      }
      return next ?? previous;
    });
  }, []);

  const handleNodeClick = useCallback(
    (_event: unknown, node: RuneFlowNode) => {
      selectStage(node.id);
    },
    [selectStage],
  );

  const handlePaneClick = useCallback(() => {
    selectStage(null);
  }, [selectStage]);

  if (stages.length === 0) {
    return (
      <div className="pipeline-flow pipeline-empty muted">
        Add runes from the palette to build a pipeline.
      </div>
    );
  }

  return (
    <div className="pipeline-flow">
      <ReactFlow<RuneFlowNode, Edge>
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        onNodesChange={handleNodesChange}
        onNodeClick={handleNodeClick}
        onPaneClick={handlePaneClick}
        nodesConnectable={false}
        elementsSelectable={false}
        panOnDrag
        zoomOnScroll={false}
        zoomOnDoubleClick={false}
        minZoom={0.5}
        maxZoom={1.2}
        fitView
        fitViewOptions={FIT_VIEW_OPTIONS}
        forceColorMode="dark"
        aria-label="Rune pipeline"
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1} color="#2a3154" />
        <Controls showInteractive={false} position="bottom-left" />
        <FitViewOnChange orderKey={orderKey} />
      </ReactFlow>
    </div>
  );
}

export function RunePipeline({ compiled }: { compiled: CompileResult }) {
  return (
    <ReactFlowProvider>
      <PipelineCanvas compiled={compiled} />
    </ReactFlowProvider>
  );
}
