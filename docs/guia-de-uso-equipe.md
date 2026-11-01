# 🌟 Guia de Uso da Plataforma luminus
### Manual de Boas-Vindas e Operação Interna da Equipe

Bem-vindo(a) à plataforma oficial de operação da **luminus**! 

Este ambiente unifica nossa gestão de tarefas, acompanhamento de clientes, funis, formulários e inteligência operacional em um único lugar seguro e de alta performance.

---

## 1. 🚀 Como Acessar a Plataforma

* **Endereço Oficial:** [https://luminus-x8mf.onrender.com/app](https://luminus-x8mf.onrender.com/app)
* **Link Direto da Central da Equipe:** [https://luminus-x8mf.onrender.com/app/pm/operation](https://luminus-x8mf.onrender.com/app/pm/operation)

### 🔑 Acessos Individuais da Equipe

Cada membro possui seu usuário dedicado. No primeiro acesso, utilize as credenciais abaixo e troque sua senha:

| Membro | E-mail de Acesso | Função Principal | Senha Padrão Inicial |
| :--- | :--- | :--- | :--- |
| **Diogo Kaleo** | `admin@hyperlevel.local` | Fundador / Tráfego, Dev & Posicionamento | *(Senha de Administrador)* |
| **Rafael Yorik** | `rafael@luminus.ag` | Comercial & Social Selling | `Luminus@2026!` |
| **Bruno Fabrício** | `bruno@luminus.ag` | Produtos Digitais & Inteligência Artificial | `Luminus@2026!` |
| **Joseanna (Jô)** | `joseanna@luminus.ag` | Operações & Gestão de Entregas | `Luminus@2026!` |
| **Guilherme Aroxo** | `guilherme@luminus.ag` | Produção de Conteúdo & Criativos | `Luminus@2026!` |

> [!TIP]
> **Como alterar sua senha e perfil:**
> Assim que fizer o login, clique no seu avatar no canto superior direito da tela, vá em **Meu Perfil / Configurações** e defina uma senha pessoal segura.

---

## 2. 🏛️ Entendendo a Estrutura: Central vs. Subcontas

Para manter nossa operação organizada, rápida e livre de ruídos, dividimos o sistema em dois níveis claros:

```mermaid
flowchart TD
    A["luminus (Espaço Central da Agência)"] --> B["Central de Operações (/app/pm/operation)"]
    B --> B1["Gestão Centralizada de Todas as 46 Tarefas"]
    B --> B2["Filtros por Membro da Equipe (Diogo, Rafa, Bruno, Jô, Gui)"]
    B --> B3["Filtros por Cliente & Prazos"]

    A -.-> C["Subcontas Dedicadas de Clientes (Espaços de Dados)"]
    C --> C1["Arven Travel"]
    C --> C2["Dr. Guilherme Braga (CRM Externo)"]
    C --> C3["Bia Soares"]
    C --> C4["Grupo Ozare (CRM Externo)"]
    C --> C5["Allana"]
```

### Regra de Ouro da Equipe ⚠️
> [!IMPORTANT]
> **As tarefas da equipe NUNCA ficam espalhadas dentro das subcontas dos clientes.**
> Toda e qualquer tarefa da equipe (criação de criativos, campanhas, páginas, revisões, testes de tracking e automações) vive **exclusivamente na Central da Luminus** (`/app/pm/operation`).
> 
> As **subcontas de clientes** servem apenas como repositórios técnicos isolados para funis, formulários, tags e conexões de leads de cada cliente.

---

## 3. 📋 Rotina Diária na Central de Operações

Ao abrir o menu lateral e clicar em **Central da equipe** (ou acessar `/app/pm/operation`), você verá o painel de controle operacional:

### 1. Seleção e Filtros
* **Por Membro:** Clique no seu nome (ex: `Diogo`, `Guilherme`, `Rafael`, `Jô`, `Bruno`) para ver apenas as entregas sob sua responsabilidade.
* **Por Cliente:** Filtre para enxergar apenas o que diz respeito à `Arven Travel`, `Dr. Guilherme`, `Bia Soares`, `Grupo Ozare` ou `Allana`.
* **Fila de Trabalho:**
  * **Hoje:** Entregas do dia que exigem foco imediato.
  * **Próximos:** Entregas da semana ou em planejamento.
  * **Aguardando:** Itens que dependem de aprovação do cliente ou de outra entrega técnica.
  * **A revisar:** Entregas concluídas aguardando revisão interna de qualidade.

### 2. Atualizando uma Tarefa
Ao trabalhar em uma demanda:
1. Abra a tarefa clicando sobre o título.
2. Adicione **comentários** com o status do que foi feito ou links de prévia (Figma, Notion, Drive, Anúncios).
3. Mova para **Concluído** assim que finalizar.

---

## 4. 🗂️ Nossos Clientes e Seus Contextos Atuais

Para garantir que ninguém cometa erros de posicionamento ou ferramentas:

1. **Arven Travel:**
   * *Status:* Captação e canais de entrada a avaliar.
   * *Ação da equipe:* Foco em qualificação e caminho de conversão antes de definir qualquer migração.
2. **Dr. Guilherme Braga:**
   * *Status:* CRM próprio mantido na clínica.
   * *Ação da equipe:* Não importar contatos nem substituir o CRM atual; trabalhar na tração de anúncios e captação.
3. **Bia Soares:**
   * *Status:* Infoprodutos e captação digital.
   * *Ação da equipe:* Páginas, formulários com score de qualificação e funis.
4. **Grupo Ozare (Rafael Zaccari):**
   * *Status:* CRM próprio mantido.
   * *Ação da equipe:* Integrações pontuais e rotinas de tração comercial.
5. **Allana:**
   * *Status:* Estruturação inicial de captação e processos.

> [!WARNING]
> **Atenção aos nomes e papéis:**
> * Não confunda **Rafael Yorik** (nosso sócio/comercial) com **Rafael Zaccari** (cliente do Grupo Ozare).
> * Não confunda **Guilherme Aroxo** (nossa equipe de criativos) com **Dr. Guilherme Braga** (cliente da clínica).

---

## 5. ⚡ Atalhos e Produtividade

* **Busca Global (`Ctrl + K` / `Cmd + K`):** Abre a barra de pesquisa rápida para encontrar qualquer projeto, tarefa, formulário ou contato em 1 segundo.
* **Menu Lateral Retrátil (`Ctrl + B`):** Expande ou recolhe a barra lateral para ganhar mais espaço de tela.
* **Seletor de Espaços:** No topo esquerdo, você pode alternar rapidamente entre a agência **`luminus`** e as subcontas dos clientes com 1 clique.

---

## 6. 🛡️ Segurança & Privacidade (LGPD)

* **Não compartilhe sua senha:** Cada membro tem seu próprio login auditável.
* **Dados de Clientes e Pacientes:** Nunca exporte bases de leads ou informações sensíveis de clientes para computadores desprotegidos.
* **Dúvidas ou Dificuldades Técnicas:** Qualquer instabilidade ou necessidade de novo acesso deve ser alinhada diretamente com o Diogo.

---
*Documento interno da equipe luminus · Atualizado em Novembro de 2026.*
