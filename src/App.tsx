import { useEffect, useRef, useState } from 'react';
import * as monaco from 'monaco-editor';
import pako from 'pako';
import './App.css';

const DEFAULT = `// Пример\nconst a = 1;\nconsole.log('hello', a);\n`;

function encodeToHash(s: string) {
  const compressed = pako.deflate(s);
  let binary = '';
  const bytes = new Uint8Array(compressed);
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function decodeFromHash(hash: string) {
  try {
    const bin = atob(hash);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const decompressed = pako.inflate(bytes, { to: 'string' });
    return decompressed;
  } catch {
    return null;
  }
}

function createWorker() {
  const workerCode = `
self.onmessage = async (e) => {
  const { code, timeout = 3000 } = e.data || {};
  const send = (msg) => self.postMessage({ type: 'log', data: msg });
  const sendErr = (msg) => self.postMessage({ type: 'error', data: msg });

  const console = {
    log: (...args) => send(args.map(String).join(' ')),
    info: (...args) => send(args.map(String).join(' ')),
    warn: (...args) => send('WARN: ' + args.join(' ')),
    error: (...args) => sendErr(args.join(' '))
  };

  try {
    let finished = false;
    const runner = new Function('console', \`
      (async () => {
        \${code}
      })().catch(e => { throw e; });
    \`);
    const t = setTimeout(() => {
      if (!finished) {
        finished = true;
        self.postMessage({ type: 'error', data: 'Execution timed out' });
        try { self.close(); } catch {}
      }
    }, timeout);

    Promise.resolve(runner(console)).then(() => {
      if (!finished) { finished = true; clearTimeout(t); send('<Finished>'); }
    }).catch((err) => {
      if (!finished) { finished = true; clearTimeout(t); sendErr(String(err)); }
    });
  } catch (err) {
    sendErr(String(err));
  }
};
`;
  const blob = new Blob([workerCode], { type: 'application/javascript' });
  const url = URL.createObjectURL(blob);
  const w = new Worker(url);
  URL.revokeObjectURL(url);
  return w;
}

export default function App() {
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const providerRef = useRef<monaco.IDisposable | null>(null);
  const extraLibRef = useRef<monaco.IDisposable | null>(null);
  const [output, setOutput] = useState<string>('');
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth <= 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  useEffect(() => {
    const initial = (() => {
      const h = location.hash.slice(1);
      if (h) {
        const decoded = decodeFromHash(h);
        if (decoded) return decoded;
        try { return decodeURIComponent(escape(atob(h))); } catch { return DEFAULT; }
      }
      return localStorage.getItem('draft') || DEFAULT;
    })();

    editorRef.current = monaco.editor.create(containerRef.current!, {
      value: initial,
      language: 'javascript',
      automaticLayout: true,
      minimap: { enabled: false },
      fontSize: isMobile ? 14 : 16,
      lineNumbers: isMobile ? 'off' : 'on',
      folding: !isMobile,
      glyphMargin: false,
      lineDecorationsWidth: isMobile ? 0 : 10,
      lineNumbersMinChars: isMobile ? 0 : 5,

      // wrapping / indent
      wordWrap: 'off',
      wrappingIndent: 'none',
      insertSpaces: true,
      tabSize: 2,
      detectIndentation: false,
      renderWhitespace: 'boundary',

      // suggestions
      suggestOnTriggerCharacters: true,
      quickSuggestions: { other: true, comments: false, strings: true },
      suggestSelection: 'first',
      acceptSuggestionOnEnter: 'on'
    });

    // add extra lib for autocomplete
        type MonacoLanguagesWithTS = {
          typescript: {
            javascriptDefaults: {
              addExtraLib: (content: string, filePath?: string) => monaco.IDisposable;
            };
          };
        };
        extraLibRef.current = (monaco.languages as unknown as MonacoLanguagesWithTS).typescript.javascriptDefaults.addExtraLib(
          "declare function greet(name: string): void;",
          'inmemory://model/greetings.d.ts'
        );

    // register custom completions
    providerRef.current = monaco.languages.registerCompletionItemProvider('javascript', {
      triggerCharacters: ['.', ' '],
      provideCompletionItems: (model, position) => {
        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn
        };
        return {
          suggestions: [
            {
              label: 'log',
              kind: monaco.languages.CompletionItemKind.Snippet,
              documentation: 'console.log snippet',
              insertText: "console.log(${1:obj});",
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              range
            },
            {
              label: 'const',
              kind: monaco.languages.CompletionItemKind.Keyword,
              insertText: 'const ',
              range
            },
            {
              label: 'greet',
              kind: monaco.languages.CompletionItemKind.Function,
              documentation: 'greet(name: string)',
              insertText: 'greet(${1:name})',
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              range
            }
          ]
        };
      }
    });

    const onChange = editorRef.current.onDidChangeModelContent(() => {
      localStorage.setItem('draft', editorRef.current!.getValue());
    });

    return () => {
      onChange.dispose();
      providerRef.current?.dispose();
      extraLibRef.current?.dispose?.();
      editorRef.current?.dispose();
    };
  }, [isMobile]);

  useEffect(() => {
    return () => { workerRef.current?.terminate(); };
  }, []);

  function startWorker() {
    workerRef.current?.terminate();
    workerRef.current = createWorker();
    workerRef.current.onmessage = (e) => {
      const { type, data } = e.data as { type: string; data: string };
      if (type === 'log') setOutput(prev => prev + data + '\n');
      if (type === 'error') setOutput(prev => prev + 'Error: ' + data + '\n');
      if (type === 'clear') setOutput('');
    };
  }

  function run() {
    setOutput('');
    startWorker();
    const code = editorRef.current!.getValue();
    workerRef.current!.postMessage({ code, timeout: 3000 });
  }

  function saveToUrl() {
    const code = editorRef.current!.getValue();
    const encoded = encodeToHash(code);
    location.hash = encoded;
    setOutput(o => o + 'Saved to URL hash\n');
  }

  function clearAll() {
    editorRef.current!.setValue('');
    setOutput('');
  }

  return (
    <div className="app-container">
      <div className="toolbar">
        <button onClick={run} className="btn btn-primary">▶ Run</button>
        <button onClick={saveToUrl} className="btn">💾 Save URL</button>
        <button onClick={clearAll} className="btn btn-danger">🗑 Clear</button>
      </div>
      <div className="workspace">
        <div ref={containerRef} className="editor-pane" />
        <pre className="console-pane">{output}</pre>
      </div>
    </div>
  );
}
