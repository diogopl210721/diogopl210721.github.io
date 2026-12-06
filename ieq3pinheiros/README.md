# Diário de Culto · IEQ 3 Pinheiros

App (PWA) para registrar os cultos da IEQ 3 Pinheiros, publicado em
https://www.ddsinovacao.com.br/ieq3pinheiros/

## Como funciona
- **Login por celular e senha.** Fica conectado no aparelho por 90 dias (renovando a cada uso).
- **Primeiro acesso:** senha provisória `1234`; o app obriga a confirmar o celular duas vezes e criar a senha duas vezes.
- **Registrar culto** em 6 passos (culto, presença, equipe, finanças, especiais, revisão). Rascunho salvo no aparelho a cada toque; o botão voltar do celular volta um passo.
- **Autocompletar** com as pessoas cadastradas (vindas da planilha antiga), priorizando a função do campo.
- **Pessoas:** adicionar, editar e tirar da lista, sempre com confirmação. Tudo vai para o log do admin.
- **Financeiro:** a equipe lança os valores no cadastro e vê só os **nomes** dos dizimistas. Valores, totais e edição do financeiro são só do admin.
- **Admin:** atividade da equipe (quem fez o quê) e gestão de acessos (liberar, resetar para 1234, bloquear).

## Banco
Supabase compartilhado (`arffptuclrrzuzdrcmuc`), tabelas `dc_usuarios`, `dc_sessoes`, `dc_pessoas`,
`dc_cultos`, `dc_dizimos`, `dc_log`. As tabelas têm RLS sem políticas: a chave pública não lê nada
direto; tudo passa por funções `dc_*` que validam o token de sessão (migration `dc_diario_culto_schema`).
Os 303 cultos da planilha (jan/2024 a dez/2026) foram importados com `origem = 'planilha'`.

## Arquivos
- `index.html` — o app inteiro
- `config.js` — URL e chave pública do Supabase
- `manifest.json`, `logo.png` — instalação na tela inicial
