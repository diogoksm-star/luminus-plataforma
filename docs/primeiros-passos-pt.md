# Guia de entrada, operação e contribuição

Revisão documental: 16/12/2026. Fontes: `package.json`, `package-lock.json`, `.env.example`, `server/index.ts`, `server/config.ts`, `server/bootstrap.ts`, `server/core/app.ts`, `server/core/db.ts`, `server/modules/`, `server/services/`, `vite.config.ts`, `docker-compose.yml`, `compose.override.yaml`, `CONTRIBUTING.md` e `.github/workflows/ci.yml`. Comandos abaixo foram conferidos por leitura, **não executados**. Não há evidência nova de funcionamento local ou em produção.

## Escopo e primeira navegação

O sistema reúne CRM, gestão de projetos, comunicação e automações por conta/subconta. Uma instalação nova começa pela criação do administrador em `http://localhost:5173/app` no desenvolvimento. Use apenas nomes e contatos fictícios. Se já houver administrador no banco selecionado, o fluxo é login; não tente recriar ou sobrescrever esse usuário.

Na implantação interna, `/app/pm/operation` é a central de tarefas, com filtros de cliente e equipe; `/app/pm/projects` lista projetos e `/app/wiki` reúne documentação. Selecione a conta correta antes de criar registros. Um responsável operacional nominal não equivale necessariamente a um login real ou a notificações pessoais. Não criar acessos por inferência. Os registros históricos não devem virar tarefas atuais automaticamente.

Fluxo básico de CRM: cadastrar um contato fictício, registrar uma oportunidade no funil adequado, acompanhar estágio e atividades e conferir permissões da subconta. Fluxo de projeto: capturar demanda, confirmar responsável e prazo, acompanhar situação e fila, registrar decisões na Wiki e concluir com evidência. Integrações e automações exigem configuração separada; a presença de telas não comprova conexão ativa. A instalação não substitui CRMs externos existentes por si só.

## Requisitos e instalação isolada

Node.js **>=22.13** conforme `engines.node`, npm, Git e espaço para dependências, SQLite, uploads e saídas de build. Não foi aferido um mínimo de RAM/disco. `node:sqlite` é utilizado diretamente. Docker/Compose só é necessário para o caminho de contêiner; Android é projeto separado, documentado em [android/README.md](../android/README.md). Ferramentas multimídia e Office são opcionais e têm requisitos próprios.

Obtenha uma cópia autorizada e revisada do repositório da aplicação. Não copie a raiz privada da implantação. Todos os comandos npm abaixo partem da pasta que contém `package.json` (neste workspace, `app/`). Não usar o ambiente de produção como ambiente de aprendizado.

```powershell
node --version
npm --version
npm ci
```

`npm ci` utiliza `package-lock.json`, instala dependências e pode executar scripts de instalação de pacotes. Não foi executado nesta revisão. Não há necessidade de instalar um servidor SQLite separado.

## Ambiente e segredos

O [exemplo local](exemplos/local.env.example) é uma referência segura; o [exemplo completo](../.env.example) cobre opções avançadas. Nenhum deve ser preenchido e versionado com credenciais reais.

Os scripts atuais `dev`, `dev:api` e `start` não usam dotenv nem `--env-file`; `server/index.ts` recebe `process.env`. Copiar um arquivo para `.env` **não basta** para os scripts npm. No PowerShell, em uma cópia nova, configure a sessão explicitamente:

```powershell
$env:PGHL_BASE_URL = 'http://localhost:4700'
$env:PGHL_HOST = '127.0.0.1'
$env:PGHL_PORT = '4700'
$env:PGHL_DATA_DIR = './data-onboarding'
$env:PGHL_TIMEZONE = 'America/Sao_Paulo'
$env:PGHL_COMPANY_NAME = 'Empresa Exemplo'
$env:PGHL_TICK_MS = '0'
npm run dev
```

