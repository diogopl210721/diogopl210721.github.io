import React, { useEffect, useMemo, useRef, useState } from 'react';
import { segLen, proj, layout3 } from './geometry.js';
import { MiniCroqui } from './Croqui.jsx';
import Ic from './icones.jsx';

// miniatura isométrica leve do desenho salvo (sem as peças 3D, só a rede)
function Miniatura({ model }) {
  const nodes = model?.nodes || {}, segs = Object.values(model?.segs || {});
  let L = {};
  try { L = layout3(model) || {}; } catch { L = {}; }
  const pts = Object.fromEntries(Object.keys(nodes).map((id) => [id, proj(L[id] || nodes[id].p || [0, 0, 0])]));
  const cs = Object.values(model?.centrais || {});
  const todos = [...Object.values(pts), ...cs.map((c) => { const o = c.o || nodes[c.node]?.p || [0, 0, 0]; return proj(o); })];
  if (!todos.length) return <div className="mini vazio">✏️<span>sem desenho</span></div>;
  const xs = todos.map((p) => p[0]), ys = todos.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const w = Math.max(x1 - x0, 0.5), h = Math.max(y1 - y0, 0.5), k = Math.min(200 / w, 110 / h);
  const T = ([x, y]) => [130 + (x - (x0 + x1) / 2) * k, 75 + (y - (y0 + y1) / 2) * k];
  return (
    <svg className="mini" viewBox="0 0 260 150">
      <defs><pattern id="mg" width="14" height="8" patternUnits="userSpaceOnUse"><path d="M0 8L14 0M0 0L14 8" stroke="#e2e8f0" strokeWidth=".6" /></pattern></defs>
      <rect width="260" height="150" fill="url(#mg)" />
      {cs.map((c, i) => { const o = c.o || nodes[c.node]?.p || [0, 0, 0]; const [x, y] = T(proj(o)); return <g key={i}><rect x={x - 14} y={y - 18} width="28" height="24" rx="3" fill="#cbd5e1" stroke="#64748b" /><rect x={x - 6} y={y - 14} width="12" height="18" rx="5" fill="#f1f5f9" stroke="#94a3b8" /></g>; })}
      {segs.map((s) => pts[s.a] && pts[s.b] && (() => { const [ax, ay] = T(pts[s.a]), [bx, by] = T(pts[s.b]); return <line key={s.id} x1={ax} y1={ay} x2={bx} y2={by} stroke={s.existente ? '#16a34a' : '#eab308'} strokeWidth="4" strokeLinecap="round" />; })())}
      {Object.entries(nodes).filter(([, n]) => n.tipo === 'ponto').map(([id]) => { const [x, y] = T(pts[id]); return <circle key={id} cx={x} cy={y} r="4" fill="#dc2626" stroke="#fff" strokeWidth="1.5" />; })}
    </svg>
  );
}

