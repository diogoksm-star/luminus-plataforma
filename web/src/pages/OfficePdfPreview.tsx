// luminus-native-pt: prévia PDF local, inclusive em navegadores mobile sem leitor nativo.
import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Spinner } from '../ui';

export function OfficePdfPreview({ url, name }: { url: string; name: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [width, setWidth] = useState(0);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(1, Math.floor(entry.contentRect.width - 24))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    let destroy: (() => void) | undefined;
    setDoc(null);
    setPage(1);
    setError('');
    setReady(false);
    void import('pdfjs-dist').then(async (pdfjs) => {
      if (!active) return;
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      const task = pdfjs.getDocument({ url });
      destroy = () => { void task.destroy(); };
      const loaded = await task.promise;
      if (active) setDoc(loaded);
    }).catch(() => { if (active) setError('Não foi possível mostrar este PDF. Você pode abrir em tela cheia ou baixar o arquivo.'); });
    return () => { active = false; destroy?.(); };
  }, [url]);

  useEffect(() => {
    if (!doc || !width || !canvas.current) return;
    let active = true;
    let render: RenderTask | undefined;
    setReady(false);
    void doc.getPage(page).then(async (pdfPage) => {
      if (!active || !canvas.current) return;
      const el = canvas.current;
      const viewport = pdfPage.getViewport({ scale: Math.min(width / pdfPage.getViewport({ scale: 1 }).width, 2) });
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      el.width = Math.ceil(viewport.width * ratio);
      el.height = Math.ceil(viewport.height * ratio);
      el.style.width = `${viewport.width}px`;
      el.style.height = `${viewport.height}px`;
      render = pdfPage.render({ canvas: el, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] });
      await render.promise;
      if (active) setReady(true);
    }).catch(() => { if (active) setError('Não foi possível mostrar esta página do PDF. Tente baixar o arquivo.'); });
    return () => { active = false; render?.cancel(); };
  }, [doc, page, width]);

  return (
    <div ref={wrap} className="of-pdf-reader">
      <div className="of-pdf-toolbar">
        <button className="btn small secondary" disabled={!doc || page <= 1} onClick={() => setPage((p) => p - 1)}>Anterior</button>
        <span role="status">{doc ? `Página ${page} de ${doc.numPages}` : 'Carregando PDF…'}</span>
        <button className="btn small secondary" disabled={!doc || page >= doc.numPages} onClick={() => setPage((p) => p + 1)}>Próxima</button>
      </div>
      {error ? <p role="alert">{error}</p> : !ready && <Spinner />}
      <canvas ref={canvas} role="img" aria-label={`Pré-visualização de ${name}, página ${page}`} data-ready={ready} />
    </div>
  );
}