Use uma sessão nova sem credenciais herdadas de produção. `PORT`, se definido, tem precedência sobre `PGHL_PORT`; verifique esse conflito antes de iniciar. O diretório de dados deve ser novo e exclusivo, nunca um banco ou volume da operação. O agendador desligado impede rotinas temporizadas nesse ambiente; não impede toda ação manual de envio. Não conectar provedores reais.

| Variável | Finalidade e cuidado |
| --- | --- |
| `PGHL_BASE_URL` | Origem para links e callbacks; local no exemplo. |
| `PGHL_HOST`, `PGHL_PORT`, `PORT` | Endereço de escuta e porta da API. |
| `PGHL_DATA_DIR` | SQLite, uploads, backups e material criptográfico. |
| `PGHL_WEB_DIR` | Padrão `./dist-web`, usado para arquivos compilados. |
| `PGHL_ADMIN_EMAIL`, `PGHL_ADMIN_PASSWORD` | Bootstrap inicial; vazios para configuração pelo navegador. Não copiar valores da operação. |
| `PGHL_SECRET`, `PGHL_DATA_KEY` | Proteção de sessões e credenciais; preservar junto aos dados em procedimentos autorizados. |
| `PGHL_BEHIND_PROXY`, `PGHL_PROXY_HOPS` | Confiança em proxy; não habilitar por tentativa para resolver erros locais. |
| `PGHL_TICK_MS` | Intervalo de rotinas; `0` desliga o agendador. |

Sem segredo fornecido, `loadConfig` cria e reutiliza `<data>/secret`. Alterar esse material pode invalidar sessões e tornar credenciais armazenadas ilegíveis. Rotação/restauração não fazem parte deste guia de entrada. Não reutilize as chaves da operação em exemplos.

## Execução e parada

`npm run dev` inicia API com watch em 4700 e Vite em 5173, usando concurrently. Abra `http://localhost:5173/app`. `npm run dev:api` e `npm run dev:web` iniciam cada parte separadamente; compartilhe a configuração de ambiente com o terminal da API. O proxy Vite aponta para `http://localhost:4700`; mudar só a porta da API deixa esse proxy inconsistente. Pare processos de desenvolvimento com Ctrl+C.

Para uma execução compilada, na mesma sessão configurada:

```powershell
npm run build
npm start
```

O build gera `dist-web/`, `dist-server/` e runtime de formulários; `start` executa `dist-server/server/index.js`. Abra `http://localhost:4700/app`. Esses comandos escrevem artefatos e o servidor escreve no diretório de dados. Nenhum foi executado aqui.

Docker é alternativa, documentada em [self-hosting.md](self-hosting.md). `docker-compose.yml` usa `env_file: .env`, publica por padrão em loopback e persiste `/data` no volume `gohigh-data`. O `compose.override.yaml` desta implantação troca a imagem e o Dockerfile para a variante local. O projeto Compose tem nome fixo `gohigh`: não iniciar outra cópia com o mesmo projeto/volume nem seguir instruções genéricas de atualização sem planejamento. Os atalhos da raiz controlam a implantação existente e não são instaladores neutros. Não excluir volumes, substituir `.env` ou rodar instaladores sobre essa operação. O caminho Docker não foi validado por execução.

## Arquitetura e pastas

| Caminho | Responsabilidade |
| --- | --- |
| `server/index.ts`, `config.ts`, `bootstrap.ts` | Entrada, ambiente e primeiro administrador. |
| `server/core/` | HTTP, aplicação, autenticação e wrapper SQLite. |
| `server/modules/index.ts`, `server/modules/` | Registro ordenado de módulos, rotas e migrations. |
| `server/services/` | Regras e serviços compartilhados; schemas complementares, como `pm-schema.ts`. |
| `web/src/` | React, páginas, navegação, estado e i18n. |
| `web/public/` | Arquivos servidos publicamente; revisar privacidade e marca antes de distribuir. |
| `scripts/` | Build, validações, geração, importação e manutenção; ler antes de executar. |
| `tests/` | Suítes Vitest; não executadas nesta entrega. |
| `docs/`, `docs-site/` | Documentação técnica e site de documentação. |
| `deploy/`, `integrations/`, `android/`, `bridge/` | Implantação e componentes opcionais; consultar documentos próprios. |
| `data/`, `dist-web/`, `dist-server/`, `node_modules/` | Dados ou artefatos locais; não são fontes para compartilhar. |

