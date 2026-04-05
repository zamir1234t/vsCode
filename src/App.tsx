import { useEffect, useRef, useState, useMemo } from 'react';
import * as monaco from 'monaco-editor';
import './App.css';
import { getProxyUrl } from './Treasure/Treasure1'
import warehouseRawData from './json/Warehouse.json';
import { decodeFromHash } from './Treasure/Treasure2'
import { applyGhost } from './Treasure/suggestion';
import { createWorker } from './Treasure/createWorker'
import { MdOutlineDocumentScanner } from "react-icons/md";
import Document from './html/document';


interface WarehouseItem {
  title: string;
  url: string;
}

interface WarehouseData {
  data: WarehouseItem[];
}

const data = warehouseRawData as WarehouseData;
const DEFAULT = `// Твой код пример\nconst a = 1;\nfunction arrayFromArgs() {
  var results = [];
  for (var i = 0; i < arguments.length; i++) {
    results.push(arguments[i]);
  }
  return results;
}

var fruits = arrayFromArgs('Apple', 'Orange', 'Banana');
console.log(fruits);\n`;

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const workerRef = useRef<Worker | null>(null);

  const [output, setOutput] = useState('');
  const [isMobile, setIsMobile] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarVisible, setIsSidebarVisible] = useState(false);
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
      localStorage.setItem('draft', DEFAULT);
      return localStorage.getItem('draft') || DEFAULT;
    })();

    editorRef.current = monaco.editor.create(containerRef.current!, {
      value: initialCode,
      language: 'javascript',
      smoothScrolling: false,
      quickSuggestions: isMobile ? false : true,
      scrollbar: {
        alwaysConsumeMouseWheel: false,
      },
      theme: 'vs-dark',
      automaticLayout: true,
      fontSize: isMobile ? 14 : 16,
      minimap: { enabled: false },
      wordWrap: 'on',
      cursorSmoothCaretAnimation: isMobile ? "off" : "on",
      stopRenderingLineAfter: 1000,
    });
    //    console.log(monaco.editor.getModels()[0].getLineContent(1)); // Debug: log first line of model
    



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
      if (applyGhost && editorRef.current) {
        const pos = editorRef.current!.getPosition()!;
        editorRef.current!.executeEdits('ai', [{ range: new monaco.Range(pos.lineNumber, pos.column, pos.lineNumber, pos.column), text: applyGhost.arguments }])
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
      localStorage.setItem('draft', editorRef.current!.getValue());
    };
    workerRef.current.postMessage({ code: editorRef.current!.getValue() });
  };

  // оптимизация для сайтов, блокирующих iframe - вычисляем прокси URL при рендере, избегая синхронных setState в effect
  const proxiedSidebarUrl = useMemo(() => {
    return sidebarUrl ? getProxyUrl(sidebarUrl) : '';
  }, [sidebarUrl]);



  return (
    <div className="app-container">
      <div className="toolbar">
        <button onClick={runCode} className="btn btn-primary text-nowrap">▶ Run</button>
        <button onClick={() => setIsSidebarOpen(true)} className="btn text-break ">📦 Склад документов</button>
        <button className="btn " onClick={() => setIsSidebarVisible(true)}><MdOutlineDocumentScanner /> документация об обновлении  </button>
      </div>
      <div className={`sidebar ${isSidebarOpen ? 'open' : ''}`}>
        <button className="close-btn" onClick={() => setIsSidebarOpen(false)}>×</button>
        <div className="sidebar-content">
          <h3>Ваш склад</h3>
          <div className="warehouse-grid">
            {data.data.map((item, index) => (
              <button
                key={index}
                className={`tag-btn ${sidebarUrl === item.url ? 'active' : ''}`}
                onClick={() => setSidebarUrl(item.url)}
              >
                {item.title}
              </button>
            ))}
          </div>

          <div className="viewer-section">
            {isSidebarOpen && proxiedSidebarUrl ? (
              <>
                <div className="viewer-header">
                  <a href={sidebarUrl} target="_blank" rel="noreferrer">
                    🔗 Открыть в новом окне
                  </a>
                </div>
                <iframe
                  src={proxiedSidebarUrl}
                  // Добавляем key, чтобы при смене ссылки iframe пересоздавался "на чистую"
                  // Add key to force iframe remount when the URL changes
                  className="warehouse-iframe"
                  title="Viewer"
                  loading="lazy"
                  // Позволяем сайту внутри iframe работать полноценно
                  sandbox="allow-scripts allow-same-origin allow-forms"
                />
              </>
            ) : (
              <div className="placeholder">
                {isSidebarOpen ? "Выберите элемент из списка выше" : ""}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="sidebar-visibility">

          <div className={`local ${isSidebarVisible ? 'visible' : ''}`}>
            <button className='close-button' onClick={() => setIsSidebarVisible(false)}>×</button>
           <h3>Документация</h3>
           <Document />
          </div>

      </div>
      {isSidebarOpen && <div className="overlay" onClick={() => setIsSidebarOpen(false)}></div>}
      {isSidebarVisible && <div className="overlays" onClick={() => setIsSidebarVisible(false)}></div>}

      <div className="workspace">
        <div ref={containerRef} className="editor-pane" />
        <pre className="console-pane">{output}</pre>
      </div>
    </div>
  );
}