// mensagens do dia: ideias de persistência, propósito e excelência aplicadas ao trabalho do consultor de gás
const MENSAGENS = [
  'Toda grande instalação começou com um rascunho no papel. O seu próximo projeto também.',
  'Quem decide com clareza o que quer entregar já percorreu metade do caminho até o cliente satisfeito.',
  'Cada visita técnica é uma chance de transformar uma dúvida do cliente em confiança na Consigaz.',
  'Persistência vence talento quando o talento desiste. Volte ao cliente que ainda não fechou.',
  'Segurança não é detalhe: cada válvula bem escolhida protege uma família ou um negócio.',
  'O consultor que domina o técnico conversa com tranquilidade. Estudo hoje é venda amanhã.',
  'Pequenos ajustes feitos todos os dias constroem uma carteira de clientes que ninguém tira de você.',
  'Não espere o momento perfeito para visitar o cliente. Vá, e o momento se ajusta pelo caminho.',
  'Projeto bem feito fala por você mesmo quando você não está na sala.',
  'Seu propósito vai além do gás: você leva energia para a cozinha, para a indústria e para o sustento de muita gente.',
  'Quem planeja a rede antes de instalar economiza tubo, tempo e retrabalho. Na vida também é assim.',
  'Fé no resultado e disciplina no processo: uma visita por vez, um contrato por vez.',
  'Um "não" de hoje pode ser só um "ainda não". Registre, acompanhe e volte com uma solução melhor.',
  'Excelência é fazer o simples com cuidado, sempre: medida certa, peça certa, prazo cumprido.',
  'Quem serve bem o cliente nunca fica sem cliente.',
  'A mente que acredita encontra o caminho; a mão que trabalha abre a porta.',
  'O relacionamento é a melhor central de abastecimento: nunca deixe faltar atenção para o cliente.',
  'Faça hoje o isométrico que você gostaria de receber pronto se fosse o instalador.',
  'Grandes resultados são a soma de tarefas comuns feitas com disciplina incomum.',
  'Antes de vender gás, venda confiança: ela tem o maior consumo e o melhor retorno.',
  'Os obstáculos de hoje são o treino para os contratos maiores de amanhã.',
  'Organização no papel vira tranquilidade na obra.',
  'Você não controla o mercado, mas controla o seu preparo. Esteja pronto quando a oportunidade chegar.',
  'Cada cliente atendido com verdade vira indicação. Indicação vira crescimento.',
  'Comece pelo que está ao seu alcance hoje; o resto da rede se conecta no caminho.',
  'Quem tem um porquê forte enfrenta qualquer como. Lembre por que você começou.',
  'Atenção aos detalhes: um conector esquecido no papel é uma visita a mais na obra.',
  'Gratidão pelo cliente de hoje abre portas para os clientes de amanhã.',
  'Sonhe grande, mas meça certo: a ambição constrói, a precisão sustenta.',
  'O sucesso gosta de rotina: confira, desenhe, revise e entregue.',
];
const mensagemDoDia = () => MENSAGENS[Math.floor(Math.random() * MENSAGENS.length)];

const resumoDe = (p) => {
  const m = p.model || {};
  const metros = Object.values(m.segs || {}).filter((s) => !s.existente).reduce((a, s) => a + (segLen(m, s) || 0), 0);
  const pontos = Object.values(m.nodes || {}).filter((n) => n.tipo === 'ponto').length;
  const centrais = Object.values(m.centrais || {}).reduce((a, c) => a + (c.qtd || 1), 0);
  const tanques = Object.values(m.centrais || {}).map((c) => `${c.qtd}×${c.tanque}`).join(' + ');
  return { metros, pontos, centrais, tanques };
};

