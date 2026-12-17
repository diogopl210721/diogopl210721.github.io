import { SHEET_W, SHEET_H } from './Sheet.jsx';

function nomeArquivo(dados, ext, pre = 'Isometrico') {
  const c = (dados.cliente || 'isometrico').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '_').replace(/^_|_$/g, '');
  return `${pre}_${c}_${dados.data || ''}.${ext}`;
}

async function svgParaCanvas(svg, escala = 2.4) {
  const clone = svg.cloneNode(true);
  clone.setAttribute('width', SHEET_W);
  clone.setAttribute('height', SHEET_H);
  const xml = new XMLSerializer().serializeToString(clone);
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    await new Promise((ok, err) => { img.onload = ok; img.onerror = () => err(new Error('falha ao renderizar a folha')); img.src = url; });
    const cv = document.createElement('canvas');
    cv.width = SHEET_W * escala; cv.height = SHEET_H * escala;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    return cv;
  } finally { URL.revokeObjectURL(url); }
}

async function compartilharOuBaixar(blob, nome, compartilhar) {
  const file = new File([blob], nome, { type: blob.type });
  if (compartilhar && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: nome });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export async function exportPDF(svg, dados, compartilhar = false) {
  const { jsPDF } = await import('jspdf');
  const cv = await svgParaCanvas(svg, 2.4);
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  pdf.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 297, 210);
  pdf.setProperties({ title: `Isométrico de instalação - ${dados.cliente || ''}` });
  await compartilharOuBaixar(pdf.output('blob'), nomeArquivo(dados, 'pdf'), compartilhar);
}

export async function exportPNG(svg, dados) {
  const cv = await svgParaCanvas(svg, 2);
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
  await compartilharOuBaixar(blob, nomeArquivo(dados, 'png'), false);
}

export async function exportSheetImagem(svg) { const cv = await svgParaCanvas(svg, 2.4); return cv.toDataURL('image/jpeg', 0.92); }

export async function exportCroquiPDF(svg, dados, compartilhar = false) {
  const { jsPDF } = await import('jspdf');
  const cv = await svgParaCanvas(svg, 2.4);
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  pdf.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 297, 210);
  pdf.setProperties({ title: `Croqui - ${dados.cliente || ''}` });
  await compartilharOuBaixar(pdf.output('blob'), nomeArquivo(dados, 'pdf', 'Croqui'), compartilhar);
}
export async function exportCroquiPNG(svg, dados) {
  const cv = await svgParaCanvas(svg, 2);
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
  await compartilharOuBaixar(blob, nomeArquivo(dados, 'png', 'Croqui'), false);
}
