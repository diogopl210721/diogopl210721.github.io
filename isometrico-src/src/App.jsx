import { DesenhoPeca } from './DesenhoPeca.jsx';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Editor from './Editor.jsx';
import Sheet from './Sheet.jsx';
import { FAMILIAS, PRESSOES, pressaoNorm, diamLabel, rotuloTubo } from './rules.js';
import { redesDe, subModelo, gerarLista, setCatalog, fmtM, MOSTRAR_ESTOQUE, tituloGrupo } from './geometry.js';
import CATALOGO from './catalog.json';
import { supa } from './supa.js';
import { celularDoEmail, Rodape, TrocarSenha } from './Login.jsx';
import { LOGO_CONSIGAZ_BRANCO } from './logo.js';
import Consumo from './Consumo.jsx';
import Inicio from './Inicio.jsx';
import AvaliarCentral from './AvaliarCentral.jsx';
import { CroquiAba } from './Croqui.jsx';
import { cenDoKit } from './arCentral.js';
import { linhasConsumo } from './Consumo.jsx';
import { exportPDF, exportPNG } from './exportar.js';

const hoje = () => new Date().toISOString().slice(0, 10);
// dados locais separados por usuário logado
let UID = 'anon';
export const definirUsuario = (id) => {
  UID = id;
  try { // migra o rascunho antigo (antes do login) para o primeiro usuário deste aparelho
    for (const k of ['iso_atual', 'iso_projetos', 'iso_pref']) {
      const v = localStorage.getItem(k);
      if (v != null) { if (localStorage.getItem(k + ':' + id) == null) localStorage.setItem(k + ':' + id, v); localStorage.removeItem(k); }
    }
  } catch { /* ignora */ }
};
const LS = {
  get: (k, d) => { try { const v = localStorage.getItem(k + ':' + UID); return v ? JSON.parse(v) : d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k + ':' + UID, JSON.stringify(v)); } catch { /* sem espaço */ } },
};

function novoProjeto() {
  const pref = LS.get('iso_pref', {});
  return {
    id: null,
    localId: 'L' + Date.now(),
    dados: {
      cliente: '', codigo: '', data: hoje(), endereco: '',
      consultor: pref.consultor || '', desenhista: pref.desenhista || '', revisao: '',
      familia: pref.familia || 'multicamada', diametro: pref.diametro || '20',
      pressao: '', perda: 0, espacamento: 1, obs: '', ajustes: [], extras: [],
    },
    model: { nodes: {}, segs: {} },
  };
}

// histórico com desfazer/refazer
function useHistorico(inicial) {
  const [state, setState] = useState(inicial);
  const hist = useRef({ past: [], future: [], lastMerge: null });
  const commit = useCallback((fn, opts = {}) => {
    setState((cur) => {
      const next = structuredClone(cur);
      fn(next);
      const H = hist.current;
      if (opts.silencioso) { H.future = []; return next; } // ajuste automático: entra junto com a última ação do consultor
      if (!opts.merge || opts.merge !== H.lastMerge) { H.past.push(cur); if (H.past.length > 80) H.past.shift(); }
      H.lastMerge = opts.merge || null;
      H.future = [];
      return next;
    });
  }, []);
  commit.undo = () => setState((cur) => { const H = hist.current; if (!H.past.length) return cur; H.future.push(cur); H.lastMerge = null; return H.past.pop(); });
  commit.redo = () => setState((cur) => { const H = hist.current; if (!H.future.length) return cur; H.past.push(cur); H.lastMerge = null; return H.future.pop(); });
  const reset = (v) => { hist.current = { past: [], future: [], lastMerge: null }; setState(v); };
  return [state, commit, reset];
}

// abrir o sistema sempre no topo (o celular restaurava a rolagem e descia até a busca)
if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';

