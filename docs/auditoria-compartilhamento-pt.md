# Auditoria documental de compartilhamento

Revisão somente leitura da implantação original em 16/12/2026. Nessa inspeção não houve execução de app, testes, instalação, build, export, rotação ou acesso a contas de clientes. Posteriormente foi autorizada a publicação de um PR somente documental em worktree isolada de `origin/main`, com CI automático permitido; os resultados devem ser consultados no PR. Este relatório não reproduz valores sensíveis e não autoriza compartilhar a árvore existente. A inspeção identifica impedimentos e pontos ainda não verificados; não é certificação de ausência de segredos.

## Evidência e impedimentos

| Prioridade / estado | Evidência local | Recomendação |
| --- | --- | --- |
| Bloqueador confirmado para cópia integral | `.env`, bancos SQLite na raiz da aplicação e `.local-backups/` existem localmente. Não foram abertos para extrair dados. | Compartilhar somente arquivos selecionados e revisados; preservar os originais e não incluir dados de execução. |
| Bloqueador confirmado de privacidade | A raiz externa contém `CONTEXTO_LUMINUS.md`, `IMPLANTACAO_LUMINUS.md` e inventário de fontes com contexto comercial, caminhos locais e identificadores operacionais. | Manter pacote privado separado; criar material fictício quando necessário, sem copiar o acervo. |
| Bloqueador confirmado de revisão de conteúdo | `docs/guia-de-uso-equipe.md`, `docs/operacao-luminus-atual.md`, arquivos em `web/public/privacy/` e textos de sessão contêm referências específicas da operação; parte está rastreada. | Revisar finalidade, marca, direitos e dados pessoais antes da distribuição. Não presumir que exclusão do `.env` basta. |
| Histórico de rastreabilidade; isolamento estabelecido para este PR | Repositório externo na branch documental sem remoto; `app/` é repositório separado em `main`, com remoto e alterações preexistentes de código. O PR documental usa worktree nova de `origin/main`, sem essas alterações. | Preservar a árvore original; revisar o diff de seis arquivos documentais antes da publicação. |
| Pendente: histórico | Inspeção da árvore atual e arquivos rastreados não cobre todas as revisões, tags, objetos Git, artefatos, logs de CI ou releases. | Fazer auditoria histórica restrita antes de qualquer ampliação de acesso; se houver segredo, encaminhar ao responsável sem removê-lo ou rotacioná-lo nesta entrega. |
| Pendente: validade de credenciais | Busca por padrões comuns de tokens e chaves não confirmou um segredo ativo na fonte revisada. Ausência de resultado não comprova segurança; fixtures podem conter valores fictícios. | Revisão especializada da árvore e histórico, com saídas redigidas; não testar credenciais contra provedores. |
| Pendente: direitos e dependências | `package.json` declara AGPL-3.0-only; existem `LICENSE`, `NOTICE`, `CLA.md` e lockfile. Não foi executado `licenses`, nem feita revisão integral de dependências transitivas. | Preservar avisos e conferir licenças das versões e componentes efetivamente distribuídos. Aprovação de compartilhamento continua pendente. |
| Pendente: serviços opcionais | `.env.example` identifica Nango sob Elastic License 2.0; `NOTICE` distingue serviços externos e componentes Office/Android. | Não assumir que todo perfil Docker ou serviço opcional tem a mesma licença do núcleo. Conferir documentos próprios antes de incluir imagens/binários. |
| CI autorizado; resultado no PR | `.github/workflows/ci.yml` dispara testes e build em `pull_request`, sem exceção geral para documentação; o responsável autorizou essa execução automática. | Acompanhar checks e revisões no PR, sem alterar workflow ou permissões como atalho. |

## Método e limites

Foram lidos configuração de ambiente, scripts npm, configuração Vite/Compose, bootstrap, wrapper de banco, registro de migrations, definições selecionadas de entidades, instruções de contribuição, documentos de licença e workflow de CI. Foram consultados `git status`, branch, remotos e listas de arquivos rastreados nos dois repositórios, além de buscas por nomes operacionais e padrões comuns de segredos com saída limitada a caminhos. Nenhum segredo foi validado contra serviços e nenhum banco foi consultado.

`.gitignore` da aplicação exclui `.env`, variantes privadas de ambiente, bancos, chaves e `data/`; a raiz externa exclui alguns backups e relatórios locais. Regras de ignore não retiram arquivos já rastreados nem saneiam o histórico. O exemplo documental contém somente valores locais e campos vazios de credenciais. O `.env.example` original permanece intacto.

Não foram verificados estado de anúncios, CRM externo, pagamentos, integrações, disponibilidade do remoto, revisões existentes, vulnerabilidades atuais das dependências ou direitos sobre todo o acervo. A revisão de licenças registra declarações locais, sem emitir conclusão jurídica. O compartilhamento externo continua bloqueado até o responsável resolver privacidade, histórico, direitos e escopo do pacote. Não foram alterados visibilidade, permissões, convites, deploy ou sistemas ativos.

Veja o [guia de entrada](primeiros-passos-pt.md) para instalação isolada, comandos e checklist. Para comunicação de vulnerabilidades, use o processo de [SECURITY.md](../SECURITY.md), sem publicar credenciais em issues ou PRs.

## Validação na worktree documental

Na etapa autorizada de publicação, `git diff --cached --check` passou para os seis arquivos documentais. O exemplo local foi revisado: contém endereço de loopback, nome fictício e credenciais vazias. O `.env.example` original não foi alterado.

`node scripts/check-licenses.mjs` aprovou os metadados das 106 dependências distribuídas entre 274 pacotes; isso não resolve direitos de conteúdo nem licenças de serviços externos. `node scripts/oss-check.mjs` apontou uma URL com credenciais em `tests/deployment-base-url.test.ts:20`, arquivo preexistente e fora deste diff; não houve tentativa de autenticação nem alteração da fixture. O verificador rodou sem denylist privada, portanto não cobre todos os termos internos.

`node scripts/check-docs.mjs --json` apresentou 12 ocorrências em conteúdo preexistente: seis de indexação de páginas e seis de documentação de variáveis de ambiente em três módulos. Nenhuma ocorrência aponta para os documentos novos. Essas pendências foram mantidas para não ampliar o escopo; os checks completos e revisões devem ser acompanhados no PR antes de qualquer decisão de merge.
