import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import { linhasConsumo } from './Consumo.jsx';
import { sugerirCentral } from './calculos.js';
import { LOGO_CONSIGAZ } from './logo.js';

const f = (v, c = 2) => (Number.isFinite(v) ? v.toFixed(c).replace('.', ',') : '');
const dataBR = (iso) => { if (!iso) return ''; const [y, m, d] = String(iso).split('-'); return d ? `${d}/${m}/${y}` : iso; };
const nome = (dados, ext) => `Informacoes tecnicas - ${(dados.cliente || 'cliente').replace(/[\\/:*?"<>|]/g, '')}.${ext}`;

export function pdfConsumo(model, dados) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  paginaConsumo(doc, model, dados);
  doc.save(nome(dados, 'pdf'));
}

function paginaConsumo(doc, model, dados) {
  const { linhas, somaKgh, somaMes, simult } = linhasConsumo(model, dados);
  const W = 297;
  doc.addImage(LOGO_CONSIGAZ, 'PNG', 12, 9, 48, 14);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14);
  doc.text('INFORMAÇÕES TÉCNICAS — INDÚSTRIAS / COMÉRCIOS / SERVIÇOS', W / 2 + 20, 16, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
  doc.text(`Cliente: ${dados.cliente || ''}    Cód.: ${dados.codigo || ''}    Data: ${dataBR(dados.data)}    Consultor: ${dados.consultor || ''}`, 12, 30);
  doc.text(`Endereço: ${dados.endereco || ''}`, 12, 35);
  const cols = [['QTD', 14], ['EQUIPAMENTO', 86], ['VAZÃO (kg/h)', 26], ['TOTAL (kg/h)', 26], ['ALTA', 14], ['BAIXA', 14], ['HORAS/DIA', 22], ['DIAS/MÊS', 22], ['CONSUMO/MÊS (kg)', 49]];
  let x = 12, y = 42;
  doc.setFillColor(15, 39, 71); doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
  doc.rect(12, y, W - 24, 9, 'F');
  for (const [t, w] of cols) { doc.text(t, x + w / 2, y + 6, { align: 'center' }); x += w; }
  doc.setTextColor(20); doc.setFont('helvetica', 'normal');
  y += 9;
  for (const l of linhas) {
    x = 12;
    const vals = [String(l.qtd), l.nome || '', f(l.vazao), f(l.total), l.pressao === 'ALTA' ? 'X' : '', l.pressao === 'BAIXA' ? 'X' : '', String(l.horas), String(l.dias), f(l.mes, 1)];
    doc.rect(12, y, W - 24, 8);
    cols.forEach(([, w], i) => { doc.text(vals[i], i === 1 ? x + 2 : x + w / 2, y + 5.5, { align: i === 1 ? 'left' : 'center', maxWidth: w - 3 }); x += w; });
    y += 8;
  }
  y += 4; doc.setFont('helvetica', 'bold');
  doc.text(`SOMA CONSUMO EQUIPAMENTOS: ${f(somaKgh)} kg/h`, 12, y + 5);
  doc.text(`SOMA CONSUMO GLP: ${f(somaMes, 1)} kg/mês`, 120, y + 5);
  doc.text(`COM SIMULTANEIDADE: ${f(simult, 1)} kg/mês`, 200, y + 5);
  y += 14;
  const sg = sugerirCentral(somaKgh);
  if (sg) doc.text(`CENTRAL SUGERIDA: ${sg.qtd} x ${sg.tanque}${sg.vap ? ` + ${sg.vap} vaporizador(es) de ${sg.vapCap} kg/h` : ''} (capacidade ${f(sg.cap, 1)} kg/h)`, 12, y);
  doc.setFont('helvetica', 'normal');
  const preco = Number(String(dados.precoKg || '').replace(',', '.'));
  if (preco > 0) { doc.setTextColor(20); doc.setFontSize(10); doc.setFont('helvetica', 'bold'); doc.text(`CUSTO ESTIMADO: R$ ${(simult * preco).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/mês (R$ ${String(preco).replace('.', ',')}/kg)`, 12, 192); doc.setFont('helvetica', 'normal'); }
  doc.setFontSize(7.5); doc.setTextColor(120);
  doc.text('Vazões conforme tabela Consigaz de equipamentos. Simultaneidade: consumo mensal dividido por 3 abaixo de 25 kg/h e por 4 a partir de 25 kg/h.', 12, 200);
  doc.setTextColor(20);
}

