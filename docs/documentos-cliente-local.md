# Documentos por cliente — entrega local, item 55

Implementação em `C:/Users/diogo/orca/workspaces/HyperLevel/tigerfish`, em 26/11/2026. Escopo exclusivamente local: nenhum deploy, push, merge, publicação ou acesso à produção. O coordenador registra a entrega no item 55 do CEO Neymar Pai; o item 57 pertence ao acompanhamento anterior do Jobs.

## Recuperação e isolamento

- Origem lida: dispatch `ctx_96d45013117a`, task `task_bc2c44d97888`, workspace `rudd`. O histórico do Jobs confirmou `usageLimitReached`; a liveness contraditória não foi tratada como prova de encerramento. Nenhum comando parou, reativou ou escreveu naquele Run/workspace.
- O `app` de `rudd` é uma junction para `C:/Users/diogo/orca/projects/HyperLevel/app`. `tigerfish/app` foi criado como clone independente, sem hardlinks, da base `736c86288e3f55199ede4ab311b633717d8ea770`. Não é uma junction e não compartilha arquivos de trabalho.
- Recuperados os 17 arquivos alterados, por `git diff --binary` e `git apply --3way`, sem conflitos. Hashes antes/depois da recuperação em `evidence/documentos/source-hashes.json`; patch original em `recovered.patch`. Requisitos exatos recuperados pelo `task-list --full` do Run antigo estão em `recovered-requirements.md`.
- Nenhum `.env`, volume Docker ou banco existente foi copiado ou alterado. O teste usa banco novo e contas fictícias em `.local-documents/data`, ignorado pelo Git. Credenciais de QA geradas aleatoriamente ficam somente nessa pasta ignorada.

## Comportamento entregue

