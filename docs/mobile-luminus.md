# Operação mobile da luminus

Atualização de 04/11/2026.

- Barra inferior: início, operação, leads/CRM, mensagens e menu completo, respeitando os módulos disponíveis para cada acesso.
- Seletor de subcontas no topo do celular, com alvos de toque de 44–48 px.
- Sininho reúne notificações do usuário nas subcontas permitidas. Abrir um aviso troca para a conta de origem antes de abrir o registro. O botão de WhatsApp só aparece quando o contato tem telefone; não envia mensagens automaticamente.
- Novos contatos geram push e histórico de notificações. Agendamentos usam a permissão de calendário; chamadas perdidas usam a permissão de conversas.
- Tarefas do PM continuam pelo serviço nativo de atribuições, responsáveis e prazos. A rota antiga não é usada como substituto das atribuições do PM.
- O indicador do ícone soma mensagens não lidas e avisos operacionais não lidos, sem contar novamente o histórico de push das mensagens.
- Detalhes e criação de tarefas da central abrem em tela cheia no celular. As permissões, os dados e os campos existentes são preservados.

## Ativar no aparelho

Abrir o sininho e selecionar **Configurar notificações no celular**, ou acessar `/app/settings/account`. A inscrição precisa ser feita no próprio aparelho, com autorização do sistema. A tela distingue instalação do app, permissão do navegador e inscrição do dispositivo, e oferece o envio de teste para o usuário conectado.

Correção de acesso: `/app/notifications` abre diretamente as preferências pessoais de push para qualquer usuário autenticado, sem exigir acesso às configurações administrativas da subconta. O sininho aponta para essa página. Em Minha conta, a seção também aparece no início, fora do bloco recolhido de recursos adicionais. Conferida a interface em duas simulações de iPhone: Safari sem instalação mostra a orientação para adicionar à Tela de Início; modo instalado mostra o botão de ativação. Nenhum pedido de permissão é disparado sem um toque.

No levantamento anterior à publicação, o usuário operacional do Diogo tinha **zero dispositivos inscritos**. Implementar os gatilhos não substitui essa ativação. Som, vibração e apresentação dependem do navegador e das configurações do aparelho; a entrega física precisa ser conferida no celular.

## Validação

125 testes passaram: notificações por subconta, revogação de acesso, preferências, calendário, atribuições do PM, prazos, criptografia WebPush, indicador do ícone e service worker. TypeScript e compilação de produção passaram. Os testes automatizados usam dados isolados; nenhum lead real foi criado para testar notificações.

Conferência em Chromium com larguras de 360, 390, 768 e 1440 px: sem excesso de largura na página, sininho visível, seletor operável, barra inferior com Operação e Leads/CRM, modal de tarefa em tela cheia a 390 px e nenhum erro de execução no navegador. Capturas locais em `.local-backups/mobile-qa/` no workspace principal. Isso não substitui o teste de entrega física em Safari/iPhone ou Android.

Backup anterior à alteração do banco publicado: `pghl-2026-11-04-040819.db`, gerado pelo mecanismo interno de backup do servidor. A migração apenas acrescenta o estado de leitura ao histórico de push. Chaves VAPID, inscrições, `.env` e volumes Docker foram preservados.
