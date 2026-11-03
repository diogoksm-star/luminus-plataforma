# Operação luminus — revisão de 03/11/2026

O ambiente publicado é https://luminus-x8mf.onrender.com/app.

A Central da equipe em `/app/pm/operation` reúne as tarefas da luminus e das cinco subcontas vinculadas às quais o usuário tem acesso. Os registros permanecem nas contas de origem. Alterações rápidas usam essa conta; abrir detalhes de outra conta troca para seu espaço. Contas sem acesso são identificadas e não entram nas contagens. Erros de carregamento não são apresentados como zero tarefas.

Os filtros usam os projetos atuais de cada conta, inclusive quando um cliente tem vários projetos. Os vínculos dos integrantes usam usuários existentes com nomes completos inequívocos. Nenhum acesso é criado por esse painel.

Inventário conferido antes das correções: seis contas, seis usuários (administrador técnico e cinco integrantes), 12 projetos e 47 tarefas. Dessas tarefas, 15 estão na luminus, seis na Arven, sete no Dr. Guilherme, oito na Bia, oito na Ozare e três na Allana. Esses números são uma fotografia, não valores fixos do sistema.

## Meta Ads

1. O administrador técnico configura a aplicação da Meta em `/app/ads/connections`, na área de agência.
2. O callback OAuth implementado é `https://luminus-x8mf.onrender.com/oauth/ads/meta/callback`.
3. O webhook de Lead Ads implementado é `https://luminus-x8mf.onrender.com/hooks/ads/meta`. Ele é diferente dos webhooks de saída em Configurações/API.
4. Use o token de verificação gerado pela plataforma. Segredos são preenchidos diretamente na interface e não entram no repositório ou neste guia.
5. Selecione a subconta do cliente antes de conectar e escolher sua conta de anúncios, página e pixel. Não conecte a base de um cliente ao espaço de outro.
6. A conexão OAuth depende da aprovação do usuário na Meta. A configuração e a autorização não comprovam coleta de leads: confira eventos reais e deduplicação antes de depender do fluxo.

Na auditoria anterior às correções, Meta e Google estavam desconectados em todas as contas. Nenhuma conexão externa foi ativada pelas correções. Dr. Guilherme e Ozare mantêm seus CRMs externos.

## Dados e acessos

A inicialização não importa nem substitui bancos. Discos novos seguem o bootstrap normal da aplicação. Migrações são operações explícitas, com backup consistente, aplicação parada e preservação de uploads e chaves. O banco privado não deve fazer parte do Git nem da imagem Docker.

O guia não distribui senhas. Remover uma senha de um arquivo atual não a retira de versões antigas: credenciais anteriormente compartilhadas precisam ser substituídas por seus titulares. O histórico Git anterior também pode conter o banco privado; o repositório deve permanecer privado até um saneamento separado desse histórico.