export default function Inicio({ locais = [], recuperar, nome, lista, carregar, abrir, duplicar, excluir, novo, novoFotos, novoCroqui, atual, continuar }) {
  const [busca, setBusca] = useState('');
  const toqueBusca = useRef(false);
  useEffect(() => { const a = document.activeElement; if (a && a.tagName === 'INPUT') a.blur(); window.scrollTo(0, 0); }, []);
  const [frase] = useState(mensagemDoDia);
  useEffect(() => { carregar(); }, []); // eslint-disable-line
  const itens = useMemo(() => (lista || []).map((p) => ({ ...p, r: resumoDe(p) })), [lista]);
  const filtrados = itens.filter((p) => { const t = `${p.dados?.cliente || ''} ${p.dados?.codigo || ''} ${p.dados?.endereco || ''}`.toLowerCase(); return t.includes(busca.toLowerCase()); });
  const mes = new Date().toISOString().slice(0, 7);
  const kpi = {
    total: itens.length,
    mes: itens.filter((p) => String(p.quando || '').slice(0, 7) === mes).length,
    metros: itens.reduce((a, p) => a + p.r.metros, 0),
    tanques: itens.reduce((a, p) => a + p.r.centrais, 0),
  };
  const hora = new Date().getHours(), saud = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
  return (
    <div className="inicio">
      <section className="ini-top">
        <div className="ini-saud">
          <h1>{saud}{nome ? `, ${nome.split(' ')[0]}` : ''}!</h1>
          <p>💬 {frase}</p>
        </div>
      </section>

      <section className="ini-acoes">
        {[
          ['camera', 'Isométrico por fotos', 'Fotografe, risque o caminho e a IA monta', 'az', novoFotos],
          ['local', 'Avaliar local da central', 'Foto do local + afastamentos da NBR 13523', 'vm', () => window.dispatchEvent(new Event('abrir-avaliacao'))],
          ['lapis', 'Desenhar do zero', 'Você desenha, o assistente revisa', 'vd', novo],
          ['mapa', 'Croqui do terreno', 'Planta vista de cima: rua, central e bobtail', 'rx', novoCroqui],
        ].filter((a) => a[4]).map(([ic, t, sub, cor, fn]) => (
          <button key={ic} className={`ini-card ${cor}`} onClick={fn}>
            <span className="ini-ic"><Ic n={ic} s={30} /></span>
            <b>{t}</b><small>{sub}</small>
          </button>
        ))}
      </section>

      <section className="ini-kpis">
        <div><Ic n="pasta" s={26} /><span><b>{kpi.total}</b>projetos salvos</span></div>
        <div><Ic n="regua" s={26} /><span><b>{kpi.metros.toFixed(1).replace('.', ',')} m</b>de rede projetada</span></div>
      </section>

      <section className="proj-sec">
        <div className="proj-cab">
          {locais.length > 0 && <details className="recup"><summary>📱 {locais.length} {locais.length > 1 ? 'versões salvas' : 'versão salva'} só neste aparelho (não estão na nuvem)</summary>
            <p className="muted small">Toque em Recuperar para abrir e salvar na nuvem como um projeto novo.</p>
            {locais.map((p) => <div key={p.localId + p.salvoEm} className="recup-it"><span><b>{p.dados?.cliente || 'Sem nome'}</b> · {(p.dados?.croqui?.itens || []).length ? `croqui (${p.dados.croqui.itens.length} itens)` : ''}{Object.keys(p.model?.nodes || {}).length ? ` isométrico (${Object.keys(p.model.nodes).length} pontos)` : ''}<small className="muted"> · {String(p.salvoEm || '').slice(0, 16).replace('T', ' ')}</small></span><button onClick={() => recuperar(p)}>Recuperar</button></div>)}
          </details>}
          <h2>Meus projetos</h2>
          <input type="search" name="busca-proj" autoComplete="off" autoCorrect="off" enterKeyHint="search" placeholder="🔎 Buscar por cliente, código ou endereço" value={busca}
            onPointerDown={() => { toqueBusca.current = true; }}
            onFocus={(e) => { if (!toqueBusca.current) e.target.blur(); }}
            onBlur={() => { toqueBusca.current = false; }}
            onChange={(e) => setBusca(e.target.value)} />
        </div>
        {!lista ? <p className="muted">Carregando projetos…</p> : !filtrados.length ? (
          <div className="vazio-proj">
            <p><b>{busca ? 'Nenhum projeto encontrado.' : 'Você ainda não salvou nenhum projeto.'}</b></p>
            {!busca && <p className="muted">Toque em "Novo isométrico", desenhe a rede e use o botão Salvar: o projeto aparece aqui.</p>}
          </div>
        ) : (
          <div className="proj-grid">
            {filtrados.map((p, i) => (
              <article key={p.id || p.localId || i} className="pcard">
                <div className="pcard-mini" onClick={() => abrir(p)}>{!Object.keys(p.model?.nodes || {}).length && p.dados?.croqui?.itens?.length ? <MiniCroqui itens={p.dados.croqui.itens} /> : <Miniatura model={p.model} />}</div>
                <div className="pcard-info" onClick={() => abrir(p)}>
                  <b>{p.dados?.cliente || 'Sem nome'}</b>
                  <span className="muted small">{p.dados?.codigo ? `Cód. ${p.dados.codigo} · ` : ''}{p.quando ? new Date(p.quando).toLocaleDateString('pt-BR') : ''}</span>
                  <div className="chips">
                    {(p.r.metros > 0 || !p.dados?.croqui?.itens?.length) && <span>📏 {p.r.metros.toFixed(1).replace('.', ',')} m</span>}
                    {p.r.pontos > 0 && <span>🔥 {p.r.pontos} ponto{p.r.pontos > 1 ? 's' : ''}</span>}
                    {p.r.tanques && <span>🛢️ {p.r.tanques}</span>}
                    {p.dados?.croqui?.itens?.length > 0 && <span>🗺️ croqui</span>}
                    {p.dados?.avaliacaoLocal && <span>📷 avaliação</span>}
                  </div>
                </div>
                <div className="pcard-acoes">
                  <button className="primary" onClick={() => abrir(p)}>Abrir</button>
                  <button onClick={() => duplicar(p)} title="Usar como modelo">Duplicar</button>
                  <button className="danger" onClick={() => excluir(p)} title="Excluir">🗑</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