function cabecalho(doc, titulo, dados) {
  doc.addImage(LOGO_CONSIGAZ, 'PNG', 12, 9, 48, 14);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(20);
  doc.text(titulo, 297 / 2 + 20, 16, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
  doc.text(`Cliente: ${dados.cliente || ''}    Cód.: ${dados.codigo || ''}    Data: ${dataBR(dados.data)}    Consultor: ${dados.consultor || ''}`, 12, 30);
}

const CHECK = ['Afastamentos da central conforme NBR 13523 (divisas, aberturas, ralos, fontes de ignição)', 'Abrigo ventilado, piso nivelado e acesso para abastecimento', 'Extintores e placas de sinalização instalados', 'Regulador(es) e manômetro(s) instalados e regulados', 'Válvulas de bloqueio em cada ponto de consumo acessíveis', 'Tubulação fixada, identificada (amarela) e protegida', 'Trechos enterrados com profundidade e proteção mecânica adequadas', 'Teste de estanqueidade realizado e aprovado (pressão e tempo registrados)', 'Flexíveis dentro da validade e sem dobras', 'Equipamentos com ventilação e exaustão adequadas', 'Cliente orientado sobre uso seguro e procedimento de emergência'];

export async function pdfPacote(svg, model, dados, lista) {
  const { exportSheetImagem } = await import('./exportar.js');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  if (svg) doc.addImage(await exportSheetImagem(svg), 'JPEG', 0, 0, 297, 210);
  // lista de peças
  const linhas = lista?.linhas || [];
  let pg = 0;
  for (let i = 0; i < linhas.length || i === 0; i += 26) {
    doc.addPage(); pg++;
    cabecalho(doc, 'RELAÇÃO DE PEÇAS' + (pg > 1 ? ` (cont. ${pg})` : ''), dados);
    let y = 38;
    doc.setFillColor(15, 39, 71); doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
    doc.rect(12, y, 273, 8, 'F'); doc.text('ITEM', 18, y + 5.5, { align: 'center' }); doc.text('CÓDIGO', 38, y + 5.5, { align: 'center' }); doc.text('DESCRIÇÃO', 56, y + 5.5); doc.text('QTD', 255, y + 5.5, { align: 'center' }); doc.text('UN', 275, y + 5.5, { align: 'center' });
    doc.setTextColor(20); doc.setFont('helvetica', 'normal'); y += 8;
    linhas.slice(i, i + 26).forEach((l, j) => {
      if (j % 2) { doc.setFillColor(241, 245, 249); doc.rect(12, y, 273, 5.8, 'F'); }
      doc.text(String(i + j + 1), 18, y + 4, { align: 'center' }); doc.text(l.cod || '—', 38, y + 4, { align: 'center' });
      doc.text(String(l.desc || '').slice(0, 120), 56, y + 4, { maxWidth: 185 });
      doc.text(typeof l.qtd === 'number' ? String(Math.round(l.qtd * 100) / 100).replace('.', ',') : String(l.qtd), 255, y + 4, { align: 'center' }); doc.text(l.un || '', 275, y + 4, { align: 'center' });
      y += 5.8;
    });
    if (!linhas.length) break;
  }
  doc.addPage(); paginaConsumo(doc, model, dados);
  doc.addPage(); cabecalho(doc, 'CHECKLIST DE VISTORIA DA INSTALAÇÃO', dados);
  doc.setFontSize(10.5);
  CHECK.forEach((t, i) => { const y = 44 + i * 12; doc.rect(14, y - 4.5, 5, 5); doc.text(t, 23, y); doc.setDrawColor(200); doc.line(23, y + 3, 285, y + 3); doc.setDrawColor(0); });
  doc.text('Responsável: ______________________________        Assinatura: ______________________        Data: ____/____/______', 14, 190);
  doc.setProperties({ title: `Projeto completo - ${dados.cliente || ''}` });
  doc.save(nome(dados, 'pdf').replace('Informacoes tecnicas', 'Projeto completo'));
}

export function xlsxConsumo(model, dados) {
  const { linhas, somaKgh, somaMes, simult } = linhasConsumo(model, dados);
  const aoa = [
    ['INFORMAÇÕES TÉCNICAS INDÚSTRIAS / COMÉRCIOS / SERVIÇOS'],
    [`Cliente: ${dados.cliente || ''}`, '', '', `Cód.: ${dados.codigo || ''}`, '', '', `Data: ${dataBR(dados.data)}`],
    ['QTD.', 'NOME EQUIPAMENTO', 'CONSUMO EQUIPAMENTO (Vazão kg/h)', 'CONSUMO EQUIPAMENTOS TOTAL (vazão kg/h)', 'PRESSÃO ALTA', 'PRESSÃO BAIXA', 'HORAS TRABALHO/DIA', 'QTD. DIAS DE TRABALHO POR MÊS', 'TOTAL CONSUMO POR MÊS'],
  ];
  linhas.forEach((l, i) => { const r = aoa.length + 1; aoa.push([l.qtd, l.nome, l.vazao, { f: `C${r}*A${r}` }, l.pressao === 'ALTA' ? 'X' : '', l.pressao === 'BAIXA' ? 'X' : '', l.horas, l.dias, { f: `H${r}*G${r}*D${r}` }]); void i; });
  const ult = aoa.length;
  aoa.push([]);
  aoa.push(['SOMA CONS. EQUIPAMENTOS (KG/H):', '', '', { f: `SUM(D4:D${ult})` }, '', '', 'SOMA CONS. GLP (KG/MÊS):', '', { f: `SUM(I4:I${ult})` }]);
  aoa.push(['COM SIMULTANEIDADE:', '', '', '', '', '', '', '', { f: `IF(D${ult + 2}<25,I${ult + 2}/3,I${ult + 2}/4)` }]);
  aoa.push([]);
  const sg = sugerirCentral(somaKgh);
  if (sg) aoa.push(['CENTRAL SUGERIDA:', `${sg.qtd} × ${sg.tanque}${sg.vap ? ` + ${sg.vap} vaporizador(es) de ${sg.vapCap} kg/h` : ''} (capacidade ${String(sg.cap).replace('.', ',')} kg/h)`]);
  void somaMes; void simult;
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 8 }, { wch: 40 }, { wch: 16 }, { wch: 18 }, { wch: 10 }, { wch: 10 }, { wch: 14 }, { wch: 16 }, { wch: 18 }];
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 8 } }];
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Atual');
  XLSX.writeFile(wb, nome(dados, 'xlsx'));
}
