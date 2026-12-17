// Exporta as listas no padrão Consigaz, preenchendo as planilhas modelo (A.ALM.002 e lista de central)
import JSZip from 'jszip';
import { MODELO_RELACAO, MODELO_CENTRAL } from './modelosXlsx.js';
import { normCentral } from './Sheet.jsx';
import { montarCentral, ARRANJOS, REGULAGENS } from './centralPecas.js';
import { estoqueOf, MOSTRAR_ESTOQUE } from './geometry.js';

const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const str = (ref, s, st) => `<c r="${ref}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${esc(s)}</t></is></c>`;
const num = (ref, n, st) => `<c r="${ref}" s="${st}"><v>${Math.round(n * 100) / 100}</v></c>`;
const vazio = (ref, st) => `<c r="${ref}" s="${st}"/>`;
const dataBR = (iso) => { if (!iso) return ''; const [y, m, d] = String(iso).split('-'); return d ? `${d}/${m}/${y}` : iso; };
const serialExcel = (iso) => { const d = iso ? new Date(iso + 'T12:00:00') : new Date(); return Math.floor((d - new Date(Date.UTC(1899, 11, 30))) / 86400000); };
const normCod = (c) => String(c || '').trim().toUpperCase();

async function baixar(zip, nome) {
  const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const file = new File([blob], nome, { type: blob.type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = nome; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
const nomeArq = (dados, tipo) => `${tipo} - ${(dados.cliente || 'cliente').replace(/[\\/:*?"<>|]/g, '')}${dados.codigo ? ' ' + dados.codigo : ''}.xlsx`;

// substitui (ou cria) uma célula dentro de uma linha existente
function setCelula(xml, ref, novo) {
  const re = new RegExp(`<c r="${ref}"(?:[^>]*/>|[^>]*>.*?</c>)`);
  if (re.test(xml)) return xml.replace(re, novo);
  return xml;
}

// ---------- 1) Ficha de relação de peças (A.ALM.002) — peças da rede ----------
export async function exportarRelacao(lista, dados) {
  const zip = await JSZip.loadAsync(b64(MODELO_RELACAO));
  const p = 'xl/worksheets/sheet1.xml';
  let xml = await zip.file(p).async('string');
  // limpa quantidades de exemplo do modelo
  xml = xml.replace(/<c r="([AE]\d+)" s="22"><v>[^<]*<\/v><\/c>/g, '<c r="$1" s="22"/>');
  // índice código -> célula de quantidade (A para coluna B, E para coluna F)
  const ss = await zip.file('xl/sharedStrings.xml').async('string');
  const strs = [...ss.matchAll(/<si>(.*?)<\/si>/gs)].map((m) => [...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((x) => x[1]).join(''));
  const pos = {};
  for (const m of xml.matchAll(/<c r="([BF])(\d+)" s="\d+" t="s"><v>(\d+)<\/v><\/c>/g)) {
    const cod = normCod(strs[+m[3]]);
    if (/^P[IM]\d/.test(cod) && !pos[cod]) pos[cod] = (m[1] === 'B' ? 'A' : 'E') + m[2];
  }
  // cabeçalho automático
  const cab = ` Data: ${dataBR(dados.data)}    Nº OS: ${dados.os || ''}    Cód. cliente: ${dados.codigo || ''}    Nome do cliente: ${dados.cliente || ''}`;
  xml = setCelula(xml, 'A4', str('A4', cab, 51));
  xml = setCelula(xml, 'A5', str('A5', ` Endereço: ${dados.endereco || ''}${dados.consultor ? '    Consultor: ' + dados.consultor : ''}`, 51));
  // quantidades
  const somar = {};
  const fora = [];
  const porMotivo = {};
  for (const l of lista) {
    if (l.motivo) { (porMotivo[l.motivo] = porMotivo[l.motivo] || []).push(l); continue; }
    const cod = normCod(l.cod);
    if (cod && pos[cod]) somar[cod] = (somar[cod] || 0) + l.qtd;
    else fora.push(l);
  }
  for (const [cod, q] of Object.entries(somar)) xml = setCelula(xml, pos[cod], num(pos[cod], q, 22));
  // peças que não constam na ficha: nova seção no final
  // rodapé: peças que não constam na ficha e peças sem estoque no almoxarifado (saldo 0)
  const semEst = MOSTRAR_ESTOQUE ? lista.filter((l) => !(l.estoque > 0)) : [];
  let ult = 209;
  const blocos = [...Object.entries(porMotivo).map(([mt, it]) => [`ADICIONAIS — ${mt.toUpperCase()}`, it]), ['PEÇAS ADICIONAIS — NÃO CONSTAM NA FICHA PADRÃO', fora], ['PEÇAS SEM ESTOQUE NO ALMOXARIFADO (SALDO 0)', semEst]].filter((x) => x[1].length);
  if (blocos.length) {
    const rows = [], mergeAdd = [];
    let r = 210;
    for (const [tit, itens] of blocos) {
      r++;
      rows.push(`<row r="${r}" spans="1:7" ht="18" customHeight="1">${['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((c) => (c === 'A' ? str('A' + r, tit, 54) : vazio(c + r, 54))).join('')}</row>`);
      mergeAdd.push(`A${r}:G${r}`);
      r++;
      rows.push(`<row r="${r}" spans="1:7" ht="20.1" customHeight="1">${str('A' + r, 'Qtd.', 8)}${str('B' + r, 'Cód. ', 10)}${str('C' + r, 'Descrição ', 10)}${vazio('D' + r, 10)}${vazio('E' + r, 10)}${vazio('F' + r, 10)}${MOSTRAR_ESTOQUE ? str('G' + r, 'Estoque', 10) : vazio('G' + r, 10)}</row>`);
      mergeAdd.push(`C${r}:F${r}`);
      for (const l of itens) {
        r++;
        const saldo = l.estoque > 0 ? l.estoque : 0;
        rows.push(`<row r="${r}" spans="1:7" ht="15.6" customHeight="1">${num('A' + r, l.qtd, 22)}${str('B' + r, l.cod || '-', 11)}${str('C' + r, l.desc, 19)}${vazio('D' + r, 19)}${vazio('E' + r, 19)}${vazio('F' + r, 19)}${MOSTRAR_ESTOQUE ? num('G' + r, saldo, 22) : vazio('G' + r, 19)}</row>`);
        mergeAdd.push(`C${r}:F${r}`);
      }
      r++;
    }
    ult = r;
    xml = xml.replace('</sheetData>', rows.join('') + '</sheetData>');
    xml = xml.replace(/<mergeCells count="(\d+)">/, (m, n) => `<mergeCells count="${+n + mergeAdd.length}">${mergeAdd.map((x) => `<mergeCell ref="${x}"/>`).join('')}`);
    xml = xml.replace('<dimension ref="A1:H209"/>', `<dimension ref="A1:H${ult}"/>`);
    let wb = await zip.file('xl/workbook.xml').async('string');
    wb = wb.replace('Plan2!$A$1:$G$211', `Plan2!$A$1:$G$${ult + 2}`);
    zip.file('xl/workbook.xml', wb);
  }
  zip.file(p, xml);
  zip.remove('xl/calcChain.xml');
  await baixar(zip, nomeArq(dados, 'Relacao de pecas'));
  return { naFicha: Object.keys(somar).length, adicionais: fora.length, semEstoque: semEst.length };
}

// ---------- 2) Lista de peças da central de gás ----------
export async function exportarCentral(model, dados) {
  const centrais = Object.values(model.centrais || {});
  if (!centrais.length) throw new Error('Não há central de gás no desenho.');
  const zip = await JSZip.loadAsync(b64(MODELO_CENTRAL));
  const p = 'xl/worksheets/sheet1.xml';
  const orig = await zip.file(p).async('string');
  const head = orig.slice(0, orig.indexOf('<sheetData>') + '<sheetData>'.length);
  const tail = orig.slice(orig.indexOf('</mergeCells>') + '</mergeCells>'.length);
  const rows = [], merges = [];
  let r = 0;
  const linha = (ht, cels) => { r++; rows.push(`<row r="${r}" spans="1:8" ht="${ht}" customHeight="1">${cels(r)}</row>`); return r; };
  const C = 'ABCDEFGH'.split('');

  centrais.forEach((c0, idx) => {
    const c = normCentral(c0);
    const mc = montarCentral(c);
    const n = String(c.qtd).padStart(2, '0');
    const arr = (ARRANJOS[c.arranjo] || c.arranjo || '').toUpperCase();
    const extras = [c.vap ? `${c.vap} VAPORIZADOR${c.vap > 1 ? 'ES' : ''} ${c.vapCap} KG/H` : '', c.filtro ? 'FILTRO P90' : '', c.bloqueador ? 'BLOQUEADOR DE LÍQUIDO' : '', c.tomada ? 'TOMADA DE ABASTECIMENTO A DISTÂNCIA' : '', c.pit === 'central' ? 'PIT STOP' : ''].filter(Boolean).join(' + ');
    const titulo = c.pit === 'exclusivo' ? `LISTA DE PEÇAS DO PIT STOP COM ${n} ${c.tanque}${c.orient === 'h' ? 'H' : 'V'}` : `LISTA DE PEÇAS PARA CENTRAL DE GÁS COM ${n} ${c.tanque}${c.orient === 'h' ? ' HORIZONTAL' : ''} ${arr}${extras ? ' + ' + extras : ''}`;
    const pres = 'ALTA / BAIXA';
    const ini = r + 1;
    if (idx > 0) linha('9.2', (k) => C.map((x) => vazio(x + k, 8)).join(''));
    // cabeçalho
    const r1 = linha('23.25', (k) => vazio('A' + k, 10) + vazio('B' + k, 11) + vazio('C' + k, 11) + vazio('D' + k, 12) + str('E' + k, titulo, 13) + vazio('F' + k, 14) + vazio('G' + k, 15) + str('H' + k, 'P.TRABALHO', 16));
    const r2 = linha('12.75', (k) => str('A' + k, `PRESSÃO TRABALHO: ${pres}`, 13) + vazio('B' + k, 14) + str('C' + k, 'MODELO DO TANQUE:', 39) + vazio('D' + k, 39) + str('E' + k, c.tanque + (c.orient === 'h' ? ' H' : c.tanque === 'B100' || c.tanque === 'B190' ? '' : ' V'), 9) + str('F' + k, 'QUANTIDADE TANQUES:', 41) + num('G' + k, c.qtd, 9) + vazio('H' + k, 17));
    const r3 = linha('12.75', (k) => str('A' + k, `Cliente: ${dados.cliente || ''}   Cód.: ${dados.codigo || ''}   Data: ${dataBR(dados.data)}   Base: ${mc.base || '-'}${mc.exato ? '' : ' (ajustado)'}`, 11) + ['B', 'C', 'D', 'E', 'F'].map((x) => vazio(x + k, 11)).join('') + vazio('G' + k, 12) + vazio('H' + k, 17));
    merges.push(`A${r1}:D${r1}`, `E${r1}:G${r1}`, `H${r1}:H${r3}`, `A${r2}:B${r2}`, `C${r2}:D${r2}`, `A${r3}:G${r3}`);
    // itens de montagem
    const secao = (`LISTA DE PEÇAS ${/PRESS/i.test(mc.secao || '') ? 'DE ' + mc.secao : '— ' + (mc.secao || 'PADRÃO')}`).toUpperCase();
    const r4 = linha('12', (k) => str('A' + k, secao, 18) + ['B', 'C', 'D', 'E', 'F'].map((x) => vazio(x + k, 19)).join('') + vazio('G' + k, 20) + str('H' + k, 'ALTA PRESSÃO', 16));
    merges.push(`A${r4}:G${r4}`);
    const r5 = linha('12', (k) => str('A' + k, 'QUANTIDADE', 5) + str('B' + k, 'ITEM', 5) + str('C' + k, 'DESCRIÇÃO', 22) + vazio('D' + k, 23) + vazio('E' + k, 23) + vazio('F' + k, 23) + vazio('G' + k, 24) + vazio('H' + k, 17));
    merges.push(`C${r5}:G${r5}`);
    const itens = [...mc.itens];
    if (!itens.some((i) => /^TANQUE/i.test(i.desc))) itens.unshift({ qtd: c.qtd, cod: '', desc: `TANQUE ${c.tanque}` });
    itens.sort((x, y) => ['', 'tanque', 'tomada'].indexOf(x.grp || '') - ['', 'tanque', 'tomada'].indexOf(y.grp || ''));
    let grpAnt = '';
    for (const it of itens) {
      if ((it.grp || '') !== grpAnt) {
        grpAnt = it.grp || '';
        const tt = grpAnt === 'tanque' ? `MATERIAL POR TANQUE DENTRO DA CENTRAL (REDE LÍQUIDA) — ${c.qtd} × ${c.tanque}` : 'TOMADA DE ABASTECIMENTO (REDE LÍQUIDA)';
        const kh = linha('12', (k) => str('A' + k, tt, 18) + ['B', 'C', 'D', 'E', 'F'].map((x) => vazio(x + k, 19)).join('') + vazio('G' + k, 20) + vazio('H' + k, 21));
        merges.push(`A${kh}:G${kh}`);
      }
      const k = linha('12', (k) => num('A' + k, it.qtd, Number.isInteger(it.qtd) ? 6 : 7) + str('B' + k, it.cod || '-', 5) + str('C' + k, it.desc, 22) + vazio('D' + k, 23) + vazio('E' + k, 23) + vazio('F' + k, 23) + vazio('G' + k, 24) + vazio('H' + k, 17));
      merges.push(`C${k}:G${k}`);
    }
    const rf = linha('9.2', (k) => vazio('A' + k, 8) + vazio('B' + k, 8) + vazio('C' + k, 10) + vazio('D' + k, 11) + vazio('E' + k, 11) + vazio('F' + k, 11) + vazio('G' + k, 12) + vazio('H' + k, 21));
    merges.push(`C${rf}:G${rf}`, `H${r4}:H${rf}`);
    // itens por requisição
    if (mc.req?.length) {
      const rq = linha('12', (k) => str('A' + k, 'OS ITENS ABAIXO SÃO SOMENTE POR REQUISIÇÃO - NÃO COLOCAR NA LISTA DE PEÇAS DA ORDEM DE SERVIÇO', 25) + ['B', 'C', 'D', 'E', 'F', 'G'].map((x) => vazio(x + k, 26)).join('') + vazio('H' + k, 27));
      merges.push(`A${rq}:H${rq}`);
      const rh = linha('12', (k) => str('A' + k, 'QUANTIDADE', 5) + str('B' + k, 'ITEM', 5) + str('C' + k, 'DESCRIÇÃO', 22) + vazio('D' + k, 23) + vazio('E' + k, 23) + vazio('F' + k, 23) + vazio('G' + k, 23) + vazio('H' + k, 24));
      merges.push(`C${rh}:H${rh}`);
      for (const it of mc.req) {
        const k = linha('12', (k) => num('A' + k, it.qtd, 6) + str('B' + k, it.cod || '-', 5) + str('C' + k, it.desc, 22) + vazio('D' + k, 23) + vazio('E' + k, 23) + vazio('F' + k, 23) + vazio('G' + k, 23) + vazio('H' + k, 24));
        merges.push(`C${k}:H${k}`);
      }
    }
    // observações do sistema
    const nEst = mc.itens.filter((i) => i.estimado).length;
    const notas = [...(mc.notas || []), ...(nEst ? [`${nEst} item(ns) com quantidade recalculada pelo sistema a partir dos padrões — conferir antes de requisitar.`] : [])];
    if (notas.length) {
      for (const t of notas) {
        const k = linha(t.length > 120 ? '20' : '12', (k) => str('A' + k, 'OBS.: ' + t, 22) + ['B', 'C', 'D', 'E', 'F', 'G'].map((x) => vazio(x + k, 23)).join('') + vazio('H' + k, 24));
        merges.push(`A${k}:H${k}`);
      }
    } else {
      const k = linha('9.2', (k) => vazio('A' + k, 31) + ['B', 'C', 'D', 'E', 'F', 'G'].map((x) => vazio(x + k, 32)).join('') + vazio('H' + k, 33));
      merges.push(`A${k}:H${k}`);
    }
    // peças da central sem estoque no almoxarifado (saldo 0)
    const semEst = MOSTRAR_ESTOQUE ? itens.filter((it) => it.cod && !(estoqueOf(it.cod)?.qtd > 0)) : [];
    if (semEst.length) {
      const h = linha('12', (k) => str('A' + k, 'PEÇAS SEM ESTOQUE NO ALMOXARIFADO (SALDO 0)', 25) + ['B', 'C', 'D', 'E', 'F', 'G'].map((x) => vazio(x + k, 26)).join('') + vazio('H' + k, 27));
      merges.push(`A${h}:H${h}`);
      const hh = linha('12', (k) => str('A' + k, 'QUANTIDADE', 5) + str('B' + k, 'ITEM', 5) + str('C' + k, 'DESCRIÇÃO', 22) + vazio('D' + k, 23) + vazio('E' + k, 23) + vazio('F' + k, 23) + vazio('G' + k, 24) + str('H' + k, 'ESTOQUE', 5));
      merges.push(`C${hh}:G${hh}`);
      for (const it of semEst) {
        const k = linha('12', (k) => num('A' + k, it.qtd, Number.isInteger(it.qtd) ? 6 : 7) + str('B' + k, it.cod, 5) + str('C' + k, it.desc, 22) + vazio('D' + k, 23) + vazio('E' + k, 23) + vazio('F' + k, 23) + vazio('G' + k, 24) + num('H' + k, 0, 6));
        merges.push(`C${k}:G${k}`);
      }
    }
    void ini;
  });
  // rodapé
  const quem = dados.desenhista || dados.consultor || '';
  const a = linha('12', (k) => str('A' + k, `Data de elaboração:   ${dataBR(dados.data)}`, 34) + vazio('B' + k, 35) + vazio('C' + k, 36) + str('D' + k, 'Data de revisão:', 2) + num('E' + k, serialExcel(dados.data), 4) + vazio('F' + k, 1) + str('G' + k, 'Revisão:', 34) + vazio('H' + k, 36));
  const b = linha('12', (k) => str('A' + k, `Elaborado por:   ${quem}`, 34) + vazio('B' + k, 35) + vazio('C' + k, 36) + str('D' + k, 'Revisado por:', 2) + str('E' + k, dados.consultor || '', 3) + vazio('F' + k, 1) + str('G' + k, dados.revisao || '0', 37) + vazio('H' + k, 38));
  merges.push(`A${a}:C${a}`, `G${a}:H${a}`, `A${b}:C${b}`, `G${b}:H${b}`);
  let xml = head + rows.join('') + `</sheetData><mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` + tail;
  xml = xml.replace(/<dimension ref="[^"]+"\/>/, `<dimension ref="A1:H${r}"/>`).replace('view="pageBreakPreview" zoomScale="60"', 'zoomScale="100"');
  xml = xml.replace(/<pageSetup [^/]*\/>/, (m) => m.replace(/scale="\d+"/, 'scale="84" fitToHeight="0"'));
  zip.file(p, xml);
  await baixar(zip, nomeArq(dados, 'Lista da central'));
}
