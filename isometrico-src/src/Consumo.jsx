import { consumoCentral } from './calculos.js';
import React from 'react';
import { APARELHOS, TANQUES, vazaoDe, nomeAparelho } from './Pecas3D.jsx';
import { sugerirCentral, perdaCarga } from './calculos.js';
import { diamLabel } from './rules.js';

// vaporização natural por recipiente (kg/h) — planilha "Vazão dos equipamentos" Consigaz
const VAP_TQ = { B100: 2.5, B190: 4, B500: 7, B1000: 11, B2000: 22, B4000: 44 };
const fmt = (v, c = 2) => (Number.isFinite(v) ? v.toFixed(c).replace('.', ',') : '—');
const num = (t) => { const n = Number(String(t).replace(',', '.')); return Number.isFinite(n) ? n : 0; };

// linhas da planilha: equipamentos do desenho (agrupados) + linhas manuais
export function linhasConsumo(model, dados) {
  const grupos = new Map();
  for (const n of Object.values(model.nodes)) {
    if (n.tipo !== 'ponto' || !n.aparelho) continue;
    const nome = nomeAparelho(n).toUpperCase(), vz = vazaoDe(n);
    const k = nome + '|' + vz;
    const g = grupos.get(k) || { key: k, nome, vazao: vz, qtd: 0, auto: true };
    g.qtd++; grupos.set(k, g);
  }
  const ov = dados.consumo || {};
  const pressao = /alta|1,5|3,0/i.test(dados.pressao || '') ? 'ALTA' : 'BAIXA';
  const linhas = [...grupos.values(), ...(dados.consumoExtra || []).map((x, i) => ({ ...x, key: 'x' + i, manual: true, idx: i }))]
    .map((l) => {
      const o = ov[l.key] || {};
      const r = { ...l, qtd: o.qtd ?? l.qtd ?? 1, vazao: o.vazao ?? l.vazao ?? 0, horas: o.horas ?? l.horas ?? 8, dias: o.dias ?? l.dias ?? 25, pressao: o.pressao ?? l.pressao ?? pressao };
      r.total = r.qtd * r.vazao; r.mes = r.total * r.horas * r.dias;
      return r;
    });
  const somaKgh = linhas.reduce((a, l) => a + l.total, 0), somaMes = linhas.reduce((a, l) => a + l.mes, 0);
  const simult = somaKgh < 25 ? somaMes / 3 : somaMes / 4;
  return { linhas, somaKgh, somaMes, simult };
}

