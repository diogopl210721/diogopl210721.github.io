import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// IA do Gerador de Isométricos Consigaz. Respostas estruturadas: ferramenta "responder" (auto) com fallback para JSON em texto.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const MODELO = Deno.env.get('ISO_IA_MODELO') || 'claude-sonnet-5-5';

const BASE = `Você é um projetista/engenheiro sênior de instalações de GLP da Consigaz (Paraná, Brasil), especialista nas normas ABNT NBR 15526, NBR 15358, NBR 13523 (centrais de GLP), NBR 14024 (abastecimento a granel) e NPT 28. Você é tutor e parceiro do consultor de campo, que pode ser leigo: corrige, sugere, busca todas as soluções possíveis e pergunta quando não tem certeza.
- GLP: densidade relativa 1,8; PCI 24.000 kcal/m³; Paraná: 1 m³ de GLP vapor = 2,314 kg.
- Pressões Consigaz: 3,0 kgf/cm² do recipiente ao 1º estágio (dentro da central); 1,5 kgf/cm² rede primária; 280 mmca após o 2º estágio.
- Perda de carga máx.: 10% no trecho do regulador; 30% rede primária (15526) ou 20% (15358). Velocidade máx. 20 m/s.
- Reguladores 2º estágio: PI2661 2 kg/h, PI9517 Clesse Expert 4 kg/h, PI2630 5 kg/h, PI2520 FH2002 10 kg/h, PI2650 12 kg/h, PI2550 15 kg/h, PI2560 30 kg/h. Medidor LAO G0,6 0,8 m³/h; G1,6 2,0; G2,5 3,2; G4 4,8; G6 8; G10 13 (20–80%).
- Vazões (kg/h): fogão residencial/cooktop 0,6; fogão industrial 0,4/boca simples, 0,6 dupla; chapa 0,6; broiler 0,6; fritadeira 1,2; forno 1,5; aquecedor 20 L 1,5; polenteira 0,4. Vaporização: B190 4 kg/h.
AFASTAMENTOS (AF33/AF34.TT.NPT 28, NBR 13523), do abrigo no plano horizontal: 3,0 m janela, porta, ar-condicionado, ventilação, entrada de garagem, iluminação comum, para-raios, ponto elétrico (tomada, caixa, câmera, totem energizado), veículos, materiais combustíveis; 6,0 m inflamáveis e chama aberta; 1,5 m ralos/bueiros/caixas de gordura e caminhão; 1,0 m aberturas inferiores; passeio 3,0 (1,5 com parede); entre centrais 7,5. Rede elétrica: ≤0,6 kV 1,8; 0,6–23 kV 3,0; >23 kV 7,5. Parede TRRF 2h permite somar A+B (exceto rede elétrica, H2, O2). Iluminação à prova de explosão pode ficar perto. Mangueira nunca por dentro de edificação. Abrigos padrão (externo): B190 1T 1,50 · 2T 2,30 · 3T 3,30 · 4T 4,30 × 1,25 m; B100 1T 0,90 · 2T 1,50 · 3T 2,10 · 4T 2,70 × 0,85 m. Vaporização B100 2,5 kg/h, B190 4 kg/h por recipiente.
Responda em português do Brasil. Sem solução no ponto, plano B é outro local.`;

