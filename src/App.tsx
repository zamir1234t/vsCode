import { useEffect, useRef, useState } from 'react';
import * as monaco from 'monaco-editor';
import pako from 'pako';
import './App.css';
import {getProxyUrl} from './Treasure/Treasure1'

import warehouseRawData from './json/Warehouse.json';

interface WarehouseItem {
  title: string;
  url: string;
}

interface WarehouseData {
  data: WarehouseItem[];
}

const data = warehouseRawData as WarehouseData;
const DEFAULT = `// Твой код здесь\nconst a = 1;\nconsole.log('hello', a);\n`;



function decodeFromHash(hash: string) {
  try {
    const bin = atob(hash);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return pako.inflate(bytes, { to: 'string' });
  } catch { return null; }
}

function createWorker() {
  const workerCode = `
self.onmessage = async (e) => {
  const { code, timeout = 3000 } = e.data || {};
  const send = (msg) => self.postMessage({ type: 'log', data: msg });
  const sendErr = (msg) => self.postMessage({ type: 'error', data: msg });
  const console = { log: (...args) => send(args.map(String).join(' ')), error: (...args) => sendErr(args.join(' ')) };
  try {
    let finished = false;
    const runner = new Function('console', \`(async () => { \${code} })().catch(e => { throw e; });\`);
    const t = setTimeout(() => { if (!finished) { finished = true; self.postMessage({ type: 'error', data: 'Timed out' }); self.close(); } }, timeout);
    Promise.resolve(runner(console)).then(() => { if (!finished) { finished = true; clearTimeout(t); send('<Finished>'); } }).catch(err => { if (!finished) { finished = true; clearTimeout(t); sendErr(String(err)); } });
  } catch (err) { sendErr(String(err)); }
};`;
  const blob = new Blob([workerCode], { type: 'application/javascript' });
  const url = URL.createObjectURL(blob);
  const w = new Worker(url);
  URL.revokeObjectURL(url);
  return w;
}

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const workerRef = useRef<Worker | null>(null);

  const [output, setOutput] = useState('');
  const [isMobile, setIsMobile] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [sidebarUrl, setSidebarUrl] = useState<string>('');

 

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth <= 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  useEffect(() => {
    const initialCode = (() => {
      const h = location.hash.slice(1);
      if (h) return decodeFromHash(h) || DEFAULT;
      return localStorage.getItem('draft') || DEFAULT;
    })();

    editorRef.current = monaco.editor.create(containerRef.current!, {
      value: initialCode,
      language: 'javascript',
      theme: 'vs-dark',
      automaticLayout: true,
      fontSize: isMobile ? 14 : 16,
      minimap: { enabled: false },
      wordWrap: 'on'
    });

    const suggestionState = { decorationIds: [] as string[], currentText: '' };
    const applyGhost = (text: string, pos: monaco.Position) => {
      const col = pos.column;
      suggestionState.decorationIds = editorRef.current!.deltaDecorations(
        suggestionState.decorationIds,
        text ? [{
          range: new monaco.Range(pos.lineNumber, col, pos.lineNumber, col),
          options: { after: { content: text, inlineClassName: 'ghost-inline' } }
        }] : []
      );
      suggestionState.currentText = text;
    };

    editorRef.current.onDidChangeModelContent(() => {
      localStorage.setItem('draft', editorRef.current!.getValue());
      const model = editorRef.current?.getModel();
      const pos = editorRef.current?.getPosition();
      if (model && pos) {
        const line = model.getLineContent(pos.lineNumber);
        const hint = line.endsWith("console.log(") ? "'Hello World');" : "";
        applyGhost(hint, pos);
      }
    });

    editorRef.current.addCommand(monaco.KeyCode.Tab, () => {
      if (suggestionState.currentText) {
        const pos = editorRef.current!.getPosition()!;
        editorRef.current!.executeEdits('ai', [{ range: new monaco.Range(pos.lineNumber, pos.column, pos.lineNumber, pos.column), text: suggestionState.currentText }]);
        applyGhost('', editorRef.current!.getPosition()!);
      } else {
        editorRef.current!.trigger('keyboard', 'tab', {});
      }
    });

    return () => editorRef.current?.dispose();
  }, [isMobile]);

  const runCode = () => {
    setOutput('');
    workerRef.current?.terminate();
    workerRef.current = createWorker();
    workerRef.current.onmessage = (e) => {
      const { type, data } = e.data;
      setOutput(prev => prev + (type === 'error' ? 'ERR: ' : '') + data + '\n');
    };
    workerRef.current.postMessage({ code: editorRef.current!.getValue() });
  };

  return (
    <div className="app-container">
      <div className="toolbar">
        <button onClick={runCode} className="btn btn-primary">▶ Run</button>
        <button onClick={() => setIsSidebarOpen(true)} className="btn">📦 Склад</button>
      </div>

      <div className={`sidebar ${isSidebarOpen ? 'open' : ''}`}>
        <button className="close-btn" onClick={() => setIsSidebarOpen(false)}>×</button>
        <div className="sidebar-content">
          <h3>Ваш склад</h3>
          <div className="warehouse-grid">
            {data.data.map((item, index) => (
              <button
                key={index}
                className="tag-btn"
                onClick={() => setSidebarUrl(getProxyUrl(item.url))}
              >
                {item.title}
              </button>
            ))}
          </div>

          <div className="viewer-section">
            {sidebarUrl ? (
              <>
                <div className="viewer-header">
                  <a href={sidebarUrl } target="_blank" rel="noreferrer">
                    🔗 Открыть в новом окне
                  </a>
                </div>
                <iframe
                  src={sidebarUrl}
                  className="warehouse-iframe"
                  title="Viewer"
                  sandbox="allow-scripts allow-same-origin allow-forms"
                />
              </>
            ) : (
              <div className="placeholder">Выберите элемент из списка выше</div>
            )}
          </div>
        </div>
      </div>

      {isSidebarOpen && <div className="overlay" onClick={() => setIsSidebarOpen(false)}></div>}

      <div className="workspace">
        <div ref={containerRef} className="editor-pane" />
        <pre className="console-pane">{output}</pre>
      </div>
    </div>
  );
}