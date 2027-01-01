import { useMemo } from 'react';
import { TestChamber } from './chamber/TestChamber';
import { content } from './content';
import { EditorPanel } from './editor/EditorPanel';
import { compileDocument } from './editor/pipeline';
import { useEditorStore } from './editor/store';

export function Research() {
  const mode = useEditorStore((state) => state.mode);
  const stages = useEditorStore((state) => state.stages);
  const text = useEditorStore((state) => state.text);
  const documentEpoch = useEditorStore((state) => state.documentEpoch);

  const compiled = useMemo(
    () => compileDocument({ mode, stages, text }, content),
    [mode, stages, text],
  );

  return (
    <section className="research">
      <EditorPanel compiled={compiled} />
      <TestChamber compiled={compiled} documentEpoch={documentEpoch} />
    </section>
  );
}