export default function Consumo({ model, dados, setDados, flash, inserirCentral }) {
  const { linhas, somaKgh, somaMes, simult } = linhasConsumo(model, dados);
  const setOv = (key, patch) => setDados({ consumo: { ...(dados.consumo || {}), [key]: { ...((dados.consumo || {})[key] || {}), ...patch } } });
  const setExtra = (i, patch) => { const ex = [...(dados.consumoExtra || [])]; ex[i] = { ...ex[i], ...patch }; setDados({ consumoExtra: ex }); };
  const centrais = Object.values(model.centrais || {});
  const exportar = (tipo) => import('./exportConsumo.js').then((x) => x[tipo](model, dados)).catch((e) => flash('Erro: ' + e.message));
  return (
    <div className="page">
      <section className="card">
        <h3>Informações técnicas — consumo de GLP</h3>
        <p className="muted small">Os equipamentos entram sozinhos a partir do desenho. Você pode alterar quantidade, vazão, horas e dias, e incluir equipamentos que não estão no desenho.</p>
        <div className="tabela-cons">
          <table>
            <thead><tr><th>Qtd</th><th>Equipamento</th><th>Vazão (kg/h)</th><th>Total (kg/h)</th><th>Pressão</th><th>Horas/dia</th><th>Dias/mês</th><th>Consumo/mês (kg)</th><th></th></tr></thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.key}>
                  <td data-l="Qtd"><input inputMode="decimal" value={l.qtd} onChange={(e) => setOv(l.key, { qtd: num(e.target.value) })} /></td>
                  <td data-l="Equipamento" className="td-nome">{l.manual ? <input value={l.nome || ''} placeholder="Nome do equipamento" onChange={(e) => setExtra(l.idx, { nome: e.target.value.toUpperCase() })} /> : l.nome}</td>
                  <td data-l="Vazão (kg/h)"><input inputMode="decimal" value={String(l.vazao).replace('.', ',')} onChange={(e) => setOv(l.key, { vazao: num(e.target.value) })} /></td>
                  <td data-l="Total (kg/h)"><b>{fmt(l.total)}</b></td>
                  <td data-l="Pressão"><select value={l.pressao} onChange={(e) => setOv(l.key, { pressao: e.target.value })}><option>BAIXA</option><option>ALTA</option></select></td>
                  <td data-l="Horas/dia"><input inputMode="decimal" value={l.horas} onChange={(e) => setOv(l.key, { horas: num(e.target.value) })} /></td>
                  <td data-l="Dias/mês"><input inputMode="decimal" value={l.dias} onChange={(e) => setOv(l.key, { dias: num(e.target.value) })} /></td>
                  <td data-l="Consumo/mês (kg)"><b>{fmt(l.mes, 1)}</b></td>
                  <td className="td-x">{l.manual && <button onClick={() => setDados({ consumoExtra: (dados.consumoExtra || []).filter((_, j) => j !== l.idx) })}>✕</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row-btns" style={{ marginTop: 10 }}>
          <select defaultValue="" onChange={(e) => { if (!e.target.value) return; const [nome, vz] = e.target.value.split('|'); setDados({ consumoExtra: [...(dados.consumoExtra || []), { nome, vazao: +vz, qtd: 1 }] }); e.target.value = ''; }}>
            <option value="">＋ Incluir equipamento da tabela…</option>
            {[['FOGÃO INDUSTRIAL 1 BOCA SIMPLES', 0.4], ['FOGÃO INDUSTRIAL 1 BOCA DUPLA', 0.6], ['POLENTEIRA 1 BOCA SIMPLES', 0.4], ['CHAPA', 0.6], ['BROILER', 0.6], ['COOKTOP RESIDENCIAL 4 BOCAS', 0.6], ['AQUECEDOR DE PASSAGEM 20 L', 1.5], ['FORNO DE PANIFICADORA', 1.5], ['FRITADEIRA', 1.2]].map(([n, v]) => <option key={n} value={`${n}|${v}`}>{n} · {String(v).replace('.', ',')} kg/h</option>)}
          </select>
          <button onClick={() => setDados({ consumoExtra: [...(dados.consumoExtra || []), { nome: '', vazao: 0, qtd: 1 }] })}>＋ Linha em branco</button>
        </div>
      </section>
      <section className="card resumo-cons">
        <div><span>Soma consumo equipamentos</span><b>{fmt(somaKgh)} kg/h</b></div>
        <div><span>Soma consumo GLP</span><b>{fmt(somaMes, 1)} kg/mês</b></div>
        <div><span>Com simultaneidade ({somaKgh < 25 ? '÷3' : '÷4'})</span><b>{fmt(simult, 1)} kg/mês</b></div>
      </section>
      <section className="card">
        <h3>Central do desenho</h3>
        {!centrais.length && <p className="muted small">Nenhuma central inserida ainda.</p>}
        {centrais.map((c) => {
          const tq = c.tanque === 'P190' ? 'B190' : c.tanque, peq = ['B100', 'B190', 'P13', 'P45'].includes(tq);
          const cap = (VAP_TQ[tq] || 0) * (c.qtd || 1) + (peq ? 0 : (c.vap || 0) * (c.vapCap || 0));
          const kgC = consumoCentral(model, c, somaKgh);
          return <p key={c.id} className={cap >= kgC ? 'ok-cons' : 'alerta-cons'}>Central do desenho: {c.qtd} × {c.tanque}{!peq && c.vap ? ` + ${c.vap} vaporizador(es) ${c.vapCap} kg/h` : ''} → {fmt(cap, 1)} kg/h {centrais.length > 1 ? `(rede dela: ${fmt(kgC)} kg/h) ` : ''}{cap >= kgC ? '✓ atende' : '⚠ não atende a vazão dos equipamentos'}</p>;
        })}
      </section>
      {(() => {
        const sg = sugerirCentral(somaKgh);
        if (!sg) return null;
        return (
          <section className="card destaque-cons">
            <h3>💡 Central sugerida</h3>
            <p><b>{sg.qtd} × {sg.tanque}</b>{sg.vap ? ` + ${sg.vap} vaporizador(es) de ${sg.vapCap} kg/h` : ' (vaporização natural)'} → capacidade {fmt(sg.cap, 1)} kg/h para {fmt(somaKgh)} kg/h dos equipamentos.</p>
            <p className="muted small">Sugestão pela vaporização. Confira autonomia, espaço e afastamentos antes de fechar.</p>
            {inserirCentral && <button className="primary" onClick={() => inserirCentral(sg)}>{centrais.length ? 'Ir ao desenho e inserir outra central com essa configuração' : 'Inserir essa central no desenho'}</button>}
          </section>
        );
      })()}
      {(() => {
        const pc = perdaCarga(model, dados);
        if (!pc.trechos.length) return null;
        const ruins = pc.trechos.filter((t) => !t.ok);
        return (
          <section className="card">
            <h3>Dimensionamento — perda de carga ({pc.media ? 'média pressão' : 'baixa pressão'})</h3>
            <div className="grid2">
              <label>Pressão na saída da central (kPa)<input inputMode="decimal" placeholder={String(pc.P0).replace('.', ',')} value={dados.pIni ?? ''} onChange={(e) => setDados({ pIni: e.target.value.replace(',', '.') })} /></label>
              <label>Perda máxima admitida (kPa)<input inputMode="decimal" placeholder={fmt(pc.limite)} value={dados.perdaMax ?? ''} onChange={(e) => setDados({ perdaMax: e.target.value.replace(',', '.') })} /></label>
            </div>
            <p className={pc.pior > pc.limite ? 'alerta-cons' : 'ok-cons'}>{pc.pior > pc.limite ? `⚠ Perda no ponto mais distante: ${fmt(pc.pior, 3)} kPa (limite ${fmt(pc.limite)} kPa). ${ruins.length ? `Aumente o diâmetro dos ${ruins.length} trecho(s) marcados — são os que mais pesam.` : 'Aumente o diâmetro do tronco principal.'}` : `✓ Perda no ponto mais distante: ${fmt(pc.pior, 3)} kPa, dentro do limite de ${fmt(pc.limite)} kPa.`}</p>
            <div className="tabela-cons"><table>
              <thead><tr><th>Trecho</th><th>Diâmetro</th><th>Compr. equiv. (m)</th><th>Vazão (kg/h)</th><th>Perda (kPa)</th><th>Acumulada (kPa)</th><th>Veloc. (m/s)</th></tr></thead>
              <tbody>{pc.trechos.filter((t) => t.kgh > 0).map((t) => (
                <tr key={t.s.id} className={t.ok ? '' : 'linha-alerta'}><td data-l="Trecho" className="td-nome">{t.n} {t.ok ? '✓' : '⚠'}</td><td data-l="Diâmetro">{diamLabel(t.fam, t.d)}</td><td data-l="Compr. equiv. (m)">{fmt(t.L)}</td><td data-l="Vazão (kg/h)">{fmt(t.kgh)}</td><td data-l="Perda (kPa)">{fmt(t.dp, 3)}</td><td data-l="Acumulada (kPa)">{fmt(t.acum, 3)}</td><td data-l="Veloc. (m/s)">{fmt(t.vel, 1)}</td></tr>
              ))}</tbody>
            </table></div>
            <p className="muted small">Fórmulas da NBR 15526 (Pole para baixa, Renouard para média), GLP S = 1,8, comprimento +20% para conexões, vazão total sem simultaneidade. É uma estimativa: valide no projeto.</p>
          </section>
        );
      })()}
      <section className="card">
        <h3>Custo estimado do gás</h3>
        <div className="grid2">
          <label>Preço do GLP (R$/kg)<input inputMode="decimal" placeholder="Ex.: 9,50" value={dados.precoKg ?? ''} onChange={(e) => setDados({ precoKg: e.target.value })} /></label>
        </div>
        {num(dados.precoKg) > 0 && (
          <div className="resumo-cons">
            <div><span>Consumo mensal estimado (com simultaneidade)</span><b>{fmt(simult, 1)} kg</b></div>
            <div><span>Custo mensal estimado</span><b>R$ {(simult * num(dados.precoKg)).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></div>
            <div><span>Custo anual estimado</span><b>R$ {(simult * num(dados.precoKg) * 12).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></div>
          </div>
        )}
      </section>
      <section className="card">
        <div className="row-btns">
          <button className="primary" onClick={() => exportar('pdfConsumo')}>⬇ PDF padrão</button>
          <button className="primary" onClick={() => exportar('xlsxConsumo')}>⬇ Planilha Excel</button>
        </div>
      </section>
    </div>
  );
}
void APARELHOS; void TANQUES;