export default function App({ sessao }) {
  const [proj, setProj] = useState(() => LS.get('iso_atual', null) || novoProjeto());
  const [model, update, resetModel] = useHistorico(proj.model);
  const [centralPend, setCentralPend] = useState(null);
  const [fotoPend, setFotoPend] = useState(false);
  const [avaliar, setAvaliar] = useState(false);
  // aviso de versão nova (o site às vezes fica em cache no celular)
  const [novaVersao, setNovaVersao] = useState(false);
  useEffect(() => {
    if (typeof __VERSAO__ === 'undefined' || !/^https?:/.test(location.protocol)) return;
    const checar = () => fetch(location.pathname + '?v=' + Date.now(), { cache: 'no-store' }).then((r) => r.text()).then((h) => { const m = h.match(/name="versao-app" content="(\d+)"/); if (m && m[1] !== __VERSAO__) setNovaVersao(true); }).catch(() => {});
    checar(); const t = setInterval(checar, 5 * 60 * 1000); const v = () => document.visibilityState === 'visible' && checar(); document.addEventListener('visibilitychange', v);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', v); };
  }, []);
  useEffect(() => { window.scrollTo(0, 0); const t = setTimeout(() => window.scrollTo(0, 0), 300); return () => clearTimeout(t); }, []);
  useEffect(() => { const f = () => setAvaliar(true); window.addEventListener('abrir-avaliacao', f); return () => window.removeEventListener('abrir-avaliacao', f); }, []);
  const [tab, setTab] = useState('inicio');
  const [listaProj, setListaProj] = useState(null);
  const carregarProjetos = useCallback(async () => {
    if (sessao) {
      const { data } = await supa.from('iso_projetos').select('id,cliente,codigo,dados,desenho,updated_at').order('updated_at', { ascending: false }).limit(200);
      setListaProj((data || []).map((r) => ({ id: r.id, dados: r.dados, model: r.desenho, quando: r.updated_at, nuvem: true })));
    } else setListaProj(LS.get('iso_projetos', []).map((p) => ({ ...p, quando: p.salvoEm })));
  }, [sessao]);
  const excluirProjeto = async (p) => {
    if (!confirm(`Excluir o projeto ${p.dados?.cliente || ''}?`)) return;
    if (p.nuvem) await supa.from('iso_projetos').delete().eq('id', p.id);
    else LS.set('iso_projetos', LS.get('iso_projetos', []).filter((x) => x.localId !== p.localId));
    carregarProjetos();
  };
  const [sel, setSel] = useState(null);
  const [modoExistente, setModoExistente] = useState(false);
  const [diamAtual, setDiamAtual] = useState(`${proj.dados.familia}|${proj.dados.diametro}`);
  const session = sessao;
  const [catVer, setCatVer] = useState(0);
  const [catalogo, setCatalogo] = useState(() => (MOSTRAR_ESTOQUE ? CATALOGO : CATALOGO.map(({ est, ...r }) => r)));
  const [toast, setToast] = useState('');
  const sheetRef = useRef(null);
  const dados = proj.dados;

  const setDados = (patch) => setProj((p) => ({ ...p, dados: { ...p.dados, ...patch } }));

  // persistência local contínua
  useEffect(() => { LS.set('iso_atual', { ...proj, model }); }, [proj, model]);
  useEffect(() => { LS.set('iso_pref', { consultor: dados.consultor, desenhista: dados.desenhista, familia: dados.familia, diametro: dados.diametro }); }, [dados.consultor, dados.desenhista, dados.familia, dados.diametro]);

  useEffect(() => {
    // catálogo da nuvem (se disponível)
    supa.from('iso_pecas').select('cod,descricao,unidade,estoque').eq('ativo', true).then(({ data, error }) => {
      if (!error && data?.length) {
        const list = data.map((r) => ({ cod: r.cod, desc: r.descricao, un: r.unidade, est: MOSTRAR_ESTOQUE ? r.estoque : undefined }));
        setCatalog(list); setCatalogo(list); setCatVer((v) => v + 1);
      }
    });
  }, []);

  const lista = useMemo(() => {
    const L = gerarLista(model, dados);
    const rs = redesDe(model, dados);
    if (rs.length > 1) L.pontos = rs.map((r) => ({ rede: r, lista: gerarLista(subModelo(model, r.id), { ...dados, extras: [], ajustes: dados.ajustes }) }));
    return L;
  }, [model, dados, catVer]); // eslint-disable-line

  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 2600); };

  const [status, setStatus] = useState('salvo'); // salvo | pendente | salvando | local | erro
  // o id da nuvem fica preso ao projeto aberto (localId): um projeto novo nunca herda o id do anterior
  const ultimoSalvo = useRef(null), emVoo = useRef(false), idRef = useRef(proj.id), idDe = useRef(proj.localId);
  if (idDe.current !== proj.localId) { idDe.current = proj.localId; idRef.current = proj.id || null; } else if (proj.id) idRef.current = proj.id;
  const assinatura = (d, m) => JSON.stringify([d, m]);
  const salvar = async (silencioso = false) => {
    if (emVoo.current) { if (!silencioso) flash('Salvando…'); return; }
    emVoo.current = true;
    try { await salvarAgora(silencioso); } finally { emVoo.current = false; }
  };
  // salva sozinho ~2 s depois de cada mudança (no aparelho e na nuvem)
  useEffect(() => {
    const ass = assinatura(dados, model);
    if (ultimoSalvo.current === null) { ultimoSalvo.current = ass; return; }
    if (ass === ultimoSalvo.current) return;
    if (!Object.keys(model.nodes).length && !dados.cliente && !dados.croqui?.itens?.length && !dados.avaliacaoLocal) return;
    setStatus('pendente');
    const t = setTimeout(() => salvar(true), 2000);
    return () => clearTimeout(t);
  }, [dados, model]); // eslint-disable-line
  const salvarAgora = async (silencioso) => {
    const local = proj.localId;
    const payload = { ...proj, id: proj.id || (idDe.current === local ? idRef.current : null), model };
    const ass = assinatura(dados, model);
    setStatus('salvando');
    // local
    const locais = LS.get('iso_projetos', []);
    const i = locais.findIndex((p) => p.localId === proj.localId);
    const resumo = { ...payload, salvoEm: new Date().toISOString() };
    if (i >= 0) locais[i] = resumo; else locais.unshift(resumo);
    LS.set('iso_projetos', locais.slice(0, 60));
    if (!session) { ultimoSalvo.current = ass; setStatus('local'); if (!silencioso) flash('Salvo neste aparelho. Entre na conta para salvar na nuvem.'); return; }
    const row = { cliente: dados.cliente, codigo: dados.codigo, dados, desenho: model, updated_at: new Date().toISOString() };
    const id = payload.id;
    // se o projeto não existe mais na nuvem (apagado ou de outra conta), salva como projeto novo em vez de dar erro
    let { data, error } = id ? await supa.from('iso_projetos').update(row).eq('id', id).select('id').maybeSingle() : { data: null, error: null };
    if (!error && !data) ({ data, error } = await supa.from('iso_projetos').insert(row).select('id').single());
    if (error) { setStatus(navigator.onLine === false ? 'local' : 'erro'); if (!silencioso) flash('Erro ao salvar na nuvem: ' + error.message); return; }
    if (idDe.current === local) idRef.current = data.id;
    ultimoSalvo.current = ass;
    setListaProj((l) => (l ? [{ id: data.id, dados, model, quando: row.updated_at, nuvem: true }, ...l.filter((x) => x.id !== data.id)] : l)); // a tela inicial já mostra o projeto salvo
    if (proj.id !== data.id) setProj((p) => (p.localId === local ? { ...p, id: data.id } : p));
    setStatus('salvo');
    if (!silencioso) { flash('Projeto salvo na nuvem ✓'); carregarProjetos(); }
  };
  useEffect(() => { if (tab === 'inicio' && status === 'pendente') salvar(true); }, [tab]); // eslint-disable-line
  useEffect(() => { const f = () => { if (status === 'local' || status === 'erro') salvar(true); }; window.addEventListener('online', f); return () => window.removeEventListener('online', f); }, [status]); // eslint-disable-line

  const abrir = (p) => {
    const np = { id: p.id || null, localId: p.localId || 'L' + Date.now(), dados: { ...novoProjeto().dados, ...p.dados }, model: p.model || p.desenho || { nodes: {}, segs: {} } };
    ultimoSalvo.current = assinatura(np.dados, np.model); idRef.current = np.id; setStatus('salvo');
    setProj(np); resetModel(np.model); setSel(null); setDiamAtual(`${np.dados.familia}|${np.dados.diametro}`); setTab(!Object.keys(np.model.nodes || {}).length && np.dados.croqui?.itens?.length ? 'croqui' : 'desenho');
  };
  const novo = () => {
    if (Object.keys(model.nodes).length && !confirm('Começar um projeto novo? O atual já está salvo.')) return;
    const np = novoProjeto(); ultimoSalvo.current = assinatura(np.dados, np.model); idRef.current = null; setStatus('salvo'); setProj(np); resetModel(np.model); setSel(null); setTab('dados');
  };

  const titulo = dados.cliente ? dados.cliente : 'Novo isométrico';

  return (
    <div className={`app${tab === 'desenho' || tab === 'croqui' ? ' foco' : ''}`}>
      {novaVersao && <div className="nova-versao">✨ Há uma versão nova do gerador. <button onClick={() => location.replace(location.pathname + '?v=' + Date.now())}>Atualizar agora</button><span className="muted small">(seu projeto fica salvo)</span></div>}
      <header>
        <div className="brand" onClick={() => setTab('inicio')} style={{ cursor: 'pointer' }} title="Início">
          <div className="marca">
            <img src={LOGO_CONSIGAZ_BRANCO} alt="Consigaz" />
            <span>Gerador de Isométricos</span>
          </div>
          <div className="t2">{titulo}{dados.codigo ? ` · ${dados.codigo}` : ''}</div>
        </div>
        <div className="head-actions">
          <button onClick={() => confirm('Sair da conta?') && supa.auth.signOut()} title="Sair da conta">Sair</button>
          <button onClick={novo}>Novo</button>
          <button className={'salvar-st ' + status} onClick={() => salvar(false)} title="Salva sozinho a cada mudança. Toque para salvar agora.">
            {{ salvo: '☁️ Salvo', pendente: '● Salvando…', salvando: '● Salvando…', local: '📱 Salvo no aparelho', erro: '⚠️ Tentar de novo' }[status]}
          </button>
        </div>
      </header>
      <nav className="tabs">
        {[['inicio', '🏠', 'Início'], ['dados', '📋', 'Projeto'], ['desenho', '✏️', 'Desenho'], ['pecas', '🔩', `Peças (${lista.linhas.length})`], ['consumo', '🔥', 'Consumo'], ['folha', '📄', 'Folha'], ['croqui', '🗺️', 'Croqui']].map(([k, ic, t], i) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><span className="tab-ic">{ic}</span>{i > 0 && <span className="tab-n">{i}. </span>}{t}</button>
        ))}
      </nav>
      <main>
        {avaliar && <AvaliarCentral dados={dados} setDados={setDados} onClose={() => setAvaliar(false)} onIniciarIso={(kit) => { setAvaliar(false); setTab('desenho'); setTimeout(() => window.dispatchEvent(new CustomEvent('inserir-central', { detail: kit })), 400); }} consumoKgh={(() => { try { return linhasConsumo(model, dados).somaKgh; } catch { return 0; } })()} />}
        {tab === 'inicio' && <Inicio locais={session && listaProj ? (() => { const nuvem = new Set(listaProj.map((x) => JSON.stringify([x.dados?.croqui || null, x.model?.nodes || {}]))); return LS.get('iso_projetos', []).filter((x) => ((x.dados?.croqui?.itens || []).length || Object.keys(x.model?.nodes || {}).length) && !nuvem.has(JSON.stringify([x.dados?.croqui || null, x.model?.nodes || {}]))).slice(0, 20); })() : []} recuperar={(p) => { abrir({ ...p, id: null, localId: 'L' + Date.now() }); ultimoSalvo.current = ''; /* força salvar na nuvem como novo */ }} nome={session?.user?.user_metadata?.nome || dados.consultor} lista={listaProj} carregar={carregarProjetos} abrir={abrir}
          duplicar={(p) => abrir({ ...p, id: null, localId: 'L' + Date.now(), dados: { ...p.dados, data: hoje() } })} excluir={excluirProjeto}
          novo={() => { const np = novoProjeto(); setProj(np); resetModel(np.model); setSel(null); setTab('dados'); }}
          novoCroqui={() => { const np = novoProjeto(); ultimoSalvo.current = assinatura(np.dados, np.model); setStatus('salvo'); setProj(np); resetModel(np.model); setSel(null); setTab('croqui'); }}
          novoFotos={() => { const np = novoProjeto(); ultimoSalvo.current = assinatura(np.dados, np.model); setStatus('salvo'); setProj(np); resetModel(np.model); setSel(null); setFotoPend(true); setTab('desenho'); }}
          atual={{ ...proj, model }} continuar={() => setTab(!Object.keys(model.nodes || {}).length && dados.croqui?.itens?.length ? 'croqui' : 'desenho')} />}
        {tab === 'dados' && <Dados dados={dados} setDados={setDados} setDiamAtual={setDiamAtual} session={session} abrir={abrir} irDesenho={() => setTab('desenho')} flash={flash} />}
        {tab === 'desenho' && (
          <Editor model={model} update={update} dados={dados} sel={sel} setSel={setSel} modoExistente={modoExistente} setModoExistente={setModoExistente} diamAtual={diamAtual} setDiamAtual={setDiamAtual} catalogo={catalogo} centralPend={centralPend} limparPend={() => setCentralPend(null)} setDados={setDados} irPara={setTab} iniciarFoto={fotoPend} fotoAberta={() => setFotoPend(false)} />
        )}
        {tab === 'pecas' && <Pecas model={model} lista={lista} dados={dados} setDados={setDados} catalogo={catalogo} session={session} flash={flash} onCatalog={(list) => { if (!MOSTRAR_ESTOQUE) list = list.map(({ est, ...r }) => r); setCatalog(list); setCatalogo(list); setCatVer((v) => v + 1); }} />}
        {tab === 'consumo' && <Consumo model={model} dados={dados} setDados={setDados} flash={flash} inserirCentral={(cfg) => { setCentralPend(cfg); setTab('desenho'); }} />}
        {tab === 'croqui' && <CroquiAba dados={dados} setDados={setDados} model={model} flash={flash} cenDoKit={cenDoKit} />}
        {tab === 'folha' && (
          <div className="folha-tab">
            <div className="folha-actions">
              <button className="primary" onClick={() => exportPDF(sheetRef.current, dados).catch((e) => flash('Erro: ' + e.message))}>⬇ Baixar PDF</button>
              <button className="primary" onClick={() => import('./exportConsumo.js').then((x) => x.pdfPacote(sheetRef.current, model, dados, lista)).catch((e) => flash('Erro: ' + e.message))}>📦 PDF completo</button>
              <button onClick={() => exportPDF(sheetRef.current, dados, true).catch((e) => flash('Erro: ' + e.message))}>↗ Compartilhar</button>
              <button onClick={() => exportPNG(sheetRef.current, dados).catch((e) => flash('Erro: ' + e.message))}>Imagem PNG</button>
              <button onClick={() => window.print()}>Imprimir</button>
              <button onClick={() => import('./exportXlsx.js').then((x) => x.exportarRelacao(lista.linhas.filter((l) => !l.deCentral), dados)).then((r) => flash(`Relação de peças: ${r.naFicha} itens na ficha${r.adicionais ? `, ${r.adicionais} fora da ficha` : ''}${r.semEstoque ? `, ${r.semEstoque} sem estoque` : ''} (rodapé)`)).catch((e) => flash('Erro: ' + e.message))}>⬇ Relação de peças (Excel)</button>
              {Object.keys(model.centrais || {}).length > 0 && <button onClick={() => import('./exportXlsx.js').then((x) => x.exportarCentral(model, dados)).catch((e) => flash('Erro: ' + e.message))}>⬇ Lista da central (Excel)</button>}
            </div>
            {lista.avisos.length > 0 && <div className="avisos">{lista.avisos.map((a, i) => <div key={i}>⚠ {a}</div>)}</div>}
            <div className="sheet-wrap"><Sheet ref={sheetRef} model={model} dados={dados} lista={lista} /></div>
          </div>
        )}
      </main>
      <div className="print-only"><Sheet model={model} dados={dados} lista={lista} /></div>
      <Rodape />
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function Dados({ dados, setDados, setDiamAtual, session, abrir, irDesenho, flash }) {
  const F = FAMILIAS[dados.familia];
  const f = (k) => ({ value: dados[k] ?? '', onChange: (e) => setDados({ [k]: e.target.value }) });
  return (
    <div className="page">
      <section className="card">
        <h3>Identificação</h3>
        <div className="grid2">
          <label className="span2">Cliente<input {...f('cliente')} placeholder="BLIND LTDA" /></label>
          <label>Código do cliente<input {...f('codigo')} inputMode="numeric" placeholder="415.534" /></label>
          <label>Data<input type="date" {...f('data')} /></label>
          <label className="span2">Endereço<input {...f('endereco')} placeholder="Rua, número - cidade" /></label>
          <label>Consultor<input {...f('consultor')} /></label>
          <label>Desenhado por<input {...f('desenhista')} /></label>
          <label>Nº OS<input {...f('os')} inputMode="numeric" /></label>
        </div>
      </section>
      <section className="card">
        <h3>Dados da rede</h3>
        <div className="grid2">
          <label>Pressão da rede (saída da central)
            <select value={pressaoNorm(dados.pressao)} onChange={(e) => setDados({ pressao: e.target.value })}>
              <option value="">Automática (pela regulagem da central)</option>
              {PRESSOES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          {F.suporte && <label>Suporte a cada (m)<CampoNum valor={dados.espacamento} min={0.3} max={6} onValor={(v) => setDados({ espacamento: v })} /></label>}
          <label className="span2">Observação na folha<input {...f('obs')} placeholder="Opcional" /></label>
          <label>Estilo do desenho
            <select value={dados.estilo || 'didatico'} onChange={(e) => setDados({ estilo: e.target.value })}>
              <option value="didatico">Didático (peças em 3D)</option>
              <option value="tecnico">Técnico (só linhas)</option>
            </select>
          </label>
          <label className="check"><input type="checkbox" checked={dados.mostrarPressao !== false} onChange={(e) => setDados({ mostrarPressao: e.target.checked })} /> Mostrar pressões no desenho</label>
          <label className="check"><input type="checkbox" checked={dados.mostrarSuportes !== false} onChange={(e) => setDados({ mostrarSuportes: e.target.checked })} /> Mostrar suportes no desenho</label>
        </div>
        <button className="primary wide" onClick={irDesenho}>Ir para o desenho →</button>
      </section>
      <Conta session={session} flash={flash} />
    </div>
  );
}

function Conta({ session, flash }) {
  const [trocar, setTrocar] = useState(false);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [busy, setBusy] = useState(false);
  if (session) {
    return (
      <section className="card">
        <h3>Conta</h3>
        <div className="row-between"><span>Conectado: <b>{session.user.user_metadata?.nome || ''}</b> {celularDoEmail(session.user.email)}</span><span className="row-gap"><button onClick={() => setTrocar(true)}>Trocar senha</button><button onClick={() => supa.auth.signOut()}>Sair</button></span></div>
        {trocar && <div className="modal-fundo-senha"><TrocarSenha sessao={session} obrigatorio={false} onFim={() => { setTrocar(false); flash('Senha trocada.'); }} /></div>}
      </section>
    );
  }
  const go = async (criar) => {
    setBusy(true);
    const r = criar ? await supa.auth.signUp({ email, password: senha }) : await supa.auth.signInWithPassword({ email, password: senha });
    setBusy(false);
    if (r.error) flash(r.error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos' : r.error.message);
    else if (criar && !r.data.session) flash('Conta criada. Confirme pelo link enviado ao seu e-mail.');
  };
  return (
    <section className="card">
      <h3>Conta (salvar na nuvem)</h3>
      <p className="muted">Sem conta, os projetos ficam salvos só neste aparelho.</p>
      <div className="grid2">
        <label>E-mail<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
        <label>Senha<input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" /></label>
      </div>
      <div className="row-gap">
        <button className="primary" disabled={busy} onClick={() => go(false)}>Entrar</button>
        <button disabled={busy} onClick={() => go(true)}>Criar conta</button>
      </div>
    </section>
  );
}

function Projetos({ session, abrir }) {
  const [lista, setLista] = useState(null);
  const carregar = useCallback(async () => {
    if (session) {
      const { data } = await supa.from('iso_projetos').select('id,cliente,codigo,dados,desenho,updated_at').order('updated_at', { ascending: false }).limit(100);
      setLista((data || []).map((r) => ({ id: r.id, dados: r.dados, model: r.desenho, quando: r.updated_at, nuvem: true })));
    } else setLista(LS.get('iso_projetos', []).map((p) => ({ ...p, quando: p.salvoEm })));
  }, [session]);
  useEffect(() => { carregar(); }, [carregar]);
  const excluir = async (p) => {
    if (!confirm(`Excluir o projeto ${p.dados?.cliente || ''}?`)) return;
    if (p.nuvem) await supa.from('iso_projetos').delete().eq('id', p.id);
    else LS.set('iso_projetos', LS.get('iso_projetos', []).filter((x) => x.localId !== p.localId));
    carregar();
  };
  return (
    <section className="card">
      <h3>Meus projetos {session ? '(nuvem)' : '(neste aparelho)'}</h3>
      {!lista ? <p className="muted">Carregando…</p> : !lista.length ? <p className="muted">Nenhum projeto salvo ainda.</p> : (
        <div className="proj-list">
          {lista.map((p, i) => (
            <div key={p.id || p.localId || i} className="proj">
              <div onClick={() => abrir(p)}>
                <b>{p.dados?.cliente || 'Sem nome'}</b> <span className="muted">{p.dados?.codigo}</span>
                <div className="muted small">{p.quando ? new Date(p.quando).toLocaleString('pt-BR') : ''} · {Object.keys(p.model?.segs || {}).length} trechos</div>
              </div>
              <div className="row-gap">
                <button onClick={() => abrir({ ...p, id: null, localId: 'L' + Date.now(), dados: { ...p.dados, data: hoje() } })} title="Usar como modelo">Duplicar</button>
                <button className="danger" onClick={() => excluir(p)}>✕</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// campo numérico que deixa apagar e digitar livremente (aceita vírgula); grava quando o valor é válido
function CampoNum({ valor, onValor, min = 0, max = 1e9 }) {
  const [txt, setTxt] = useState(String(valor ?? '').replace('.', ','));
  useEffect(() => { const n = Number(String(txt).replace(',', '.')); if (n !== valor) setTxt(String(valor ?? '').replace('.', ',')); }, [valor]);
  return (
    <input type="text" inputMode="decimal" value={txt}
      onChange={(e) => {
        const t = e.target.value.replace(/[^\d.,]/g, '');
        setTxt(t);
        const n = Number(t.replace(',', '.'));
        if (t !== '' && Number.isFinite(n) && n >= min && n <= max) onValor(n);
      }}
      onBlur={() => setTxt(String(valor ?? '').replace('.', ','))} />
  );
}

function Pecas({ lista, dados, setDados, catalogo, session, flash, onCatalog, model }) {
  const [busca, setBusca] = useState('');
  const resultados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (q.length < 2) return [];
    const termos = q.split(/\s+/);
    return catalogo.filter((i) => termos.every((t) => (i.cod + ' ' + i.desc).toLowerCase().includes(t))).slice(0, 25);
  }, [busca, catalogo]);
  const setQtd = (l, qtd) => {
    if (l.extra) { setDados({ extras: dados.extras.map((x) => (x.cod === l.cod ? { ...x, qtd } : x)) }); return; }
    const key = l.key || l.cod || l.desc;
    setDados({ ajustes: [...dados.ajustes.filter((a) => !(a.key === key && a.tipo === 'qtd')), { key, tipo: 'qtd', qtd }] });
  };
  const remover = (l) => {
    if (l.extra) { setDados({ extras: dados.extras.filter((x) => x.cod !== l.cod) }); return; }
    setDados({ ajustes: [...dados.ajustes, { key: l.key || l.cod || l.desc, tipo: 'remover' }] });
  };
  const addExtra = (i) => {
    const un = /^tubo/i.test(i.desc) ? 'mts' : 'und';
    const ex = dados.extras.find((x) => x.cod === i.cod);
    setDados({ extras: ex ? dados.extras.map((x) => (x.cod === i.cod ? { ...x, qtd: x.qtd + 1 } : x)) : [...dados.extras, { cod: i.cod, desc: i.desc, qtd: 1, un }] });
    setBusca('');
    flash(`${i.cod} adicionado`);
  };
  const comp = Object.entries(lista.comprimentos);
  // peças adicionais com motivo ("para que é"): ficam agrupadas na lista
  const [motivo, setMotivo] = useState('');
  const [buscaAd, setBuscaAd] = useState('');
  const [livre, setLivre] = useState({ desc: '', qtd: '1' });
  const motivos = [...new Set((dados.extras || []).filter((x) => x.motivo).map((x) => x.motivo))];
  const resAd = useMemo(() => { const q = buscaAd.trim().toLowerCase(); if (q.length < 2) return []; const t = q.split(/\s+/); return catalogo.filter((i) => t.every((w) => (i.cod + ' ' + i.desc).toLowerCase().includes(w))).slice(0, 20); }, [buscaAd, catalogo]);
  const mesmo = (x, cod, desc, mot) => x.motivo === mot && (cod ? x.cod === cod : !x.cod && x.desc === desc);
  const addAd = (cod, desc, qtd = 1) => {
    const mot = motivo.trim(); if (!mot) { flash('Escreva primeiro para que são as peças (ex.: Dentro da central).'); return; }
    const un = /^tubo/i.test(desc) ? 'mts' : 'und';
    const ex = (dados.extras || []).find((x) => mesmo(x, cod, desc, mot));
    setDados({ extras: ex ? dados.extras.map((x) => (x === ex ? { ...x, qtd: x.qtd + qtd } : x)) : [...(dados.extras || []), { cod, desc, qtd, un, motivo: mot }] });
    setBuscaAd(''); flash(`${cod || desc} adicionado em "${mot}"`);
  };
  const qtdAd = (x, q) => setDados({ extras: dados.extras.map((y) => (y === x ? { ...y, qtd: q } : y)) });
  const tirarAd = (x) => setDados({ extras: dados.extras.filter((y) => y !== x) });
  return (
    <div className="page">
      <section className="card exportar-xlsx">
        <h3>Exportar no padrão Consigaz (Excel)</h3>
        <div className="row-btns">
          <button className="primary" onClick={() => import('./exportXlsx.js').then((x) => x.exportarRelacao(lista.linhas.filter((l) => !l.deCentral), dados)).then((r) => flash(`Relação de peças: ${r.naFicha} itens na ficha${r.adicionais ? `, ${r.adicionais} fora da ficha` : ''}${r.semEstoque ? `, ${r.semEstoque} sem estoque` : ''} (rodapé)`)).catch((e) => flash('Erro: ' + e.message))}>⬇ Relação de peças da tubulação</button>
          {Object.keys(model.centrais || {}).length > 0 && <button className="primary" onClick={() => import('./exportXlsx.js').then((x) => x.exportarCentral(model, dados)).catch((e) => flash('Erro: ' + e.message))}>⬇ Lista da central de gás</button>}
        </div>
        <p className="muted small">Cabeçalho preenchido com os dados do projeto (cliente, código, OS, endereço, data). Peças que não existem na ficha vão numa seção no final.</p>
      </section>
      {lista.pontos?.length > 1 && lista.pontos.map((p) => (
        <section key={p.rede.id} className="card ponto-lista" style={{ borderLeft: `5px solid ${p.rede.cor}` }}>
          <h3><span className="dot" style={{ background: p.rede.cor }} /> {p.rede.nome} <small className="muted">· {p.lista.linhas.length} itens</small></h3>
          <div className="bom">{p.lista.linhas.map((l, i) => (
            <div key={i} className="bom-row ro"><span className="qtd-ro">{fmtM(l.qtd)}</span><span className="un">{l.un}</span>{l.cod && l.un !== 'mts' ? <DesenhoPeca desc={l.desc} cod={l.cod} tam={30} /> : <span className="dp-vazio" />}<span className="cod">{l.cod || '—'}</span><span className="desc">{l.desc}</span><span /></div>
          ))}</div>
        </section>
      ))}
      <section className="card">
        <h3>{lista.pontos?.length > 1 ? 'Total geral (todos os pontos) — ajuste quantidades aqui' : lista.centrais?.length ? "Lista de peças (central + rede)" : "Lista de peças da rede"}</h3>
        {comp.length > 0 && <p className="muted">Rede nova: {comp.map(([k, L]) => { const [f, d] = k.split('|'); return `${fmtM(L)} m de ${rotuloTubo(f, d)}`; }).join(' · ')}</p>}
        {!lista.linhas.length && <p className="muted">Desenhe a rede para gerar a lista automaticamente.</p>}
        <div className="bom">
          {lista.linhas.filter((l) => l.grupo !== 'adicional').map((l, i, arr) => (
            <React.Fragment key={(l.key || l.cod || l.desc) + (l.extra ? 'x' : '')}>
            {(i === 0 || arr[i - 1].grupo !== l.grupo) && new Set(arr.map((x) => x.grupo)).size > 1 && <div className="bom-grupo">{tituloGrupo(l.grupo, lista)}</div>}
            <div className={'bom-row' + (l.auto ? '' : ' edit') + (l.cod ? '' : ' falta')}>
              <input type="number" min="0" value={l.qtd} onChange={(e) => setQtd(l, Math.max(0, +e.target.value))} />
              <span className="un">{l.un}</span>
              {l.cod && l.un !== 'mts' ? <DesenhoPeca desc={l.desc} cod={l.cod} tam={30} /> : <span className="dp-vazio" />}
              <span className="cod">{l.cod || '—'}</span>
              <span className="desc">{l.desc}{l.estimado && <small className="est baixo">≈ estimado</small>}{l.estoque != null && <small className={'est' + ((l.un !== 'mts' || l.estoqueUn === 'M') && l.estoque < l.qtd ? ' baixo' : '')}>estoque: {l.estoque} {(l.estoqueUn || '').toLowerCase()}</small>}</span>
              <button onClick={() => remover(l)} title="Remover">✕</button>
            </div>
            </React.Fragment>
          ))}
        </div>
        {(dados.ajustes.length > 0 || dados.extras.length > 0) && (
          <button className="link" onClick={() => setDados({ ajustes: [], extras: [] })}>Restaurar lista automática</button>
        )}
        {lista.avisos.length > 0 && <div className="avisos">{lista.avisos.map((a, i) => <div key={i}>⚠ {a}</div>)}</div>}
      </section>
      <section className="card adicionais">
        <h3>➕ Peças adicionais (com o motivo)</h3>
        <p className="muted small">Escreva para que são as peças e adicione. Elas saem agrupadas na lista e no Excel. Ex.: "Dentro da central", "Troca do regulador", "Passagem pela laje".</p>
        <label className="full">Para que é<input list="motivos-ad" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="ex.: Dentro da central" /></label>
        <datalist id="motivos-ad">{motivos.map((m) => <option key={m} value={m} />)}</datalist>
        {motivos.length > 0 && <div className="pt-dirs">{motivos.map((m) => <button key={m} className={m === motivo ? 'on' : ''} onClick={() => setMotivo(m)}>{m}</button>)}</div>}
        <input placeholder="Buscar peça no catálogo (código ou descrição)" value={buscaAd} onChange={(e) => setBuscaAd(e.target.value)} />
        {resAd.length > 0 && <div className="busca">{resAd.map((i) => <button key={i.cod} onClick={() => addAd(i.cod, i.desc)}><b>{i.cod}</b> {i.desc}</button>)}</div>}
        <div className="ad-livre"><input placeholder="Ou escreva uma peça sem código" value={livre.desc} onChange={(e) => setLivre({ ...livre, desc: e.target.value })} /><input type="number" min="1" value={livre.qtd} onChange={(e) => setLivre({ ...livre, qtd: e.target.value })} /><button onClick={() => { if (!livre.desc.trim()) return; addAd('', livre.desc.trim(), Math.max(1, +livre.qtd || 1)); setLivre({ desc: '', qtd: '1' }); }}>Adicionar</button></div>
        {motivos.map((m) => (
          <div key={m} className="ad-grupo">
            <div className="bom-grupo">{m}</div>
            <div className="bom">{dados.extras.filter((x) => x.motivo === m).map((x, i) => (
              <div key={i} className="bom-row edit">
                <input type="number" min="0" value={x.qtd} onChange={(e) => qtdAd(x, Math.max(0, +e.target.value))} />
                <span className="un">{x.un}</span>
                {x.cod ? <DesenhoPeca desc={x.desc} cod={x.cod} tam={30} /> : <span className="dp-vazio" />}
                <span className="cod">{x.cod || 'sem código'}</span>
                <span className="desc">{x.desc}</span>
                <button onClick={() => tirarAd(x)} title="Remover">✕</button>
              </div>
            ))}</div>
          </div>
        ))}
      </section>
      <section className="card">
        <h3>Adicionar peça do catálogo</h3>
        <input placeholder="Buscar por código ou descrição (ex.: regulador 76511)" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <div className="busca">
          {resultados.map((i) => (
            <button key={i.cod} onClick={() => addExtra(i)}><b>{i.cod}</b> {i.desc}{i.est != null && <small className="muted"> · estoque {i.est}</small>}</button>
          ))}
        </div>
      </section>
      <Catalogo catalogo={catalogo} session={session} flash={flash} onCatalog={onCatalog} />
    </div>
  );
}

function Catalogo({ catalogo, session, flash, onCatalog }) {
  const inp = useRef(null);
  const importar = async (file) => {
    const XLSX = await import('xlsx');
    const wb = XLSX.read(await file.arrayBuffer());
    // aceita a relação de peças (código + descrição) e a contagem do almoxarifado (código, descrição, unidade, quantidade)
    const out = new Map();
    for (const name of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false });
      for (const r of rows) for (let c = 0; c < r.length - 1; c++) {
        const cod = String(r[c] || '').trim().toUpperCase();
        if (!/^(PI|PM|G)\d{3,}$/.test(cod) || !r[c + 1]) continue;
        const item = { cod, desc: String(r[c + 1]).replace(/\s+/g, ' ').trim() };
        const un = String(r[c + 2] ?? '').trim(), q = String(r[c + 3] ?? '').trim();
        if (/^[A-Za-zÇç]{1,3}$/.test(un) && /^-?[\d.,]+$/.test(q)) { item.un = un.toUpperCase(); item.est = parseFloat(q.replace(/\./g, '').replace(',', '.')); }
        out.set(cod, item);
      }
    }
    if (!out.size) { flash('Nenhuma peça encontrada na planilha'); return; }
    const list = [...out.values()];
    const merged = new Map(catalogo.map((i) => [i.cod, i]));
    for (const i of list) merged.set(i.cod, { ...merged.get(i.cod), ...i, desc: merged.get(i.cod)?.desc || i.desc });
    onCatalog([...merged.values()]);
    if (session) {
      const hoje = new Date().toISOString().slice(0, 10);
      const { error } = await supa.from('iso_pecas').upsert(list.map((i) => ({ cod: i.cod, descricao: merged.get(i.cod).desc, ...(i.est != null ? { unidade: i.un, estoque: i.est, estoque_em: hoje } : {}), updated_at: new Date().toISOString() })));
      if (error) { flash(`${list.length} peças carregadas neste aparelho (sem permissão para gravar na nuvem)`); return; }
      flash(`${list.length} peças atualizadas no catálogo da nuvem ✓`);
    } else flash(`${list.length} peças carregadas neste aparelho`);
  };
  return (
    <section className="card">
      <h3>Catálogo de peças</h3>
      <p className="muted">{catalogo.length} peças cadastradas. Para atualizar, importe a relação de peças (A.ALM.002) em Excel.</p>
      <input ref={inp} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => e.target.files[0] && importar(e.target.files[0])} />
      <button onClick={() => inp.current.click()}>Importar planilha…</button>
    </section>
  );
}
