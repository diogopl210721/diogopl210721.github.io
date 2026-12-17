# Gerador de Isométricos — DDS Inovação

App em React + Supabase que gera o isométrico de instalação de gás na folha A.INS.004 V3 da Consigaz.

## Publicar em ddsinovacao.com.br/isometrico
O build gera um único arquivo: `dist/index.html`.
No repositório `diogopl210721.github.io`, crie a pasta `isometrico/` e coloque esse arquivo dentro como `index.html`.

    git clone https://github.com/diogopl210721/diogopl210721.github.io.git
    cd diogopl210721.github.io
    mkdir isometrico
    copy <caminho>\index.html isometrico\index.html
    git add isometrico
    git commit -m "Gerador de Isométricos"
    git push

## Desenvolver
    npm install
    npm run dev     (ou: npx vite)
    npx vite build  → dist/index.html

## Onde mexer
- src/rules.js — regras de conexão (qual código PI usar para tubo, cotovelo, tê, suporte, ponto de consumo) por família e diâmetro
- src/catalog.json — catálogo embutido (fallback offline). O catálogo oficial fica na tabela iso_pecas do Supabase.
- src/geometry.js — geometria isométrica e geração da lista de peças
- src/Sheet.jsx — desenho da folha padrão
- src/Editor.jsx — editor de desenho por toque

## Supabase (projeto arffptuclrrzuzdrcmuc)
- iso_projetos — projetos de cada consultor (RLS por usuário)
- iso_pecas — catálogo + saldo do almoxarifado (leitura pública, escrita só admins)
- iso_admins — quem pode atualizar o catálogo

## Publicação
- Código-fonte do Gerador de Isométricos (Vite + React). `npm install` e `npx vite build` geram `dist/index.html` (arquivo único), que é copiado para `/isometrico/index.html`.
- `supabase/functions/iso-ia/index.ts`: função de IA (verify_jwt ligado; usa o secret ANTHROPIC_API_KEY configurado no Supabase).