const S = (props: Record<string, unknown>, req: string[]) => ({ type: 'object', properties: props, required: req });
const str = { type: 'string' }, numN = { type: ['number', 'null'] };
const ESQ: Record<string, unknown> = {
  revisar: S({ resumo: str, itens: { type: 'array', items: S({ nivel: { type: 'string', enum: ['erro', 'atencao', 'dica'] }, titulo: str, texto: str, sugestao: str, alvo_id: str }, ['nivel', 'titulo', 'texto']) } }, ['resumo', 'itens']),
  foto: S({ pecas: { type: 'array', items: S({ id: str, direcao: str, comprimento_m: numN }, ['id', 'direcao']) }, pontos: { type: 'array', items: S({ traco: str, aparelho: str }, ['traco', 'aparelho']) }, observacoes: str }, ['pecas']),
  montar: S({ resumo: str, trechos: { type: 'array', items: S({ id: str, direcao: str, comprimento_m: numN }, ['id', 'direcao']) }, pontos: { type: 'array', items: S({ traco: str, aparelho: str }, ['traco', 'aparelho']) }, perguntas: { type: 'array', items: S({ pergunta: str, opcoes: { type: 'array', items: str }, trecho: str }, ['pergunta']) } }, ['resumo', 'trechos']),
  local_detectar: S({ objetos: { type: 'array', items: S({ tipo: str, rotulo: str, caixa: { type: 'array', items: { type: 'number' } }, chao: { type: 'array', items: { type: 'number' } } }, ['tipo', 'rotulo', 'chao']) }, observacoes: str, perguntas: { type: 'array', items: str } }, ['objetos']),
  local_medir: S({ horizonte: S({ y_esq: { type: 'number' }, y_dir: { type: 'number' } }, ['y_esq', 'y_dir']), referencias: { type: 'array', items: S({ tipo: str, rotulo: str, altura_m: numN, base: { type: 'array', items: { type: 'number' } }, topo: { type: 'array', items: { type: 'number' } }, caixa: { type: 'array', items: { type: 'number' } } }, ['tipo', 'rotulo', 'base', 'topo']) }, objetos: { type: 'array', items: S({ tipo: str, rotulo: str, caixa: { type: 'array', items: { type: 'number' } }, chao: { type: 'array', items: { type: 'number' } } }, ['tipo', 'rotulo', 'chao']) }, observacoes: str, perguntas: { type: 'array', items: str } }, ['horizonte', 'referencias', 'objetos']),
  croqui_foto: S({ largura_m: { type: 'number' }, profundidade_m: { type: 'number' }, itens: { type: 'array', items: S({ tipo: { type: 'string', enum: ['edif', 'piso', 'rua', 'divisa', 'muro', 'tubo', 'mangueira', 'cota', 'texto', 'central', 'bobtail', 'janela', 'porta', 'portao', 'eletrico', 'ralo', 'caixa_agua', 'pilar', 'arvore'] }, nome: str, textura: str, x: numN, y: numN, w: numN, h: numN, rot: numN, pts: { type: 'array', items: { type: 'array', items: { type: 'number' } } }, valor_m: numN }, ['tipo']) }, observacoes: str }, ['itens']),
  croqui_obs: S({ texto: str }, ['texto']),
  local_parecer: S({ resultado: { type: 'string', enum: ['possivel', 'ajuste', 'nao'] }, resumo: str, solucoes: { type: 'array', items: str }, alertas: { type: 'array', items: str }, perguntas: { type: 'array', items: str } }, ['resultado', 'resumo']),
};

function extrairJSON(t: string) {
  const s = (t || '').replace(/```json|```/g, '');
  const i = s.indexOf('{'), f = s.lastIndexOf('}');
  if (i < 0 || f <= i) return null;
  try { return JSON.parse(s.slice(i, f + 1)); } catch { return null; }
}

