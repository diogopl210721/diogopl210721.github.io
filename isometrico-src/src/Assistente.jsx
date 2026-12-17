import React, { useMemo, useState } from 'react';
import { revisarProjeto, passosAssistente } from './revisao.js';
import { gerarLista, segLen, famDe, zonasPressao, infoMedidores, descOf } from './geometry.js';
import { vazaoDe, nomeAparelho } from './Pecas3D.jsx';
import { supa } from './supa.js';

const COR = { erro: '#b91c1c', atencao: '#b45309', dica: '#1d4ed8' };
const ICO = { erro: '⛔', atencao: '⚠️', dica: '💡' };

// resumo do projeto em texto para a IA revisar
export function resumoParaIA(model, dados, lista) {
  const ZP = zonasPressao(model, dados), MI = infoMedidores(model, dados);
  const trechos = Object.values(model.segs || {}).map((s) => ({ id: s.id, de: s.a, para: s.b, material: famDe(s, dados), diametro: s.d, comprimento_m: Number(segLen(model, s).toFixed(2)), existente: !!s.existente, enterrado: !!s.oculto, pressao: ZP.zona[s.id] }));
  const nos = Object.entries(model.nodes || {}).map(([id, n]) => ({ id, tipo: n.tipo, equipamento: n.tipo === 'ponto' && n.aparelho ? `${nomeAparelho(n)} (${vazaoDe(n)} kg/h${n.altaPressao ? ', alta pressão' : ''})` : n.equip || undefined, pressao_chegada: ZP.porNo[id], trocas: n.trocas && Object.keys(n.trocas).length ? Object.entries(n.trocas).map(([a, b]) => `${a} → ${b} ${descOf(b)}`) : undefined, pecas_incluidas: n.pecas?.length ? n.pecas.map((p) => `${p.qtd}× ${p.cod} ${descOf(p.cod)}`) : undefined, pecas_da_ponta_em_ordem: n.cadeia?.length ? n.cadeia.map((p) => `${p.cod} ${descOf(p.cod) || p.desc}`) : undefined, medidor: MI[id] }));
  const centrais = Object.values(model.centrais || {}).map((c) => ({ tanque: c.tanque, qtd: c.qtd, regulagem: c.regulagem, vaporizadores: c.vap || 0 }));
  return { cliente: dados.cliente, pressao_rede: dados.pressao || 'automática', trechos, nos, centrais, lista_pecas: (lista?.linhas || []).map((l) => `${l.qtd} ${l.un} ${l.cod || '—'} ${l.desc}`), avisos_motor: lista?.avisos || [] };
}

import { hashModelo } from './geometry.js';
export { hashModelo };

