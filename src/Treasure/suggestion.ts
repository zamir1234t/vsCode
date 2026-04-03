import * as monaco from 'monaco-editor';

let editorRef: monaco.editor.IStandaloneCodeEditor | null = null;

export const setEditorRef = (editor: monaco.editor.IStandaloneCodeEditor | null) => {
  editorRef = editor;
};

const suggestionState = { decorationIds: [] as string[], currentText: '' };

export const applyGhost = (text: string, pos: monaco.Position) => {
  const col = pos.column;
  if (!editorRef) return;
  suggestionState.decorationIds = editorRef.deltaDecorations(
    suggestionState.decorationIds,
    text ? [{
      range: new monaco.Range(pos.lineNumber, col, pos.lineNumber, col),
      options: { after: { content: text, inlineClassName: 'ghost-inline' } }
    }] : []
  );
  suggestionState.currentText = text;
};