A raiz externa contém contexto de implantação e scripts operacionais fora do repositório da aplicação. Há dois históricos Git; revisar e selecionar arquivos em cada um separadamente. Mudanças já existentes no código não fazem parte desta documentação.

## Dados e migrations

O banco principal é `<PGHL_DATA_DIR>/pghl.db`. `Db` ativa WAL, foreign keys e busy timeout. `locations` representa contas/subcontas; `users` representa identidades. Contatos usam `location_id`, campos básicos, tags e dados personalizados em colunas JSON textuais; notas, tarefas e atividades possuem relações próprias. Oportunidades/funis têm módulos próprios. A gestão de projetos possui tabelas `pm_*`, incluindo projetos, tarefas e atribuições; não confundir com as tarefas simples do CRM. A fonte exata de cada relação é a migration do respectivo módulo e `server/services/pm-schema.ts`, não uma lista abreviada neste guia.

`createApp` aplica as migrations registradas antes de inicializar os módulos. Cada uma recebe o nome `<módulo>:<migration>`, registrado em `_migrations(name, applied_at)`. `Db.migrate` ignora nomes já aplicados e executa SQL e registro em transação. Não há script npm `migrate` separado em `package.json`. Iniciar a aplicação pode modificar schema e dados: não iniciar para uma inspeção somente leitura.

Para evoluir schema, acrescentar migration com nome novo, sem renomear nem reescrever migrations entregues. Conferir compatibilidade dos leitores e escritores, escopo por conta, índices, permissões e caminho de atualização. Exigir backup consistente e plano de restauração antes de aplicar em ambiente com dados. Não copiar um banco ativo isoladamente sem considerar WAL e as chaves; consulte [backups.md](backups.md). Não restaurar bancos privados como seed de onboarding.

## Integrações

O catálogo inclui e-mail/SMTP/IMAP, calendários Google/Microsoft, Meta/Ads, mensageria, pagamentos, IA, webhooks e conectores. Configuração pode vir da interface e de variáveis, dependendo do módulo. Credenciais e permissões pertencem à conta e ao provedor; cadastrar uma variável não comprova autorização ou conexão saudável. Consulte [connectors.md](connectors.md), [auth.md](auth.md), [mailbox-sync.md](mailbox-sync.md) e o documento da função específica.

No onboarding, manter integrações vazias e usar registros fictícios. Não disparar envios, sincronizações, importações, webhooks ou cobranças para testar a navegação. Serviços opcionais têm licenças e custos próprios; veja [NOTICE](../NOTICE). Não foi consultado estado ao vivo de provedores ou sistemas externos nesta revisão.

## Modificar com segurança

Leia as instruções da implantação e documentos da funcionalidade antes de editar. Separe alterações de código, configuração e conteúdo operacional. Preserve IDs, valores de campos, nomes preenchidos e modelos personalizados. A localização usa `scripts/luminus-localization.ts`, `web/src/i18n/legacy-pt.ts` e `web/src/i18n/metadata.ts`; arquivos marcados `// luminus-native-pt:` ficam fora da tradução de fontes públicas. Não substituir por tradução indiscriminada das respostas de API ou alteração posterior do DOM. Mensagens técnicas ainda podem aparecer em outros idiomas; a cobertura não é integral.

Não editar arquivos compilados como fonte. Conferir `git status` no repositório correto antes de selecionar alterações, sem incluir trabalho preexistente. Não versionar bancos, chaves, `.env`, backups, exports ou documentos privados de clientes. Veja [CONTRIBUTING.md](../CONTRIBUTING.md), [SECURITY.md](../SECURITY.md) e [CLA.md](../CLA.md); não assinar acordos em nome de terceiros.