async function chamar(acao: string, content: unknown[], maxTokens: number, comFerramenta: boolean) {
  const key = Deno.env.get('ANTHROPIC_API_KEY');
  if (!key) throw new Error('A chave da IA (ANTHROPIC_API_KEY) ainda não foi configurada no servidor.');
  const regra = comFerramenta ? 'responda SOMENTE chamando a ferramenta "responder".' : 'responda SOMENTE com um objeto JSON válido, sem nenhum texto antes ou depois.';
  const corpo: Record<string, unknown> = { model: MODELO, max_tokens: maxTokens, thinking: { type: 'disabled' }, system: `${BASE}\n\nSeja objetivo e direto (frases curtas).\nFORMATO OBRIGATÓRIO: ${regra} Esquema JSON: ${JSON.stringify(ESQ[acao])}`, messages: [{ role: 'user', content }] };
  if (comFerramenta) { corpo.tools = [{ name: 'responder', description: 'Devolve a resposta estruturada (uso obrigatório)', input_schema: ESQ[acao] }]; corpo.tool_choice = { type: 'tool', name: 'responder' }; }
  const enviar = () => fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
  let r = await enviar(); let j = await r.json();
  if (!r.ok && r.status === 400) {
    // modelo não aceita "thinking disabled" ou tool forçada: tenta no modo padrão com mais tokens
    console.error('400, tentando sem thinking', JSON.stringify(j).slice(0, 300));
    delete corpo.thinking; corpo.max_tokens = Math.max(maxTokens * 3, 12000);
    if (comFerramenta) corpo.tool_choice = { type: 'auto' };
    r = await enviar(); j = await r.json();
  }
  if (!r.ok) { console.error('anthropic', r.status, JSON.stringify(j).slice(0, 500)); throw new Error(j?.error?.message || 'Falha na IA'); }
  const tu = (j.content || []).find((c: { type: string }) => c.type === 'tool_use');
  if (tu?.input && typeof tu.input === 'object') return tu.input;
  const txt = (j.content || []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('\n');
  const js = extrairJSON(txt);
  if (js) return js;
  console.error('sem json', comFerramenta, j.stop_reason, txt.slice(0, 600));
  if (j.stop_reason === 'max_tokens') throw new Error('MAXTOK');
  return null;
}

async function claude(acao: string, content: unknown[], maxTokens = 6000) {
  let out = null;
  try { out = await chamar(acao, content, maxTokens, true); } catch (e) { console.error('com ferramenta falhou', String(e)); }
  if (!out) out = await chamar(acao, content, maxTokens * 2, false).catch(() => null);
  if (!out) throw new Error('A IA demorou ou não devolveu a resposta no formato esperado. Tente de novo.');
  return out;
}

const DIRECOES = 'Convenção: "dir" (direita, ao longo da parede principal), "esq", "tras" (para o fundo), "frente" (em direção ao observador), "sobe", "desce". Use a perspectiva. Comprimento não informado: estime (porta ≈ 2,10 m de altura e 0,80 m de largura, bancada ≈ 0,90 m). Chaves de equipamento: fogao, fogao_ind, cooktop, chapa, broiler, fritadeira, polenteira, forno, aquecedor.';
const img = (b64: string) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const resp = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
  try {
    const body = await req.json();
    const a = body.acao;
    if (a === 'revisar') return resp(await claude(a, [{ type: 'text', text: `Revise este isométrico como se fosse liberar para a obra: peças faltando, material ou diâmetro errado, regulador/medidor mal dimensionado, pressões incoerentes, diâmetros pequenos, pontas abertas, esquecimentos de iniciante. Não repita achados_regras sem acrescentar algo. No máximo 12 itens, cada texto com até 2 frases.\nachados_regras: ${JSON.stringify(body.achados_regras || [])}\nprojeto: ${JSON.stringify(body.projeto).slice(0, 60000)}` }]));
    if (a === 'foto') return resp(await claude(a, [img(body.imagem), { type: 'text', text: `Foto com riscos coloridos indicando o caminho da tubulação; trechos numerados (1.1, 1.2...). ${DIRECOES}\nPalpites: ${JSON.stringify(body.pecas || [])}` }], 2500));
    if (a === 'montar') {
      const content: unknown[] = [];
      (body.imagens || []).slice(0, 8).forEach((b64: string, i: number) => { content.push({ type: 'text', text: `FOTO ${i + 1}` }); content.push(img(b64)); });
      content.push({ type: 'text', text: `Fotos do levantamento de uma instalação de gás, na ordem do caminho do gás. Riscos = tubo (id "foto-traço.trecho", ex.: 2-1.3), 🔥 = ponto de consumo, círculo preto com letra = passagem por parede (mesma letra em duas fotos = mesmo furo), etiquetas amarelas = observações. ${DIRECOES}\nMonte o caminho completo, confira direções, estime comprimentos que faltam, identifique equipamentos e faça 2 a 6 perguntas objetivas ao consultor (para direção use opções Direita, Esquerda, Frente, Fundo, Sobe, Desce e informe o trecho).\nLevantamento: ${JSON.stringify(body.levantamento || []).slice(0, 30000)}` });
      return resp(await claude(a, content, 4000));
    }
    if (a === 'local_detectar') return resp(await claude(a, [img(body.imagem), { type: 'text', text: `Foto do local onde o consultor quer instalar uma central de GLP (${body.central || '1×B190 em abrigo'}).${body.ar ? ' A central aparece na foto como MODELO 3D VIRTUAL (realidade aumentada) em tamanho real: abrigo com tanques brancos Consigaz, anéis coloridos no piso (zonas de 1,5 m e 3,0 m) e um tapete com 4 marcadores azuis na frente. NÃO liste esses elementos virtuais como objetos; use-os como referência de escala e posição da central.' : ''} Quadrilátero de calibração no piso (frações 0-1 da imagem): ${JSON.stringify(body.calib)}; medidas reais ${JSON.stringify(body.medidas)} m.\nIdentifique TODOS os elementos visíveis que importam para os afastamentos: janelas, portas, grelhas/ventilação, ar-condicionado, garagem, iluminação, para-raios, pontos elétricos (tomada, interruptor, caixa, câmera, totem/painel energizado), pista/estacionamento de veículos, materiais combustíveis (lixeira, madeira, papelão), inflamáveis, chama aberta, ralos/bueiros/caixas de gordura, aberturas inferiores.\nTipos permitidos (use a CHAVE): ${JSON.stringify(body.tipos)}.\nPara cada um: tipo (chave), rotulo curto, caixa [x0,y0,x1,y1] em frações 0-1, chao [x,y] em frações = ponto do PISO diretamente abaixo do elemento (item na parede: pé da parede logo abaixo; pista: borda da pista mais próxima da área calibrada). Inclua observacoes e 2-5 perguntas sobre o que a foto não mostra.` }], 4000));
    if (a === 'local_medir') return resp(await claude(a, [img(body.imagem), { type: 'text', text: `Foto comum do local onde o consultor quer instalar uma central de GLP (${body.central || 'central'}). Você é o engenheiro que vai MEDIR a cena só pela foto. Todas as coordenadas em frações 0-1 da imagem (x da esquerda, y de cima).
1) HORIZONTE: a linha do horizonte da câmera (altura dos olhos de quem fotografou), onde se encontram as linhas horizontais paralelas ao chão que vão para o fundo (rodapés, juntas de piso, beirais, fiadas de tijolo em perspectiva). Dê y_esq (na borda esquerda) e y_dir (na borda direita). Em foto tirada de pé costuma passar perto da altura da maçaneta/peitoril das janelas no fundo.
2) REFERÊNCIAS (réguas) de altura conhecida apoiadas no chão, da mais confiável para a menos: porta (altura padrão 2,10 m do piso ao topo do vão), portão, muro, janela (altura da peça), extintor, fiada de bloco, pessoa em pé. Tipos permitidos: ${JSON.stringify(body.reguas)}. Para cada uma: tipo (chave), rotulo curto (ex.: "porta de vidro"), altura_m só se der para saber que NÃO é a padrão (senão null), base = ponto no CHÃO exatamente abaixo (pé do batente), topo = ponto do topo diretamente acima da base, caixa [x0,y0,x1,y1]. Dê de 1 a 4 referências; base e topo precisam estar na MESMA vertical.
3) OBJETOS que importam para os afastamentos: janelas, portas, ventilação/grelhas, ar-condicionado, garagem, iluminação, para-raios, pontos elétricos (tomada, caixa, câmera, totem/painel energizado, bebedouro elétrico), veículos/pista, materiais combustíveis (lixeira, madeira, papelão), inflamáveis, chama aberta, ralos/bueiros/caixas de gordura, aberturas inferiores. Tipos (use a CHAVE): ${JSON.stringify(body.tipos)}. Para cada: tipo, rotulo curto, caixa, chao = ponto do PISO diretamente abaixo do elemento (item na parede: pé da parede logo abaixo dele).
4) observacoes curtas (2-4 frases) e 2-5 perguntas sobre o que a foto não mostra.` }], 4000));
    if (a === 'croqui_foto') return resp(await claude(a, [img(body.imagem), { type: 'text', text: `Foto de um CROQUI (planta vista de cima) desenhado à mão ou no computador por um vendedor de GLP: terreno, ruas, calçadas, divisas de propriedade, edificações (retângulos com nome), pisos (grama, paver, concreto), central de gás, bobtail (caminhão), mangueira de abastecimento, cotas em metros, setas e textos.
Transforme em itens EDITÁVEIS em METROS, origem (0,0) no canto superior esquerdo do terreno, x para a direita e y para baixo (como na imagem). Use as cotas escritas para acertar a escala; sem cota, estime (rua ≈ 7 m de largura, bobtail ≈ 9 × 2,5 m, central 1×B190 ≈ 1,5 × 1,25 m, 2×B190 ≈ 2,3 × 1,25 m, porta ≈ 0,9 m).
- edif/piso/central: x,y = CENTRO, w = largura (eixo x), h = profundidade (eixo y), rot em graus. Piso: textura grama|paver|concreto|asfalto|terra.
- rua/divisa/muro/tubo/mangueira: pts = lista de pontos [x,y] (rua pelo eixo do meio).
- cota: pts com 2 pontos e valor_m escrito.
- texto: x,y e nome = o texto.
- bobtail/janela/porta/portao/eletrico/ralo/caixa_agua/pilar/arvore: x,y = centro, rot.
Traga TODOS os elementos legíveis com o nome escrito. Em observacoes, copie o texto de objetivo/observações se houver.${body.dica ? ' Dica do consultor: ' + body.dica : ''}` }], 6000));
    if (a === 'croqui_obs') return resp(await claude(a, [{ type: 'text', text: `Escreva o campo OBSERVAÇÕES de um croqui Consigaz no estilo dos croquis da empresa: "Objetivo: ..." (1-3 frases claras sobre o motivo: nova instalação, ampliação da tancagem, redimensionamento, mudança de endereço etc.) e "Serão instalados: ..." (quantidades no formato 01 un. B190 + 02 Vaporizador 150 kg/h + 01 Filtro). Se houver, acrescente uma linha curta sobre abastecimento (bobtail/mangueira) e sobre afastamentos. Sem inventar dados que não estão abaixo. Texto corrido em português, sem markdown.\nDADOS: ${JSON.stringify(body.dados || {})}` }], 1500));
    if (a === 'local_parecer') return resp(await claude(a, [{ type: 'text', text: `Engenheiro virtual: avalie o local da central com PENTE FINO. Para cada afastamento não atendido, busque todas as soluções aceitas (mover/girar, parede TRRF 2h com soma A+B quando aplicável, retirar/realocar o item, iluminação à prova de explosão, proteção contra veículos com engenheiro). Dê o resultado (possivel, ajuste, nao = buscar outro local), riscos que o consultor pode não ter visto, o que conferir com trena, acesso do caminhão e trajeto da mangueira.\nCentral: ${JSON.stringify(body.central)}; consumo: ${body.consumoKgh} kg/h.\nVerificações: ${JSON.stringify(body.verificacoes)}\nRespostas do consultor: ${JSON.stringify(body.checklist)}\nSoluções das regras: ${JSON.stringify(body.solucoes_regras).slice(0, 12000)}\nObservações das fotos: ${JSON.stringify(body.observacoes_fotos)}` }], 3000));
    return resp({ erro: 'ação desconhecida' }, 400);
  } catch (e) {
    return resp({ erro: String((e as Error).message || e) }, 200);
  }
});