export default function Assistente({ model, dados, setSel, irPara, abrirFoto, setDados, usuario, update }) {
  const [aberto, setAberto] = useState(false);
  const [ia, setIa] = useState(null); // { carregando, itens, erro }
  const lista = useMemo(() => gerarLista(model, dados), [model, dados]);
  const rev = useMemo(() => revisarProjeto(model, dados, lista), [model, dados, lista]);
  const passos = passosAssistente(model, dados, rev);
  const feitos = passos.filter((p) => p.ok).length;
  const erros = rev.filter((r) => r.nivel === 'erro').length;
  const proximo = passos.find((p) => !p.ok);
  const ir = (r) => {
    if (r.alvo?.tipo === 'node' || r.alvo?.tipo === 'seg' || r.alvo?.tipo === 'central') { setSel({ tipo: r.alvo.tipo, id: r.alvo.id }); setAberto(false); }
    else if (r.aba) irPara(r.aba);
  };
  const revisarIA = async () => {
    setIa({ carregando: true });
    try {
      const { data, error } = await supa.functions.invoke('iso-ia', { body: { acao: 'revisar', projeto: resumoParaIA(model, dados, lista), achados_regras: rev.map((r) => `${r.nivel}: ${r.titulo} — ${r.texto}`) } });
      if (error) throw new Error(error.message);
      if (data?.erro) throw new Error(data.erro);
      setIa({ itens: data.itens || [], resumo: data.resumo });
    } catch (e) {
      setIa({ erro: /not found|404|Failed to send/i.test(e.message) ? 'A revisão por IA ainda não está ativada no servidor (falta configurar a chave da IA).' : e.message });
    }
  };
  return (
    <>
      <button className={'assist-btn' + (erros ? ' com-erro' : feitos === passos.length ? ' ok' : '')} onClick={() => setAberto(!aberto)}>
        🧭<i className="assist-lbl"> Assistente</i> <span>{erros ? `${erros} erro${erros > 1 ? 's' : ''}` : `${feitos}/${passos.length}`}</span>
      </button>
      {aberto && (
        <div className="assist">
          <div className="assist-cab"><b>🧭 Assistente do isométrico</b><button onClick={() => setAberto(false)}>✕</button></div>
          <div className="assist-corpo">
            <div className="assist-prog"><div style={{ width: `${(feitos / passos.length) * 100}%` }} /></div>
            {proximo ? <div className="assist-prox"><b>Próximo passo:</b> {proximo.titulo}<br /><span>{proximo.dica}</span>{proximo.aba && <button onClick={() => irPara(proximo.aba)}>Ir agora →</button>}</div>
              : <div className="assist-prox ok"><b>Tudo pronto!</b> Confira a folha e gere o PDF.<button onClick={() => irPara('folha')}>Ver folha →</button></div>}
            <ol className="assist-passos">
              {passos.map((p) => <li key={p.id} className={p.ok ? 'ok' : ''}>{p.ok ? '✅' : '⬜'} {p.titulo}</li>)}
            </ol>
            <button className="assist-foto" onClick={() => { setAberto(false); abrirFoto(); }}>📷 Desenhar a rede a partir de uma foto</button>
            <button className="assist-foto" onClick={() => { setAberto(false); window.dispatchEvent(new Event('abrir-avaliacao')); }}>🛢 Avaliar local da central (afastamentos)</button>
            <div className="bit-toggle">
              <label className="check"><input type="checkbox" checked={dados.bitolaAuto === true} onChange={(e) => setDados?.({ bitolaAuto: e.target.checked })} /> <span>📐 <b>Aumentar o tubo sem pedir</b><br /><small className="muted">Desligado (padrão): o sistema aponta o motivo e você autoriza.</small></span></label>
              {Object.values(model.segs).filter((x) => x.dAuto).length > 0 && <span className="small muted">Ajustados: {Object.values(model.segs).filter((x) => x.dAuto).map((x) => `${x.dBase} → ${x.d} mm`).join(' · ')}</span>}
            </div>
            {Object.values(model.nodes).some((n) => n.corrigido) && (
              <div className="bit-toggle">
                <b className="small">🔧 O que o sistema corrigiu sozinho</b>
                {Object.entries(model.nodes).filter(([, n]) => n.corrigido).map(([id, n]) => <button key={id} className="link-btn" style={{ textAlign: 'left' }} onClick={() => { setSel({ tipo: 'node', id }); setAberto(false); }}>• {n.corrigido}</button>)}
              </div>
            )}
            <h4>Revisão técnica {rev.length ? `(${rev.length})` : ''}</h4>
            {!rev.length && <p className="muted small">Nenhum problema encontrado pelas regras da NBR 15526/15358 e do padrão Consigaz.</p>}
            {rev.map((r, i) => (
              <div key={i} className="assist-item" style={{ borderLeftColor: COR[r.nivel] }} onClick={() => ir(r)}>
                <b style={{ color: COR[r.nivel] }}>{ICO[r.nivel]} {r.titulo}</b>
                <span>{r.texto}</span>
                {r.fix && <button className="primary" onClick={(e) => { e.stopPropagation(); if (r.fix.evento) { window.dispatchEvent(new CustomEvent(r.fix.evento.nome, { detail: r.fix.evento })); return; } update?.((m) => { r.fix.aplicar(m); }); }}>🔧 {r.fix.rotulo}</button>}
                {(r.alvo || r.aba) && <em>Toque para ver →</em>}
              </div>
            ))}
            <h4>Revisão final por IA (engenharia)</h4>
            <p className="muted small">A IA analisa o projeto inteiro como um projetista experiente: peças, materiais, reguladores, diâmetros e o que pode ter sido esquecido.</p>
            <button className="primary wide" disabled={ia?.carregando} onClick={revisarIA}>{ia?.carregando ? 'Analisando…' : '🤖 Revisar o projeto e aprovar'}</button>
            {ia?.erro && <div className="assist-item" style={{ borderLeftColor: '#64748b' }}><span>{ia.erro}</span></div>}
            {ia?.resumo && <p className="small"><b>Parecer:</b> {ia.resumo}</p>}
            {ia?.resumo && (() => {
              const errosIA = (ia.itens || []).filter((r) => r.nivel === 'erro').length, pend = erros + errosIA;
              const aprovar = (status) => {
                if (status === 'ressalvas' && !confirm(`Há ${pend} pendência(s) apontada(s). Aprovar mesmo assim? A responsabilidade fica com o consultor e a folha mostra "Aprovado com ressalvas".`)) return;
                setDados?.({ aprovacao: { status, por: usuario || dados.consultor || '', data: new Date().toISOString(), resumo: ia.resumo, pendencias: pend, hash: hashModelo(model) } });
              };
              return (
                <div className={'aprov ' + (pend ? 'ressalva' : 'ok')}>
                  <b>{pend ? `⚠️ ${pend} pendência(s) para resolver` : '✅ Nenhum erro encontrado'}</b>
                  <span>{pend ? 'O ideal é corrigir antes de aprovar (toque nos itens para ir até eles).' : 'O projeto pode ser aprovado.'}</span>
                  {!pend && <button className="primary wide" onClick={() => aprovar('aprovado')}>✓ Aprovar projeto</button>}
                  {pend > 0 && <button className="wide" onClick={() => aprovar('ressalvas')}>Aprovar mesmo assim (risco do consultor)</button>}
                </div>
              );
            })()}
            {dados.aprovacao && <p className="small muted">{dados.aprovacao.hash === hashModelo(model) ? `Aprovado ${dados.aprovacao.status === 'ressalvas' ? 'com ressalvas ' : ''}em ${new Date(dados.aprovacao.data).toLocaleString('pt-BR')} por ${dados.aprovacao.por}.` : 'O desenho mudou depois da aprovação: revise e aprove de novo.'}</p>}
            {ia?.itens?.map((r, i) => (
              <div key={'ia' + i} className="assist-item" style={{ borderLeftColor: COR[r.nivel] || '#64748b' }} onClick={() => r.alvo_id && setSel({ tipo: model.segs?.[r.alvo_id] ? 'seg' : 'node', id: r.alvo_id })}>
                <b style={{ color: COR[r.nivel] }}>{ICO[r.nivel] || '•'} {r.titulo}</b><span>{r.texto}</span>
                {r.sugestao && <span className="sug">Sugestão: {r.sugestao}</span>}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