## Validação existente

Na preparação local não foram executados testes, build, instaladores ou scripts de manutenção. A tabela documenta comandos reais e seus efeitos, sem declarar aprovação. Na etapa posterior, o responsável autorizou abrir o PR documental e executar o CI, inclusive os testes automáticos. Os resultados efetivos ficam registrados no PR; esta página não antecipa aprovação.

| Comando em `app/` | Verificação / efeito |
| --- | --- |
| `npm run docs:check` | Links, âncoras, páginas órfãs, variáveis e textos pendentes; lê Markdown rastreado pelo Git. |
| `npm run licenses` | Metadados do lockfile; sem `--notice`, não reescreve NOTICE. Não substitui análise de direitos. |
| `npm run oss:check` | Árvore rastreada, padrões de segredo, IPs e arquivos proibidos; não garante histórico limpo. |
| `npm run i18n:check` | Verificação existente de i18n; não executada. |
| `npm run typecheck` | TypeScript de servidor, web e scripts; não executado. |
| `npm test` | Vitest; execução fora do escopo autorizado desta entrega. |
| `npm run build` | Compila e escreve artefatos; não executado. |

`docs:gen`, `demo:seed`, `perf:seed`, `import:ghl`, `rotate-secret` e `backup:restore` também existem, mas geram conteúdo ou alteram dados/segredos. Não são verificações documentais. O CI atual executa testes e build em pull requests, inclusive com mudanças apenas documentais; essa execução automática foi autorizada para o PR desta documentação.

## Troubleshooting

| Sintoma | Conferir sem alterar a operação |
| --- | --- |
| Erro de `node:sqlite` | Versão do Node e requisito >=22.13. |
| `.env` parece ignorado | Scripts npm leem ambiente herdado; usar variáveis da sessão. Compose carrega `.env` de modo diferente. |
| Porta ocupada | Serviço já existente e variável `PORT`; não encerrar processos desconhecidos. |
| Interface abre e API falha | Proxy Vite espera API em 4700; confirmar endereço e porta configurados. |
| `npm start` não acha arquivos | Build não gerado; `start` requer `dist-server` e a interface compilada. |
| Banco vazio ou outro login | Diretório de dados e pasta de trabalho; não restaurar produção para contornar. |
| Erro de migration ou banco bloqueado | Logs redigidos, versão e concorrência no mesmo diretório; não editar `_migrations` manualmente. |
| Credencial armazenada ilegível | Correspondência entre banco, secret e data key; não rotacionar por tentativa. |
| Função não aparece | Conta selecionada, permissões e preferências do menu; não ampliar permissões automaticamente. |
| Erro de provedor ou HTTP 429 | Identificar origem, limites e conexão configurada; não comprova defeito de tradução nem autorização para reconectar. |
| Verificador documental acusa páginas antigas | Distinguir baseline e novos arquivos; não excluir documentação para esconder falhas. |

## Checklist de contribuição e entrega

- [ ] Confirmar escopo, repositório, branch e alterações preexistentes.
- [ ] Usar dados fictícios e revisar o diff para segredos e dados pessoais.
- [ ] Relacionar comandos a scripts reais e marcar execução não verificada.
- [ ] Revisar links, caminhos e consistência do exemplo de ambiente.
- [ ] Explicar mudança, motivo, validação efetiva e limites no PR.
- [ ] Para código futuro, planejar testes relevantes e migrations com backup; esta entrega é documental.
- [ ] Antes de compartilhar, resolver os impedimentos da [auditoria](auditoria-compartilhamento-pt.md), inclusive histórico e direitos de conteúdo.
- [ ] Selecionar somente arquivos autorizados, sem alterar comportamento ou credenciais.
- [ ] Abrir PR sem merge quando houver destino e execução de checks autorizados; acompanhar revisões sem assinar CLA por outra pessoa.
