import React, { useEffect, useMemo, useState } from 'react';
import { FAMILIAS } from './rules.js';
import { DIRS, famDe, segDir, teRoscaCentral, zonasPressao, regPontoPara, REG_PONTO } from './geometry.js';
import { APARELHOS, vazaoDe } from './Pecas3D.jsx';

// Montagem do fim de trecho: o app já sugere as peças certas e a pessoa só confirma.
const sa = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const VALV = { '1/2"': 'PI2091', '3/4"': 'PI2200', '1"': 'PI2201', '1 1/2"': 'PI4508', '2"': 'PI4509' };
const PLUG = { '1/2"': 'PI3100', '3/4"': 'PI3110', '1"': 'PI3120', '2"': 'PI3150' };

// rosca "1/2"" sem confundir com "1 1/2""
const temRosca = (desc, rosca) => {
  const r = rosca.replace('"', '');
  const t = sa(desc).replace(/''|"/g, '"');
  const re = new RegExp('(^|[^0-9 ])\\s*' + r.replace('/', '\\/') + '(?!\\d)');
  if (!r.includes(' ') && new RegExp('\\d\\s+' + r.replace('/', '\\/')).test(t) && !re.test(t)) return false;
  return t.includes(r);
};

export function contextoPonto(id, model, dados) {
  const lst = Object.values(model.segs).filter((x) => x.a === id || x.b === id);
  const s = lst[0];
  if (!s) return null;
  const fam = famDe(s, dados), F = FAMILIAS[fam];
  const d = F?.diametros?.[s.d] || {};
  const base = F?.ponto ? F.ponto(d) : [];
  let te = null;
  if (lst.length >= 2) {
    const dir = (x) => { const v = segDir(model, x); return x.a === id ? v : v.map((q) => -q); };
    const [a, b] = lst.map(dir);
    const reto = lst.length === 2 && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < -0.99;
    const rc = fam === 'multicamada' && reto ? teRoscaCentral(s.d, d.rosca) : '';
    te = rc ? { cod: rc, rosca: true } : { cod: d.te, rosca: false };
  }
  const v0 = segDir(model, s), dirFim = lst.length === 1 ? (s.b === id ? v0 : v0.map((q) => -q)) : null;
  return { dir: dirFim, fam, F, d, diam: s.d, rosca: d.rosca || '1/2"', te, conPadrao: te?.rosca ? '' : base.find((it) => it.role === 'conexao')?.cod || '' };
}

function opcoes(catalogo, ctx) {
  const { fam, diam, rosca } = ctx;
  const famRx = { multicamada: /multi/, cobre: /cobre|\bcu\b/, pead: /pead|pe\b/ }[fam];
  const conexoes = catalogo.filter((c) => {
    const t = sa(c.desc);
    if (!/(conector|cotovelo|adaptador|terminal|niple|luva)/.test(t)) return false;
    if (famRx && !famRx.test(t)) return false;
    if (famRx && !new RegExp('\\b' + diam + '\\s*mm').test(t)) return false;
    return temRosca(c.desc, rosca);
  });
  const valvs = catalogo.filter((c) => /valv|vál/i.test(sa(c.desc)) && /esf/.test(sa(c.desc)) && temRosca(c.desc, rosca));
  const angulares = catalogo.filter((c) => /angular/.test(sa(c.desc)) && /(valv|registro)/.test(sa(c.desc)) && temRosca(c.desc, rosca));
  const retas = valvs.filter((c) => !angulares.includes(c));
  const p13 = catalogo.filter((c) => /valv/.test(sa(c.desc)) && /p ?-?13/.test(sa(c.desc)) && !/tampao/.test(sa(c.desc)));
  const tampP13 = catalogo.filter((c) => /tampao/.test(sa(c.desc)) && /p ?-?13/.test(sa(c.desc)));
  const pontuaCot = (t) => (/npt/.test(t) ? 0 : 2) + (/150/.test(t) ? 0 : 1) + (/admiss|continental/.test(t) ? 5 : 0);
  const cotovelos = catalogo.filter((c) => { const t = sa(c.desc); return /cotovelo/.test(t) && !/redu/.test(t) && temRosca(c.desc, rosca) && !/(multi|cobre|pex|pead)/.test(t); }).sort((x, y) => pontuaCot(sa(x.desc)) - pontuaCot(sa(y.desc)));
  const flexs = catalogo.filter((c) => /flex/.test(sa(c.desc)));
  const plugs = catalogo.filter((c) => /(plug|bujao|tampao)/.test(sa(c.desc)) && temRosca(c.desc, rosca));
  return { conexoes, retas, angulares, flexs, plugs, p13, cotovelos, tampP13 };
}

const desc = (catalogo, cod) => catalogo.find((c) => c.cod === cod)?.desc || '';
const estoque = (catalogo, cod) => { const e = catalogo.find((c) => c.cod === cod)?.est; return e == null ? null : Number(e); };

function Escolha({ titulo, valor, onChange, itens, catalogo, extra }) {
  const lista = [...new Map(itens.filter((x) => x.cod).map((x) => [x.cod, x])).values()];
  return (
    <div className="mp-bloco">
      <div className="mp-tit">{titulo}</div>
      <div className="mp-ops">
        {extra}
        {lista.map((c) => {
          const sd = estoque(catalogo, c.cod);
          return (
            <button key={c.cod} className={valor === c.cod ? 'on' : ''} onClick={() => onChange(c.cod)}>
              <b>{c.cod}</b> {c.desc || desc(catalogo, c.cod)}{c.sug && <span className="mp-sug">sugerida</span>}
              {sd === 0 && <span className="mp-zero">estoque 0</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function MontagemPonto({ id, n, model, dados, catalogo, onApply, onCancel }) {
  const ctx = contextoPonto(id, model, dados) || { fam: dados.familia, diam: '', rosca: '1/2"', conPadrao: '', d: {} };
  const op = useMemo(() => opcoes(catalogo, ctx), [catalogo, ctx.fam, ctx.diam, ctx.rosca]); // eslint-disable-line
  const valvPadrao = (ctx.F?.ponto?.(ctx.d) || []).find((it) => it.role === 'valvula')?.cod || VALV[ctx.rosca];
  const plugPadrao = (ctx.F?.ponto?.(ctx.d) || []).find((it) => it.role === 'plug')?.cod || PLUG[ctx.rosca];
  const [st, setSt] = useState(() => ({
    conCod: n.conCod || ctx.conPadrao || '-',
    valvTipo: n.semValv ? 'sem' : n.valvTipo || 'reta',
    valvCod: n.valvCod || (n.valvTipo === 'p13' ? null : valvPadrao),
    cotDir: n.cotDir || '',
    cotCod: n.cotCod || '',
    flex: n.flex ?? !!n.aparelho,
    flexCod: n.flexCod || 'PI2851',
    plugCod: n.plugCod || plugPadrao,
    aparelho: n.aparelho || '',
    bocas: n.bocas || 4,
    dupla: !!n.dupla,
    altaPressao: !!n.altaPressao,
    regPonto: n.regPonto || '',
  }));
  const pChega = zonasPressao(model, dados).porNo[id] || '';
  const up = (p) => setSt((v) => ({ ...v, ...p }));
  const sug = (lst, cod) => [{ cod, desc: desc(catalogo, cod), sug: true }, ...lst];
  const p13Padrao = op.p13.find((c) => sa(c.desc).includes(sa(ctx.rosca).replace(/"/g, ''))) ?.cod || op.p13[0]?.cod || '';
  const cotPadrao = op.cotovelos[0]?.cod || '';
  const valvLista = st.valvTipo === 'angular' ? op.angulares : st.valvTipo === 'p13' ? op.p13 : sug(op.retas, valvPadrao);
  const bitolaDe = (t) => { const x = sa(t); const m = x.match(/(\d+\s*\/\s*\d+)/) || x.match(/(\d+)\s*(''|")/); return m ? m[1].replace(/\s/g, '') : ''; };
  const tampDaP13 = (cod) => { const b = bitolaDe(desc(catalogo, cod)); return op.tampP13.find((c) => bitolaDe(c.desc) === b)?.cod || '-'; };
  useEffect(() => { if (st.valvTipo === 'p13') up({ valvCod: st.valvCod || p13Padrao, plugCod: tampDaP13(st.valvCod || p13Padrao) }); else if (st.plugCod === '-' || op.tampP13.some((c) => c.cod === st.plugCod)) up({ plugCod: plugPadrao }); }, [st.valvTipo, st.valvCod]); // eslint-disable-line
  const comPlug = !st.flex && !st.aparelho;
  const pecas = [
    st.conCod !== '-' && st.conCod,
    st.cotDir && (st.cotCod || cotPadrao),
    st.valvTipo !== 'sem' && st.valvCod,
    st.flex && st.flexCod,
    comPlug && st.plugCod !== '-' && st.plugCod,
  ].filter(Boolean);
  if (st.aparelho && pChega && pChega !== '280 mmca' && !st.altaPressao && st.regPonto !== '-') pecas.splice(st.valvTipo !== 'sem' ? 2 : 1, 0, st.regPonto || regPontoPara(vazaoDe({ aparelho: st.aparelho, bocas: st.bocas, dupla: st.dupla }) || 1));
  const aplicar = () => onApply({
    conCod: st.conCod === ctx.conPadrao || (ctx.te?.rosca && st.conCod === '-') ? '' : st.conCod,
    semValv: st.valvTipo === 'sem',
    valvTipo: st.valvTipo,
    valvCod: st.valvTipo === 'sem' || st.valvCod === valvPadrao ? '' : st.valvCod,
    cotDir: st.cotDir || '',
    cotCod: st.cotDir ? st.cotCod || cotPadrao : '',
    flex: st.flex,
    flexCod: st.flex ? st.flexCod : '',
    plugCod: st.plugCod === plugPadrao ? '' : st.plugCod,
    aparelho: st.aparelho,
    ...(st.aparelho === 'fogao_ind' ? { bocas: st.bocas, dupla: st.dupla } : {}),
    altaPressao: st.altaPressao,
    regPonto: st.regPonto,
    tipo: 'ponto',
  });
  return (
    <div className="mp-fundo" onClick={onCancel}>
      <div className="mp" onClick={(e) => e.stopPropagation()}>
        <div className="mp-cab">
          <b>Montagem do ponto</b>
          <span className="muted small">Tubo {ctx.diam} · rosca {ctx.rosca}. As peças já vêm sugeridas: confira e toque em Aplicar.</span>
        </div>
        <div className="mp-corpo">
          {ctx.te && <div className="mp-te">Ponto no meio da rede: entra <b>{ctx.te.cod}</b> {desc(catalogo, ctx.te.cod)}{ctx.te.rosca ? ' — a válvula rosqueia direto na saída central.' : ' — a saída usa a conexão abaixo.'}</div>}
          <Escolha titulo="1 · Conexão do tubo para a rosca" valor={st.conCod} onChange={(v) => up({ conCod: v })} catalogo={catalogo}
            itens={ctx.conPadrao ? sug(op.conexoes, ctx.conPadrao) : op.conexoes}
            extra={<button className={st.conCod === '-' ? 'on' : ''} onClick={() => up({ conCod: '-' })}>Nenhuma (tubo já termina em rosca)</button>} />

          <div className="mp-bloco">
            <div className="mp-tit">Cotovelo antes da válvula (o ponto vira 90°)</div>
            <div className="mp-seg dirs">
              <button className={!st.cotDir ? 'on' : ''} onClick={() => up({ cotDir: '' })}>Sem cotovelo</button>
              {[['+x', 'Direita ↘'], ['-x', 'Esquerda ↖'], ['+y', 'Frente ↙'], ['-y', 'Fundo ↗'], ['+z', 'Sobe ↑'], ['-z', 'Desce ↓']].filter(([k]) => !ctx.dir || Math.abs(DIRS[k][0] * ctx.dir[0] + DIRS[k][1] * ctx.dir[1] + DIRS[k][2] * ctx.dir[2]) < 0.5).map(([k, t]) => <button key={k} className={st.cotDir === k ? 'on' : ''} onClick={() => up({ cotDir: k, cotCod: st.cotCod || cotPadrao })}>{t}</button>)}
            </div>
            {st.cotDir && (op.cotovelos.length ? <Escolha titulo="Modelo do cotovelo" valor={st.cotCod || cotPadrao} onChange={(v) => up({ cotCod: v })} itens={op.cotovelos} catalogo={catalogo} /> : <p className="muted small">Nenhum cotovelo com rosca {ctx.rosca} no catálogo.</p>)}
          </div>

          <div className="mp-bloco">
            <div className="mp-tit">2 · Válvula</div>
            <div className="mp-seg">
              {[['reta', 'Esfera reta'], ['angular', 'Angular'], ['p13', 'Válvula P13'], ['sem', 'Sem válvula']].map(([k, t]) => (
                <button key={k} className={st.valvTipo === k ? 'on' : ''} onClick={() => up({ valvTipo: k, valvCod: k === 'angular' ? op.angulares[0]?.cod || st.valvCod : k === 'reta' ? valvPadrao : k === 'p13' ? p13Padrao : st.valvCod })}>{t}</button>
              ))}
            </div>
            {st.valvTipo !== 'sem' && (valvLista.length ? (
              <Escolha titulo="Modelo" valor={st.valvCod} onChange={(v) => up({ valvCod: v })} itens={valvLista} catalogo={catalogo} />
            ) : <p className="muted small">Nenhuma válvula angular com rosca {ctx.rosca} no catálogo. Use a reta ou inclua a peça em "Peças desta conexão".</p>)}
          </div>

          <div className="mp-bloco">
            <div className="mp-tit">3 · Flexível</div>
            <div className="mp-seg">
              <button className={st.flex ? 'on' : ''} onClick={() => up({ flex: true })}>Com flexível</button>
              <button className={!st.flex ? 'on' : ''} onClick={() => up({ flex: false })}>Sem flexível</button>
            </div>
            {st.flex && <Escolha titulo="Modelo" valor={st.flexCod} onChange={(v) => up({ flexCod: v })} itens={sug(op.flexs, 'PI2851')} catalogo={catalogo} />}
          </div>

          <div className="mp-bloco">
            <div className="mp-tit">4 · Equipamento de consumo</div>
            <select value={st.aparelho} onChange={(e) => up({ aparelho: e.target.value, ...(e.target.value && !st.flex ? { flex: true } : {}) })}>
              <option value="">Nenhum (ponto para futuro equipamento)</option>
              {Object.entries(APARELHOS).map(([k, a]) => <option key={k} value={k}>{a.nome}</option>)}
            </select>
            {st.aparelho === 'fogao_ind' && (
              <div className="mp-seg">
                <select value={st.bocas} onChange={(e) => up({ bocas: +e.target.value })}>{Array.from({ length: 12 }, (_, i) => i + 1).map((b) => <option key={b} value={b}>{b} boca{b > 1 ? 's' : ''}</option>)}</select>
                <select value={st.dupla ? 'd' : 's'} onChange={(e) => up({ dupla: e.target.value === 'd' })}><option value="s">Simples</option><option value="d">Dupla</option></select>
              </div>
            )}
          </div>

          {st.aparelho && (() => {
            const vz = vazaoDe({ aparelho: st.aparelho, bocas: st.bocas, dupla: st.dupla }) || 1;
            const precisa = pChega && pChega !== '280 mmca' && !st.altaPressao;
            const regSug = regPontoPara(vz);
            return (
              <div className="mp-bloco">
                <div className="mp-tit">5 · Pressão {pChega && <span className="muted small">— a rede chega aqui com <b>{pChega}</b></span>}</div>
                <div className="mp-seg">
                  <button className={!st.altaPressao ? 'on' : ''} onClick={() => up({ altaPressao: false })}>Equipamento de baixa (280 mmca)</button>
                  <button className={st.altaPressao ? 'on' : ''} onClick={() => up({ altaPressao: true, regPonto: '' })}>Equipamento de alta (1,5 kgf/cm²)</button>
                </div>
                {precisa && (
                  <>
                    <div className="mp-te">Chega {pChega} e o equipamento é de baixa: entra um regulador de 2º estágio no ponto (sai 280 mmca).</div>
                    <Escolha titulo="Regulador do ponto" valor={st.regPonto === '-' ? '-' : st.regPonto || regSug} onChange={(v) => up({ regPonto: v === regSug ? '' : v })} catalogo={catalogo}
                      itens={[{ cod: regSug, desc: desc(catalogo, regSug), sug: true }, ...REG_PONTO.map(([, c]) => ({ cod: c, desc: desc(catalogo, c) })).filter((c) => c.cod !== regSug)]}
                      extra={<button className={st.regPonto === '-' ? 'on' : ''} onClick={() => up({ regPonto: '-' })}>Sem regulador (já existe no local)</button>} />
                  </>
                )}
                {st.altaPressao && pChega === '280 mmca' && <div className="mp-te">Atenção: a rede aqui é de 280 mmca e o equipamento é de alta pressão (1,5 kgf/cm²).</div>}
              </div>
            );
          })()}
          {comPlug && <Escolha titulo="6 · Plugue (fecha a válvula enquanto não há equipamento)" valor={st.plugCod} onChange={(v) => up({ plugCod: v })} itens={sug(op.plugs, plugPadrao)} catalogo={catalogo} />}

          <div className="mp-resumo">
            <div className="mp-tit">Peças que entram na lista</div>
            {pecas.map((c, i) => <div key={i}>• <b>{c}</b> {desc(catalogo, c)}</div>)}
            {st.aparelho && <div className="muted small">Equipamento: {APARELHOS[st.aparelho]?.nome} · {String(vazaoDe({ aparelho: st.aparelho, bocas: st.bocas, dupla: st.dupla })).replace('.', ',')} kg/h (não entra na lista de peças)</div>}
          </div>
        </div>
        <div className="mp-pe">
          <button onClick={onCancel}>Cancelar</button>
          <button className="primary" onClick={aplicar}>✓ Aplicar</button>
        </div>
      </div>
    </div>
  );
}

// resumo curto exibido no painel do ponto
export function ResumoPonto({ id, n, model, dados, catalogo }) {
  const ctx = contextoPonto(id, model, dados);
  if (!ctx) return null;
  const base = ctx.F?.ponto?.(ctx.d) || [];
  const con = n.conCod === '-' ? null : n.conCod || ctx.conPadrao;
  const valv = n.semValv ? null : n.valvCod || base.find((it) => it.role === 'valvula')?.cod;
  const comFlex = n.flex ?? !!n.aparelho;
  const plug = !comFlex && !n.aparelho ? n.plugCod || base.find((it) => it.role === 'plug')?.cod : null;
  const L = [ctx.te?.cod, con, n.cotDir && n.cotCod, valv, comFlex && (n.flexCod || 'PI2851'), plug !== '-' && plug].filter(Boolean);
  return (
    <div className="mp-mini">
      {L.map((c, i) => <div key={i}><b>{c}</b> {desc(catalogo, c)}</div>)}
      {n.aparelho && <div>➜ {APARELHOS[n.aparelho]?.nome}{n.aparelho === 'fogao_ind' ? ` ${n.bocas || 4} bocas ${n.dupla ? 'dupla' : 'simples'}` : ''} · {String(vazaoDe(n)).replace('.', ',')} kg/h</div>}
    </div>
  );
}
