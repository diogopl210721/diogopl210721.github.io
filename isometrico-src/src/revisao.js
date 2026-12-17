import { temAcabamento, pecasDoTubo, tipoPeca } from './pecasTubo.js';
// Revisão técnica do isométrico — regras da NBR 15526/15358 e dos padrões Consigaz.
// Cada achado: { nivel: 'erro' | 'atencao' | 'dica', titulo, texto, alvo?: { tipo: 'node'|'seg', id } , aba? }
import { descOf, catalogoAtual, juntaImpossivel, corrigirJunta, conectoresFaltando, distCentral, REG_PONTO, famDe, zonasPressao, regulaPonto, infoMedidores, MEDIDORES, KG_M3 } from './geometry.js';
import { vazaoDe, nomeAparelho } from './Pecas3D.jsx';
import { perdaCarga, dimensionar, aplicarDimensionamento, consumoCentral } from './calculos.js';
import { FAMILIAS } from './rules.js';
import { linhasConsumo } from './Consumo.jsx';

const VAP = { B100: 2.5, B190: 4, B500: 7, B1000: 11, B2000: 22, B4000: 44 };
const capReg = (cod) => { const m = descOf(cod).match(/(\d+(?:[.,]\d+)?)\s*kg\/h/i); return m ? Number(m[1].replace(',', '.')) : null; };
const fmt = (v, c = 2) => Number(v || 0).toFixed(c).replace('.', ',');