- Documentos visível no menu, inclusive com preferências antigas que ocultavam `office`; permissões continuam exigidas. Cabeçalho identifica subconta e oferece troca de cliente.
- Upload múltiplo por botão e arrastar/soltar, feedback por arquivo, filtros por tipo e pasta, busca pelo nome, criar/renomear/excluir pastas, renomear/mover/vincular/excluir arquivos com confirmação.
- 27 extensões: PDF; DOCX/DOC/ODT/TXT/MD/RTF; XLSX/XLS/ODS/CSV; PPTX/PPT/ODP; PNG/JPG/JPEG/GIF/WEBP; MP3/M4A/AAC/OGG/OPUS/WAV/WEBM; ZIP. Assinaturas de conteúdo verificadas; SVG/HTML/executáveis não são tipos aceitos.
- PDF renderizado localmente com PDF.js, páginas anterior/próxima e largura responsiva, imagem carregada e áudio com controles. Abrir em tela cheia e baixar continuam disponíveis. O iframe recuperado ficava vazio no navegador de teste/mobile, por isso foi substituído por canvas. PDF.js é carregado separadamente, sem enviar arquivos a terceiros; referência: [exemplos oficiais](https://mozilla.github.io/pdf.js/examples/).
- Wiki mostra documentos vinculados e permite upload vinculado. Vinculação valida localização, acesso à área Wiki e ao espaço; títulos de páginas privadas não são revelados pela área Documentos. Removida uma rota redundante `/api/wiki/pages/:id/documents` que dispensava a permissão de Documentos; a interface usa `/api/office/files?wiki_page_id=...`.
- Editores opcionais continuam restritos aos quatro tipos originais; os novos tipos não exigem instalar engines. Mensagens técnicas de instalação foram removidas das telas de uso.
- Dois ajustes mínimos fora de Documentos desbloqueiam o typecheck da base: divisor opcional em AdsManager e constante sem uso em PmGlobal. Não houve alteração de fluxo desses módulos.

## Plano de disco

Os binários e todas as versões ficam em `<PGHL_DATA_DIR>/office-files/`, com nomes gerados pelo servidor; SQLite guarda metadados, vínculos e versões, sem conteúdo BLOB desses arquivos. Excluir arquivo remove todas as suas versões; excluir pasta mantém os arquivos em “Sem pasta”. Restaurar versão cria outra versão, consumindo cota.

| Limite padrão | Valor | Resposta |
| --- | --- | --- |
| `PGHL_OFFICE_MAX_MB` | 25 MiB / 26.214.400 bytes por versão | 413 se excedido |
| `PGHL_OFFICE_QUOTA_MB` | 512 MiB / 536.870.912 bytes por subconta, incluindo versões | 413 se excedido |
| `PGHL_OFFICE_MIN_FREE_MB` | Reserva de 300 MiB no filesystem dos dados | 507 se a escrita invadir a reserva |
| Consulta de disco indisponível | Falha fechada, sem gravar arquivo | 503 em português |

As variáveis existentes podem sobrescrever os padrões; nenhum `.env` foi modificado. `PGHL_OFFICE_QUOTA_MB=0` desativa a cota e não é indicado para um disco pequeno. Os cálculos usam MiB, embora os rótulos simplificados mostrem “MB”.

O disco de 5 GB consta na especificação anterior, não foi consultado ao vivo nesta entrega. Cinco cotas de 512 MiB somam 2,5 GiB; oito somam 4 GiB, deixando pouca margem para banco, WAL, backups, mídia de outros módulos e a reserva. A cota individual não equivale a capacidade total garantida. A checagem real bloqueia novas escritas de Documentos, mas não controla o crescimento de outros módulos ou de backups.

Recomendação operacional para uma futura implantação: medir ocupação por módulo e número de contas; definir retenção de versões/arquivos com os donos; manter backups fora desse mesmo disco; dimensionar o volume antes de permitir várias contas perto do teto. Backup SQLite não substitui backup dos arquivos: restaurar dados exige preservar ambos. Exportação e exclusão de subconta já incluem `office-files`; não foi mudado o formato dos backups existentes.

## Evidências e reprodução

Servidor de QA em `http://localhost:4796/app/office`, banco fictício em `.local-documents/data/pghl.db`; terminal Orca `term_610bd695-3197-419b-8879-96c9800b01dd`, mantido aberto. Início local pelo script ignorado `.local-documents/start.ps1`. Não reutilizar essas contas como acessos reais de equipe/clientes.

Na raiz do workspace, `evidence/documentos/` contém o patch recuperado, hashes, requisitos, logs, roteiros Python Playwright e prints. Os roteiros leem `DOCUMENTS_QA_DIR` e `DOCUMENTS_SHOTS_DIR`; o arquivo de credenciais não integra os artefatos versionáveis. `e2e-recovered.py` foi transportado do scratchpad anterior, corrigindo execução, propagação de falhas, credenciais, base URL e preenchimento dos controles React. `e2e-extra.py` cobre navegação PDF multipágina, rejeição de arquivo acima de 25 MiB e troca de cliente.

Prints principais (caminhos relativos à raiz):

- `evidence/documentos/shots/03-lista-com-pastas-desktop.png`
- `evidence/documentos/shots/04-preview-pdf-desktop.png`
- `evidence/documentos/shots/05-preview-imagem-desktop.png`
- `evidence/documentos/shots/06-preview-audio-desktop.png`
- `evidence/documentos/shots/07-wiki-documentos-vinculados-desktop.png`
- `evidence/documentos/shots/10-lista-mobile.png`
- `evidence/documentos/shots/12-preview-pdf-mobile.png`
- `evidence/documentos/shots/13-preview-audio-mobile.png`
- `evidence/documentos/shots/14-preview-imagem-mobile.png`
- `evidence/documentos/shots/15-pdf-segunda-pagina-desktop.png`
- `evidence/documentos/shots/16-lista-mobile-limpa.png`
- `evidence/documentos/shots/17-pdf-mobile-limpo.png`

Desktop 1440×900 e mobile 390×844 CSS pixels, com verificação de ausência de overflow horizontal na lista e nas três prévias. Os prints mobile iniciais usam escala 2; os adicionais limpos usam escala 1.

Validação funcional: 49 testes passaram em `tests/office.test.ts` (29), `tests/office-bridge.test.ts` (3) e `tests/easy-settings.test.ts` (17), conforme `tests-accepted.log`. `e2e-final.log` registra o fluxo completo Playwright; `e2e-extra.log` registra PDF multipágina, rejeição na interface de 25 MiB + 1 byte e troca de cliente com lista isolada. O download DOCX teve nome e tamanho idênticos ao fixture original (1.500 bytes); o WAV carregou com duração de 2 segundos. Hashes da origem foram conferidos novamente ao final, sem alterações (`source-final-check.txt`).

Verificações finais concluídas com código de saída zero: `npm run typecheck` (servidor, web e scripts), `npx vite build`, as três suítes acima e os dois roteiros Playwright. Logs finais: `typecheck-accepted.log`, `build-final.log`, `tests-accepted.log`, `e2e-final.log` e `e2e-extra.log`. O build mantém o aviso de tamanho de chunks da aplicação; não houve erro de compilação. `git diff --check HEAD` passou. A tipagem de assets `?url` foi declarada em `web/src/assets.d.ts` para o worker PDF local.

Medição exclusiva do QA local (`disk-local.json`): seis blobs/versões somando 40.857 bytes; SQLite de 9.531.392 bytes e aproximadamente 14,58 GB livres no filesystem no momento da coleta. Esses números não descrevem a produção nem comprovam ocupação do disco Render. A lista completa dos arquivos modificados está em `files-modified.txt`; `final.patch` transporta a implementação sobre a base indicada acima.

## Limites de validação

As nove falhas da execução ampliada (oito em `office-engine.test.ts`, uma em `location-erase.test.ts`) foram reproduzidas no clone limpo da mesma base. Logs comparáveis: `tests-final.log` e `baseline-tests.log`. As engines fictícias retornam ENOENT no Windows; a outra falha é a expectativa de caminho `hr-docs/` no fixture de exclusão, e há também um aviso SQL preexistente no listener de push. Não foram mascaradas nem declaradas corrigidas. A suíte inteira do repositório não foi executada nesta retomada; foram executadas as suítes diretamente relacionadas e a comparação de baseline.

Áudio depende dos codecs disponíveis no navegador; reprodução foi validada com WAV. Formatos legados e ZIP têm armazenamento/download, sem editor nativo novo. A prévia PDF não altera ou salva o documento. O estado de mídia, CRM, pagamentos e integrações reais não foi consultado.