export function revisarProjeto(model, dados, lista) {
  const R = [];
  const add = (nivel, titulo, texto, alvo, aba, fix) => R.push({ nivel, titulo, texto, alvo, aba, fix });
  const nodes = model.nodes || {}, segs = Object.values(model.segs || {});
  const grau = {};
  for (const s of segs) { grau[s.a] = (grau[s.a] || 0) + 1; grau[s.b] = (grau[s.b] || 0) + 1; }
  const segsDe = (id) => segs.filter((s) => s.a === id || s.b === id);
  const centrais = Object.values(model.centrais || {});

  // 1. identificação
  const falta = [['cliente', 'cliente'], ['codigo', 'código do cliente'], ['endereco', 'endereço']].filter(([k]) => !String(dados[k] || '').trim()).map(([, t]) => t);
  if (falta.length) add('atencao', 'Dados do projeto incompletos', `Preencha ${falta.join(', ')} na aba Projeto — saem no cabeçalho da folha e das planilhas.`, null, 'dados');

  if (!segs.length) { add('dica', 'Comece pelo desenho', 'Insira a central (botão Central) ou toque na tela para marcar o início e arraste para desenhar o primeiro trecho.'); return R; }

  // 1b. central desligada da rede: sugere ligar na ponta solta mais perto
  const pontasSoltas = Object.entries(nodes).filter(([id, n]) => (grau[id] || 0) === 1 && (n.tipo === 'livre' || n.tipo === 'inicio') && !temAcabamento(n) && !centrais.some((c) => c.node === id) && !segsDe(id)[0]?.existente);
  for (const c of centrais) {
    if ((grau[c.node] || 0) > 0 || !nodes[c.node]) continue;
    const pc = nodes[c.node].p;
    // tubo que já começa encostado na central (até 1,5 m da saída): liga sozinho nele
    // vale a saída da central ou a própria central (a central pode ter sido arrastada e a saída ficado para trás)
    const dEnc = (n) => Math.min(Math.hypot(...n.p.map((v, i) => v - pc[i])), distCentral(c, n.p) + 0.3);
    const enc = Object.entries(nodes).filter(([id, n]) => (grau[id] || 0) > 0 && (n.tipo === 'livre' || n.tipo === 'inicio') && !centrais.some((x) => x.node === id)).map(([id, n]) => [id, dEnc(n), grau[id] || 0]).filter((x) => x[1] <= 1.5).sort((a, b) => ((b[2] === 1) - (a[2] === 1)) || a[1] - b[1])[0];
    if (enc) {
      add('atencao', 'Central ligada no tubo mais perto', `A saída da central estava solta a ${fmt(enc[1], 2)} m do tubo.`, { tipo: 'central', id: c.id }, null, { rotulo: 'Ligar a central neste tubo', auto: true, aplicar: (m) => { const old = m.centrais[c.id].node; m.centrais[c.id].node = enc[0]; if (!Object.values(m.segs).some((x) => x.a === old || x.b === old) && !Object.values(m.centrais).some((x) => x.node === old)) delete m.nodes[old]; return `A saída da central estava solta a ${fmt(enc[1], 2)} m do tubo: liguei a central no tubo.`; } });
      continue;
    }
    const perto = pontasSoltas.map(([id, n]) => [id, Math.hypot(...n.p.map((v, i) => v - pc[i]))]).sort((a, b) => a[1] - b[1])[0];
    add('erro', 'A central não está ligada na rede', perto ? `A saída da central está solta. A ponta de tubo mais perto fica a ${fmt(perto[1], 2)} m: dá para puxar a interligação automática (com as curvas).` : 'A saída da central está solta. Desenhe o tubo a partir dela.', { tipo: 'central', id: c.id }, null,
      perto ? { rotulo: 'Ligar a central na rede', evento: { nome: 'iso-interligar', a: perto[0], b: c.node }, aplicar: () => 'Interligação puxada da central até a rede.' } : null);
    if (perto) add('erro', 'Ponta solta perto da central', `Esta ponta pode ser ligada na saída da central (${fmt(perto[1], 2)} m).`, { tipo: 'node', id: perto[0] }, null, { rotulo: 'Ligar na central', evento: { nome: 'iso-interligar', a: perto[0], b: c.node }, aplicar: () => 'Interligação puxada até a central.' });
  }

  // 1c. ponto solto (sem tubo e sem central): sobra de trecho apagado
  for (const [id, n] of Object.entries(nodes)) {
    if ((grau[id] || 0) > 0 || centrais.some((c) => c.node === id) || n.tipo === 'ponto' || n.tipo === 'equipamento') continue;
    add('atencao', 'Ponto solto, sem tubo', 'Sobrou um ponto sem nenhum tubo ligado.', { tipo: 'node', id }, null, { rotulo: 'Apagar o ponto', aplicar: (m) => { delete m.nodes[id]; return 'Ponto solto apagado.'; } });
  }

  // 2. pontas abertas
  for (const [id, n] of Object.entries(nodes)) {
    if ((grau[id] || 0) !== 1 || n.tipo !== 'livre' || temAcabamento(n)) continue;
    if (centrais.some((c) => c.node === id)) continue;
    if (centrais.some((c) => (grau[c.node] || 0) === 0 && distCentral(c, n.p) < 1.5)) continue; // ponta encostada na central solta: o aviso de ligar já cobre
    const s = segsDe(id)[0];
    if (s?.existente) continue;
    add('erro', 'Ponta de tubo sem acabamento', 'Este fim de trecho não tem ponto de consumo, válvula ou tampão. Toque na ponta para escolher, ou feche com plugue.', { tipo: 'node', id }, null, { rotulo: 'Fechar com plugue (tampão)', aplicar: (m) => { m.nodes[id].tipo = 'tampao'; return 'Ponta fechada com plugue.'; } });
  }

  // 3. peça que não serve no tubo (material ou bitola errados), com sugestão da certa
  const CATL = catalogoAtual(), cacheT = {};
  const NOMEF = { multicamada: 'multicamada', cobre: 'cobre', pead: 'PEAD', aco_npt: 'aço', aco_npt300: 'aço', aco_solda: 'aço', liquida: 'aço' };
  const outroMat = (t, fam) => (/^aco|liquida/.test(fam) ? /MULTI|COBRE|PEAD|ELETROS/ : fam === 'multicamada' ? /COBRE|PEAD|ELETROS/ : fam === 'cobre' ? /MULTI|PEAD|ELETROS/ : fam === 'pead' ? /MULTI/ : /$^/).test(t);
  for (const [id, n] of Object.entries(nodes)) {
    const tubos = segsDe(id).filter((s) => !s.existente);
    if (!tubos.length) continue;
    const fams = new Set(tubos.map((s) => famDe(s, dados))), diams = new Set(tubos.map((s) => String(s.d)));
    if (fams.size !== 1) continue; // transição: quem confere é a regra de transição
    const fam = [...fams][0], diam = diams.size === 1 ? [...diams][0] : null;
    const k = fam + '|' + diam;
    if (diam && !cacheT[k]) { const t = pecasDoTubo(CATL, fam, isNaN(+diam) ? diam : +diam); cacheT[k] = { ok: new Set([...t.mesmo, ...t.reducoes].map((c) => c.cod)), mesmo: t.mesmo }; }
    const T = diam ? cacheT[k] : null;
    const junta = (grau[id] || 0) >= 2;
    const cods = [...Object.entries(n.trocas || {}).filter(([, c]) => c && c !== '-').map(([orig, c]) => ({ c, j: junta || !!T, orig })),
      ...(n.tipo === 'ponto' ? ['conCod', 'cotCod'].filter((f) => n[f] && n[f] !== '-').map((f) => ({ c: n[f], j: !!T, campo: f })) : []),
      ...(n.pecas || []).map((p) => ({ c: p.cod })), ...(n.cadeia || []).map((p) => ({ c: p.cod }))];
    const mmDe = (d) => Math.max(0, ...[...String(d).toUpperCase().matchAll(/(\d+)\s*MM/g)].map((x) => +x[1]));
    const vistos = new Set();
    for (const { c: cod, j, orig, campo } of cods) {
      if (!cod || vistos.has(cod)) continue; vistos.add(cod);
      const desc = descOf(cod), t = desc.toUpperCase(), tp = tipoPeca(desc);
      if (!t || !['cotovelo', 'te', 'luva', 'conector', 'niple', 'reducao'].includes(tp)) continue;
      const tpO = orig ? tipoPeca(descOf(orig)) : null;
      const outroTipo = !!(orig && tpO && tpO !== tp); // trocou cotovelo por conector, luva etc.
      const menor = !!(orig && diams.size > 1 && mmDe(descOf(orig)) && mmDe(desc) && mmDe(desc) < mmDe(descOf(orig))); // junção mista: peça menor que a original
      const errado = outroMat(t, fam) || outroTipo || menor || (j && T && ['cotovelo', 'te', 'luva', 'conector'].includes(tp) && !T.ok.has(cod));
      if (!errado) continue;
      const sug = outroTipo || menor ? null : T?.mesmo.find((x) => tipoPeca(x.desc) === tp);
      const trocar = (m) => {
        const nn = m.nodes[id];
        if (campo) { nn[campo] = sug ? sug.cod : ''; return sug ? `Trocado por ${sug.cod} ${sug.desc}.` : 'Voltou para a peça automática do tubo.'; }
        for (const [k, v] of Object.entries(nn.trocas || {})) if (v === cod) { if (!sug || sug.cod === k) delete nn.trocas[k]; else nn.trocas[k] = sug.cod; }
        for (const arr of [nn.pecas, nn.cadeia]) for (const pc of arr || []) if (pc.cod === cod && sug) { pc.cod = sug.cod; if ('desc' in pc) pc.desc = sug.desc; }
        return sug ? `Trocado por ${sug.cod} ${sug.desc}.` : 'Voltou para a peça automática do tubo.';
      };
      add('erro', 'Peça que não serve neste tubo', `${cod} ${desc} não é do tubo deste ponto (${NOMEF[fam] || fam}${diam ? ' ' + diam + (isNaN(+diam) ? '' : ' mm') : ''}).${sug ? ` Sugestão: ${sug.cod} ${sug.desc}.` : ''}`, { tipo: 'node', id }, null, { rotulo: sug ? `Trocar por ${sug.cod}` : 'Voltar para a peça do tubo', aplicar: trocar, auto: true });
    }
  }

  // 3c. conexão com rosca no meio de tubo multicamada sem o conector
  for (const id of Object.keys(nodes)) for (const f of conectoresFaltando(model, id)) add('erro', 'Falta o conector nesta conexão', `${f.cod} tem uma ponta com rosca ${f.femea ? 'fêmea' : 'macho'} ${f.rosca}, e o tubo é multicamada.${f.con ? ` Para ligar, precisa do ${f.con} ${f.conDesc}.` : ''} `, { tipo: 'node', id }, null, f.con ? { rotulo: `Colocar o conector ${f.con}`, auto: true, aplicar: (m) => { const nn = m.nodes[id]; nn.conOk = { ...(nn.conOk || {}), [f.k]: f.cod }; return `${f.cod} tem rosca ${f.femea ? 'fêmea' : 'macho'}: incluí o conector ${f.con} para ligar o tubo multicamada.`; } } : null);

  // 3g. transição multicamada → aço: a conexão tem que ter rosca; a rosca tem que ser a do tubo de aço
  //     (senão entra niple + luva de redução); rosca macho no tubo de aço (macho) pede luva. Tudo automático.
  {
    const nr = (x) => String(x).replace(/["\s]/g, '').replace('11/4', '1 1/4');
    const acha = (re) => (CATL.find((c) => re.test(c.desc)) || {}).cod || '';
    const esc = (x) => x.replace('/', '\\/').replace(' ', '\\s*');
    for (const [id, n] of Object.entries(nodes)) {
      const aco = segsDe(id).find((x) => /aco|liquida/i.test(x.f || '') && !x.existente);
      const mc = segsDe(id).some((x) => famDe(x, dados) === 'multicamada');
      if (!aco || !mc) continue;
      const D = String(aco.d).replace('"', '');
      let precisa = [], motivo = '', semRosca = null;
      for (const [k, cod] of Object.entries(n.trocas || {})) {
        if (!cod || cod === '-') continue;
        const t = descOf(cod);
        if (!/MULTI/i.test(t)) { if (['cotovelo', 'te', 'luva'].includes(tipoPeca(t))) { semRosca = [k, cod]; break; } continue; } // conexão de aço/cobre: o tubo multicamada não entra nela
        if (!/ROSCA/i.test(t)) { semRosca = [k, cod]; break; }
        const r = (t.match(/X\s*(\d+(?:\s\d)?\/\d|\d)"/i) || [])[1]; if (!r) continue;
        const macho = !/F[ÊE]MEA/i.test(t);
        if (nr(D) === nr(r)) {
          if (macho) { const lv = FAMILIAS[aco.f]?.diametros?.[aco.d]?.luva || acha(new RegExp('^LUVA .*\\s' + esc(D) + '"?$', 'i')); if (lv) { precisa = [lv]; motivo = `${cod} tem rosca macho ${r}" e o tubo de aço também é macho: entra a luva ${lv}.`; } }
        } else {
          const luva = acha(new RegExp('LUVA DE REDU.*\\b' + esc(D) + '"?\\s*X\\s*' + esc(r) + '"?\\s*$', 'i'));
          const niple = !macho ? acha(new RegExp('^NIPLE DUPLO .*\\s' + esc(r) + '"?$', 'i')) : '';
          if (!luva) { add('erro', 'Rosca da conexão diferente do tubo de aço', `${cod} tem rosca ${r}" e o tubo de aço aqui é ${aco.d}. Não achei a luva de redução ${D}" x ${r}" no catálogo: escolha a conexão com a rosca do tubo.`, { tipo: 'node', id }); precisa = null; break; }
          precisa = [niple, luva].filter(Boolean);
          motivo = `A rosca do ${cod} é ${r}" e o tubo de aço é ${aco.d}: incluí ${niple ? `niple ${niple} + ` : ''}luva de redução ${luva}.`;
        }
        break;
      }
      if (semRosca) {
        const [k, cod] = semRosca;
        add('erro', 'Conexão errada na passagem multicamada → aço', `${cod} ${descOf(cod)} não liga os dois tubos: a passagem precisa de conexão multicamada com rosca.`, { tipo: 'node', id }, null, { rotulo: 'Voltar para a conexão de transição', auto: true, aplicar: (m) => { delete m.nodes[id].trocas[k]; m.nodes[id].pecas = (m.nodes[id].pecas || []).filter((x) => x.auto !== 'redRosca'); return `${cod} não liga multicamada com aço: voltou a conexão de transição (multicamada × rosca).`; } });
        continue;
      }
      if (precisa === null) continue;
      const ja = (n.pecas || []).filter((x) => x.auto === 'redRosca').map((x) => x.cod).sort().join();
      if (ja === precisa.slice().sort().join()) continue;
      const pec = precisa;
      add(pec.length ? 'erro' : 'dica', pec.length ? 'Rosca da conexão diferente do tubo de aço' : 'Redução de rosca sobrando', pec.length ? motivo : 'A conexão de transição mudou: a redução que entrou antes saiu.', { tipo: 'node', id }, null, { rotulo: pec.length ? 'Pôr a peça' : 'Tirar a redução', auto: true, aplicar: (m) => { const nn = m.nodes[id]; nn.pecas = [...(nn.pecas || []).filter((x) => x.auto !== 'redRosca'), ...pec.map((c) => ({ cod: c, qtd: 1, auto: 'redRosca' }))]; return pec.length ? motivo : 'A conexão de transição mudou: tirei a redução que sobrou.'; } });
    }
  }

  // 3d. conexão trocada à mão com bitola que não é de nenhum tubo do ponto
  for (const [id, n] of Object.entries(nodes)) {
    const dTubo = new Set(segsDe(id).map((x) => String(x.d)));
    for (const [k, cod] of Object.entries(n.trocas || {})) {
      if (!cod || cod === '-') continue;
      const t = descOf(cod), mm = (t.match(/(\d+)\s*MM/i) || [])[1];
      if (mm && /MULTI/i.test(t) && dTubo.size && !dTubo.has(mm)) add('erro', 'Conexão com bitola diferente do tubo', `${cod} ${t} é de ${mm} mm, mas o tubo aqui é ${[...dTubo].join(' e ')} mm.`, { tipo: 'node', id }, null, { rotulo: 'Voltar para a conexão certa do tubo', auto: true, aplicar: (m) => { delete m.nodes[id].trocas[k]; return `${cod} é de ${mm} mm e o tubo aqui é ${[...dTubo].join('/')} mm: voltei para a conexão do tubo.`; } });
    }
  }

  // 3e. curva onde o tubo muda de bitola: o cotovelo tem que ser da bitola MAIOR (cotovelo + luva de redução)
  for (const [id, n] of Object.entries(nodes)) {
    const ss = segsDe(id); if (ss.length !== 2) continue;
    if (ss.some((x) => /aco|liquida/i.test(x.f || ''))) continue; // transição multicamada → aço: quem confere é a 3g
    const ds = ss.map((x) => String(x.d)); if (ds[0] === ds[1]) continue;
    const mmMax = String(Math.max(...ds.map(Number).filter((v) => !isNaN(v)))); if (mmMax === 'NaN' || mmMax === '-Infinity') continue;
    for (const [k, cod] of Object.entries(n.trocas || {})) {
      if (!cod || cod === '-') continue;
      const t = descOf(cod), mm = (t.match(/(\d+)\s*MM/i) || [])[1];
      if (tipoPeca(t) !== 'cotovelo' || !mm || mm === mmMax) continue;
      const fam = famDe(ss[0], dados), certo = FAMILIAS[fam]?.diametros?.[mmMax]?.cotovelo;
      add('erro', 'Cotovelo menor que o tubo', `Aqui o tubo muda de ${ds.join(' para ')} mm. O ${cod} (${mm} mm) não encaixa no tubo de ${mmMax} mm: o certo é cotovelo de ${mmMax} mm + luva de redução.`, { tipo: 'node', id }, null, { rotulo: certo ? `Voltar para o cotovelo de ${mmMax} mm (${certo})` : `Voltar para o cotovelo de ${mmMax} mm`, auto: true, aplicar: (m) => { delete m.nodes[id].trocas[k]; return `O cotovelo de ${mm} mm não encaixa no tubo de ${mmMax} mm: voltei para o cotovelo de ${mmMax} mm + luva de redução.`; } });
    }
  }

  // 3f. mudança de bitola numa curva/emenda feita no desenho (não pelo cálculo): confirmar se é proposital
  for (const [id] of Object.entries(nodes)) {
    const ss = segsDe(id).filter((x) => !x.existente); if (ss.length !== 2) continue;
    if (String(ss[0].d) === String(ss[1].d) || famDe(ss[0], dados) !== famDe(ss[1], dados) || ss.some((x) => x.dAuto || x.dManual)) continue;
    const proj = String(dados.diametro || ''), fora = ss.find((x) => String(x.d) !== proj), dentro = ss.find((x) => String(x.d) === proj);
    add('atencao', 'O tubo muda de bitola aqui', `Um lado é ${ss[0].d} mm e o outro ${ss[1].d} mm. A montagem automática é a conexão da bitola maior + luva de redução. Se a troca de bitola não foi de propósito, iguale os tubos.`, { tipo: 'node', id }, null,
      fora && dentro ? { rotulo: `Passar o trecho de ${fora.d} mm para ${proj} mm`, aplicar: (m) => { m.segs[fora.id].d = dentro.d; return `Trecho passado para ${proj} mm.`; } } : null);
  }

  // 3a. tê impossível: 3 tubos em 3 direções
  for (const id of Object.keys(nodes)) if (juntaImpossivel(model, id)) add('erro', 'Tê que não existe', 'Três tubos saem deste ponto em três direções diferentes. O certo é tê + um pedaço de tubo + cotovelo.', { tipo: 'node', id }, null, { rotulo: 'Corrigir automático', aplicar: (m) => corrigirJunta(m, id) || 'Corrigido: tê + tubo + cotovelo.' });

  // 3b. tubo que volta por cima de outro (desenho errado)
  for (const [id] of Object.entries(nodes)) {
    const ss = segsDe(id); if (ss.length < 2) continue;
    const p0 = nodes[id].p, dirs = ss.map((s) => { const o = nodes[s.a === id ? s.b : s.a]?.p; if (!o) return null; const L = Math.hypot(...o.map((v, i) => v - p0[i])) || 1; return o.map((v, i) => Math.round(((v - p0[i]) / L) * 100) / 100).join(','); });
    if (new Set(dirs).size < dirs.length) {
      const rep = ss.filter((_, i) => dirs.indexOf(dirs[i]) !== i);
      add('erro', 'Tubo desenhado por cima de outro', 'Dois tubos saem deste ponto na mesma direção (um volta por cima do outro).', { tipo: 'node', id }, null, rep.length ? { rotulo: 'Apagar o trecho repetido', aplicar: (m) => { for (const r of rep) delete m.segs[r.id]; for (const k of Object.keys(m.nodes)) if (!Object.values(m.segs).some((x) => x.a === k || x.b === k) && m.nodes[k].tipo === 'livre') delete m.nodes[k]; return 'Trecho repetido apagado.'; } } : null);
    }
  }

  // 4. pontos de consumo, pressão e reguladores
  const ZP = zonasPressao(model, dados);
  for (const [id, n] of Object.entries(nodes)) {
    if (n.tipo !== 'ponto') continue;
    const p = ZP.porNo[id];
    if (n.semValv) add('erro', 'Ponto sem válvula de bloqueio', 'A NBR 15526 pede válvula de bloqueio (tipo esfera) antes de cada aparelho. ', { tipo: 'node', id }, null, { rotulo: 'Pôr a válvula', auto: true, aplicar: (m) => { delete m.nodes[id].semValv; return 'Válvula incluída.'; } });
    if (!n.aparelho && (n.flex ?? false)) add('dica', 'Flexível sem equipamento', 'Há flexível neste ponto mas nenhum equipamento informado. Se for ponto para o futuro, use plugue.', { tipo: 'node', id });
    if (!n.aparelho) continue;
    const vz = vazaoDe(n), nome = nomeAparelho(n);
    if (p && p !== '280 mmca' && !n.altaPressao && n.regPonto === '-') add('erro', 'Equipamento de baixa recebendo alta pressão', `${nome} recebe ${p} sem regulador. Inclua regulador de 2º estágio (280 mmca) ou marque o equipamento como de alta pressão.`, { tipo: 'node', id }, null, { rotulo: 'Autorizar: pôr regulador de 2º estágio', aplicar: (m) => { delete m.nodes[id].regPonto; return 'Regulador de 2º estágio incluído no ponto.'; } });
    if (p === '280 mmca' && n.altaPressao) add('erro', 'Equipamento de alta em rede de baixa', `${nome} é de alta pressão (1,5 kgf/cm²) mas a rede aqui é 280 mmca.`, { tipo: 'node', id });
    if (vz > 100) add('atencao', 'Vazão do equipamento muito alta', `${nome} está com ${fmt(vz)} kg/h. Equipamento comum fica entre 0,4 e 30 kg/h: confira se o valor não é kcal/h, kW ou m³/h.`, { tipo: 'node', id });
    // regulador do ponto: o da cadeia (montado à mão) ou o automático
    const regCad = (n.cadeia || []).find((x) => x.forma === 'regulador' || /REGULADOR/i.test(descOf(x.cod) || x.desc || ''));
    const rg = regCad ? regCad.cod : regulaPonto(n, p);
    if (rg) {
      const cap = capReg(rg);
      const nv = REG_PONTO.find(([v]) => v >= vz);
      if (cap && cap < vz) {
        if (nv) add('erro', 'Regulador do ponto pequeno para o equipamento', `${rg} (${fmt(cap, 1)} kg/h) não atende ${nome} (${fmt(vz)} kg/h).`, { tipo: 'node', id }, null, { rotulo: `Autorizar: trocar por ${nv[1]} (${nv[0]} kg/h)`, aplicar: (m) => { const nn = m.nodes[id]; const c = (nn.cadeia || []).find((x) => x.cod === rg); if (c) { c.cod = nv[1]; if ('desc' in c) c.desc = descOf(nv[1]); } else nn.regPonto = nv[1]; return `${rg} (${fmt(cap, 1)} kg/h) não atendia ${fmt(vz)} kg/h: troquei pelo ${nv[1]} (${nv[0]} kg/h).`; } });
        else add('erro', 'Nenhum regulador de ponto atende esta vazão', `${nome} pede ${fmt(vz)} kg/h e o maior regulador de 2º estágio do catálogo é de ${REG_PONTO.at(-1)[0]} kg/h. Confira a vazão; se estiver certa, precisa de regulagem industrial definida pela engenharia.`, { tipo: 'node', id });
      } else if (!cap && regCad && vz > 0 && !nv) add('erro', 'Nenhum regulador de ponto atende esta vazão', `${nome} pede ${fmt(vz)} kg/h, acima do maior regulador de 2º estágio do catálogo (${REG_PONTO.at(-1)[0]} kg/h). Confira a vazão ou consulte a engenharia.`, { tipo: 'node', id });
    }
    if (!(n.flex ?? !!n.aparelho)) add('atencao', 'Equipamento sem flexível', `${nome} está sem flexível/ligação ao aparelho. Confirme como o aparelho será ligado.`, { tipo: 'node', id });
  }

  // 5. medidores (20% a 80% da capacidade)
  const MI = infoMedidores(model, dados);
  for (const [id, mi] of Object.entries(MI)) {
    const max = MEDIDORES.find((m) => m[2] === mi.medidor)?.[1];
    if (!max) continue;
    const pct = (mi.m3h / max) * 100;
    const autoOk = mi.auto && mi.auto[2] !== mi.medidor && mi.m3h <= mi.auto[1] * 0.8;
    const fixMed = autoOk ? { rotulo: `Autorizar: trocar por ${mi.auto[0]} (${mi.auto[2]})`, aplicar: (m) => { delete m.nodes[id].medCod; return `Medidor ${mi.medidor} trabalhava a ${Math.round(pct)}%: troquei pelo ${mi.auto[0]} (${mi.auto[2]}).`; } } : null;
    if (pct > 80) add('erro', 'Medidor subdimensionado', `Vazão ${fmt(mi.m3h)} m³/h (${fmt(mi.kgh)} kg/h ÷ ${String(KG_M3).replace('.', ',')}) = ${Math.round(pct)}% do medidor. Use um medidor maior (ideal até 80%).`, { tipo: 'node', id }, null, fixMed);
    else if (mi.m3h > 0 && pct < 20) add('atencao', 'Medidor superdimensionado', `O medidor trabalha a só ${Math.round(pct)}% da capacidade (ideal entre 20% e 80%).`, { tipo: 'node', id });
    if (mi.pIn && mi.pIn !== '280 mmca' && !mi.reg) add('erro', 'Medidor sem regulador', `Chega ${mi.pIn} no quadro de medição e não há regulador antes do medidor.`, { tipo: 'node', id });
  }

  // 5a. peça de transição sem código no catálogo
  for (const l of (lista?.linhas || [])) if (l && !l.cod && /sem código/i.test(l.desc || '') && /multicamada|cobre|transi|conector|cotovelo/i.test(l.desc)) add('erro', 'Peça de transição sem código', `${l.desc}. Essa combinação de tubos não tem peça pronta no catálogo: troque a conexão no ponto ou use outro material.`, null);

  // 5b. vazão digitada que não é número
  for (const [id, n] of Object.entries(nodes)) if (n.tipo === 'ponto' && n.vazao != null && String(n.vazao).trim() !== '' && !(Number(String(n.vazao).replace(',', '.')) > 0)) add('erro', 'Vazão inválida', `A vazão "${n.vazao}" não é um número em kg/h. Sem ela o cálculo do tubo não considera este equipamento.`, { tipo: 'node', id });

  // 6. dimensionamento (perda de carga e velocidade)
  try {
    const pc = perdaCarga(model, dados);
    const dim = (pc.pior > pc.limite || pc.trechos.some((t) => t.vel > 20)) ? dimensionar(model, dados) : null;
    if (dim && dim.calculado && !dim.atende && !dim.mudancas.length && !segs.some((x) => x.dForcado)) add('erro', 'Nem o maior tubo atende esta vazão', `Mesmo com a maior bitola disponível a perda fica em ${fmt(dim.depois, 3)} kPa (limite ${fmt(dim.limite, 2)} kPa). Confira as vazões; se estiverem certas, leve a rede em média pressão (1,5 kgf/cm²) com regulador no ponto, ou use tubo de aço/cobre de bitola maior.`, null, 'consumo');
    const forc = segs.filter((x) => x.dForcado);
    if (forc.length && (pc.pior > pc.limite || pc.trechos.some((t) => t.vel > 20))) {
      let pede = null; try { const m2 = { ...model, segs: Object.fromEntries(Object.entries(model.segs).map(([k, x]) => [k, { ...x, dForcado: false }])) }; pede = dimensionar(m2, dados); } catch { /* */ }
      for (const x of forc) { const mm = pede?.mudancas.find((q) => q.id === x.id); if (mm && mm.sobe) add('atencao', 'Bitola fixada abaixo do cálculo', `Você fixou ${x.d} mm neste trecho; o cálculo pede ${mm.para} mm. Pode faltar pressão ou vazão no equipamento.`, { tipo: 'seg', id: x.id }, null, { rotulo: `Deixar o sistema usar ${mm.para} mm`, aplicar: (m) => { const sg = m.segs[x.id]; delete sg.dForcado; return 'Trecho voltou para o automático.'; } }); }
    }
    const un = (v) => (/^\d+$/.test(String(v)) ? ' mm' : '');
    const fixDim = dim?.mudancas.length ? { rotulo: `Autorizar: ${[...new Set(dim.mudancas.map((x) => `${x.de} → ${x.para}${un(x.para)}`))].join(', ')} (${dim.mudancas.length} trecho${dim.mudancas.length > 1 ? 's' : ''})`, aplicar: (m) => { aplicarDimensionamento(m, dim.mudancas); return dim.mudancas.map((x) => `trecho ${x.n || ''}: ${x.de} → ${x.para}`).join(' · '); } } : null;
    if (pc.trechos.length && pc.pior > pc.limite) {
      const piores = pc.trechos.filter((t) => !t.ok);
      add(segs.some((x) => x.dForcado) && !dim?.mudancas.length ? 'atencao' : 'erro', 'Perda de carga acima do limite', `No ponto mais distante a perda é ${fmt(pc.pior, 3)} kPa (limite ${fmt(pc.limite, 2)} kPa — ${pc.media ? '30% na rede primária' : '10% na rede de baixa'}). Aumente o diâmetro ${piores.length ? `dos trechos ${piores.map((t) => t.n).join(', ')}` : 'do tronco principal'}.`, piores[0] ? { tipo: 'seg', id: piores[0].s.id } : dim?.mudancas[0] ? { tipo: 'seg', id: dim.mudancas[0].id } : null, 'consumo', fixDim);
    }
    for (const t of pc.trechos) if (t.vel > 20) { const mm = dim?.mudancas.find((x) => x.id === t.s.id); const fixV = mm ? fixDim : null; add(t.s.dForcado ? 'atencao' : 'erro', 'Velocidade do gás acima de 20 m/s', `Trecho ${t.n}: passam ${fmt(t.kgh)} kg/h no tubo de ${t.d}${/^\d+$/.test(String(t.d)) ? ' mm' : ''} e o gás corre a ${fmt(t.vel, 1)} m/s (máx. 20 m/s pela norma: barulho, desgaste e perda de pressão).${mm ? ` O cálculo pede ${mm.para}${/^\d+$/.test(String(mm.para)) ? ' mm' : ''}.` : ' Aumente o diâmetro.'}${mm && dim && !dim.atende ? ' Atenção: mesmo depois de autorizar, a rede ainda não atende; confira a vazão ou divida a rede.' : ''}`, { tipo: 'seg', id: t.s.id }, null, fixV); }
  } catch { /* sem rede calculável */ }

  // 7. central x consumo
  try {
    const { somaKgh: somaTotal } = linhasConsumo(model, dados);
    for (const c of centrais) {
      const somaKgh = consumoCentral(model, c, somaTotal); // cada central atende a sua rede
      const tq = c.tanque === 'P190' ? 'B190' : c.tanque === 'P100' ? 'B100' : c.tanque;
      const peq = ['B100', 'B190', 'P13', 'P45'].includes(tq);
      const vapK = peq ? 0 : (c.vap || 0) * (c.vapCap || 0); // B100/B190 não levam vaporizador
      const cap = (VAP[tq] || 0) * (c.qtd || 1) + vapK;
      if (c.local === 'enterrado' || c.local === 'aterrado') add('atencao', `Tanque ${c.local} — confira no local`, 'Recobrimento mín. 0,30 m sem pedras, proteção anticorrosiva, afastamentos medidos da válvula de segurança/enchimento/nível (3 m de divisas e edificações até 8 m³), área com estacas e correntes, ancoragem se o lençol for alto. A vaporização de tanque enterrado é menor no frio: confirme a capacidade com a engenharia.', { tipo: 'central', id: c.id });
      if (somaKgh > 0 && cap < somaKgh) {
        const max = peq ? 16 : 10, q = VAP[tq] ? Math.ceil((somaKgh - vapK) / VAP[tq]) : 0;
        const cabe = q > 0 && q <= max;
        add('erro', 'Central não atende o consumo', `${c.qtd || 1} × ${tq} vaporiza ${fmt(cap, 1)} kg/h e os equipamentos somam ${fmt(somaKgh)} kg/h.${cabe ? ` Com ${q} × ${tq} atende.` : ` Nem com ${max} × ${tq} atende: use tanque maior ou vaporizador.`}`, { tipo: 'central', id: c.id }, 'consumo', cabe ? { rotulo: `Autorizar: ${q} × ${tq}`, aplicar: (m) => { m.centrais[c.id].qtd = q; return `Central passou para ${q} × ${tq} (vaporiza ${fmt(q * VAP[tq] + vapK, 1)} kg/h).`; } } : null);
      }
    }
    if (!centrais.length && somaTotal > 0) add('dica', 'Central não desenhada', 'Se a instalação inclui central nova, insira pelo botão Central — a aba Consumo sugere o tamanho.');
  } catch { /* ignora */ }

  // 8. trechos enterrados
  for (const s of segs) if (s.oculto && !s.existente && famDe(s, dados) === 'multicamada') add('atencao', 'Multicamada enterrada', 'Trecho marcado como enterrado em multicamada: a NBR 15526 só admite PE enterrado externo à edificação. Confirme o material ou a proteção (tubo luva).', { tipo: 'seg', id: s.id });

  // 9. estoque
  const semEst = (lista?.linhas || []).filter((l) => l.estoque === 0 || l.est === 0).length;
  if (semEst) add('dica', 'Peças sem estoque', `${semEst} peça(s) da lista estão com saldo 0 no almoxarifado — veja a aba Peças.`, null, 'pecas');

  // 10. avisos do motor que ainda não foram cobertos
  for (const a of lista?.avisos || []) if (/não achei o conector|Cruzeta|conferir/i.test(a)) add('atencao', 'Conferir montagem', a);
  return R;
}

// passos do assistente (o que falta para o isométrico ficar completo)
export function passosAssistente(model, dados, revisao) {
  const segs = Object.values(model.segs || {}), nodes = Object.values(model.nodes || {});
  const temErro = (re) => revisao.some((r) => r.nivel === 'erro' && re.test(r.titulo));
  return [
    { id: 'dados', titulo: 'Dados do cliente', ok: !!(dados.cliente && dados.codigo), dica: 'Cliente, código e endereço na aba Projeto.', aba: 'dados' },
    { id: 'partida', titulo: 'Ponto de partida (central ou rede existente)', ok: Object.keys(model.centrais || {}).length > 0 || nodes.some((n) => n.tipo === 'inicio' || n.tipo === 'interliga') || segs.some((s) => s.existente), dica: 'Insira a central pelo botão "Central", ou desenhe um trecho de rede existente (verde) de onde a rede nova sai.' },
    { id: 'rede', titulo: 'Desenhar a rede', ok: segs.filter((s) => !s.existente).length > 0, dica: 'Arraste a partir da ponta para criar cada trecho e digite a medida real.' },
    { id: 'pontos', titulo: 'Pontos de consumo com equipamento', ok: nodes.some((n) => n.tipo === 'ponto' && n.aparelho), dica: 'No fim de cada trecho, "Adicionar no fim do trecho" → escolha o equipamento e confirme a montagem.' },
    { id: 'acab', titulo: 'Nenhuma ponta aberta', ok: !temErro(/Ponta de tubo/), dica: 'Toda ponta precisa de ponto, válvula ou tampão.' },
    { id: 'pressao', titulo: 'Pressões e reguladores corretos', ok: !temErro(/press|Regulador|Medidor/i), dica: 'Equipamento de baixa em rede de 1,5 kgf/cm² precisa de regulador de 2º estágio.' },
    { id: 'dim', titulo: 'Diâmetros dimensionados', ok: !temErro(/Perda de carga|Velocidade|Central não atende/), dica: 'A aba Consumo calcula a perda de carga por trecho.' },
    { id: 'pecas', titulo: 'Peças coerentes (material e diâmetro)', ok: !temErro(/Conexão|Diâmetro/), dica: 'Conexões trocadas precisam ser do mesmo material e diâmetro do tubo.' },
  ];
}
