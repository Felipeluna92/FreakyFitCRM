# FreakyFit CRM: sistema para academias com o FreakyFit como app do aluno

Data: 30/11/2026. Status: aguardando aprovação.

Legenda: **[decidido]** foi decisão do dono do projeto. **[proposta]** foi sugestão
aceita na conversa. **[decisão do design]** foi escolha minha ao escrever este
documento; o dono pode mudar.

## 1. Intenção e motivo

Um sistema vendido por assinatura para **várias academias** **[decidido]**. O app de
treino do aluno é o FreakyFit, que já existe neste repositório. A academia usa um
painel para administrar alunos, fichas de treino e presença.

O motivo é a maior dor do setor: **perder alunos**. Reportagem de 2026 atribui à ACAD
Brasil evasão média de 40% a 60% ao ano. Muitos alunos param de ir sem cancelar, e os
primeiros meses são os mais críticos. O FreakyFit registra cada treino, então o sistema
pode mostrar quem está sumindo **antes** de o aluno cancelar. É isso que diferencia o
produto dos sistemas comuns, que são focados em cobrança.

**Sucesso na primeira versão:** uma academia piloto usando de verdade. Os professores
montam as fichas no painel, os alunos treinam pelo FreakyFit e a recepção ou o gestor
liga para os alunos da lista de sumidos.

## 2. Objetivos, fora do escopo e o que seria fracasso

### Objetivos da primeira versão
1. Várias academias no mesmo sistema, com os dados de cada uma totalmente separados.
2. Equipe com três tipos de acesso: gestor, recepção e professor.
3. Aluno entra na academia por convite e usa o FreakyFit ligado a ela.
4. O professor monta a ficha no painel e ela aparece no app do aluno.
5. Presença registrada pelo treino no app ou pelo QR code da entrada.
6. Lista de alunos sumidos com botão para chamar no WhatsApp.

### Fora do escopo agora (ficam para depois)
- Cobrança, mensalidades, Pix e controle de inadimplência.
- Funil de vendas e aula experimental (há ideias no rascunho `crm-academias` da Vercel).
- Relatórios financeiros.
- Integração com catraca.
- Envio automático de mensagens pelo WhatsApp.
- Cadastro e pagamento automáticos da academia cliente.
- Apps nativos nas lojas: o FreakyFit continua sendo um app web instalável.

### O que seria fracasso mesmo que funcione
- **Alarme falso de aluno sumido.** Se a lista acusar quem está treinando, a academia
  para de confiar nela, e o diferencial morre.
- **Treino perdido.** O aluno treina sem internet e o treino some. O FreakyFit atual já
  protege contra isso, e essa proteção não pode piorar.
- **Uma academia ver dados de outra.**
- **O aluno perder o próprio histórico.**

## 3. Restrições

- **Treino sem internet:** o aluno precisa conseguir treinar sem sinal. O treino fica no
  aparelho e é enviado quando a internet voltar.
- **Sem etapa de build:** HTML, CSS e JavaScript puro, como o FreakyFit atual. Publicado
  como site estático na Vercel.
- **Supabase:** banco de dados Postgres, login e regras de acesso por linha (RLS). A
  separação entre academias é garantida pelo banco, não só pela tela.
- **LGPD:** o sistema guarda nome, telefone, peso e medidas. É preciso pedir o aceite do
  aluno no cadastro, e o aluno deve poder apagar a própria conta.
- **Custo:** o plano grátis do Supabase pausa projetos parados. Para academia real em
  produção, conte com o plano pago (cerca de US$ 25 por mês).
- **Português do Brasil** em toda a interface, como o FreakyFit atual.

## 4. Formas de construir consideradas

| | Como seria | Vantagem | Desvantagem |
|---|---|---|---|
| **A (escolhida)** | FreakyFit passa a salvar no Supabase. O painel é feito do mesmo jeito: JS puro, mesmo visual, mesmo repositório. | Aproveita quase todo o FreakyFit, tem algo funcionando mais rápido e é um projeto só. | Sem framework, o painel dá mais trabalho de manter conforme cresce. |
| B | FreakyFit como está e painel em React, com etapa de build. | O painel fica mais fácil de crescer. | Duas formas diferentes de programar e visual refeito no painel. |
| C | Reescrever tudo em Next.js. | Um padrão único e moderno. | Joga fora cerca de 5 mil linhas que funcionam e demora muito mais. |

Também descartada: servidor próprio no lugar do Supabase. Daria muito mais trabalho com
login, permissões e manutenção, sem ganho agora.

**Escolha: A [decidido].** Se o painel crescer muito, ele pode migrar sozinho para React
depois, sem mexer no app do aluno.

## 5. O que foi decidido sobre o funcionamento

### 5.1 Papéis

| Papel | Pode fazer |
|---|---|
| **Dono da plataforma** (você) | Cadastra academias clientes e o primeiro gestor de cada uma. **[proposta]** |
| **Gestor** | Tudo dentro da própria academia: equipe, alunos, configurações e sumidos. |
| **Recepção** | Cadastra e desativa alunos, gera convites e vê e chama os sumidos. |
| **Professor** | Monta e edita fichas e vê os próprios alunos e os pedidos de ficha nova. |
| **Aluno** | Usa o FreakyFit: treina a ficha, registra cargas, peso e medidas e vê a evolução. |

Os papéis da equipe são **[proposta]**.

**[decisão do design]** Uma pessoa pode ter mais de um papel na mesma academia, por
exemplo gestor e professor. O gestor vê todos os alunos. O professor vê os alunos pelos
quais é responsável.

### 5.1.1 Marca **[decidido: opção A]**
- O app do aluno é sempre **FreakyFit**, com o mesmo nome, ícone e cores para todas as
  academias.
- Dentro do app aparece só o **nome** da academia do aluno, como texto. Não há logo nem
  cor da academia.
- O painel também usa a marca FreakyFit.

### 5.2 Entrada das academias **[proposta]**
Na primeira versão, o dono da plataforma cadastra cada academia por uma página simples de
administração e combina o pagamento por fora do sistema.

### 5.3 Entrada do aluno **[proposta]**
1. A recepção cadastra o aluno com nome, telefone e professor responsável.
2. O sistema gera um link ou código de convite.
3. O aluno abre o link, cria a conta (que é dele) e já fica matriculado nessa academia.

**[decisão do design]**
- O login é por **e-mail e senha** do Supabase Auth, com recuperação de senha por e-mail.
  Login por SMS fica de fora por custo.
- Isso substitui a senha local de hoje (`js/auth.js`), que só funciona naquele aparelho.

### 5.4 A conta é do aluno **[decidido: opção C]**
- O histórico de treinos, peso e medidas pertence ao aluno.
- Ele só consegue **treinar** pelo app enquanto tiver matrícula ativa numa academia que
  usa o sistema.
- Quando a matrícula é desativada, o aluno continua vendo o histórico, mas só para
  consulta **[proposta]**.
- Se ele entrar em outra academia do sistema, a conta volta a funcionar com todo o
  histórico.

**[decisão do design]**
- Na primeira versão, o aluno tem **uma matrícula ativa por vez**.
- **Privacidade entre academias:** cada academia vê só os treinos e as presenças feitos
  durante a matrícula nela. O aluno vê tudo.
- Peso e medidas seguem a mesma regra: a academia atual vê os registros feitos desde a
  entrada do aluno nela.

### 5.5 Fichas de treino **[proposta]**
- O professor monta a ficha no painel: treinos A, B, C… com exercícios, séries, faixa de
  repetições e descanso. É o mesmo formato de `routines` do FreakyFit hoje.
- A ficha aparece no app do aluno, que registra cargas e repetições como já faz hoje.
- O aluno **não** altera a ficha. Se quiser mudar, toca em **"pedir nova ficha"**, e o
  pedido aparece para o professor responsável.

**[decisão do design]**
- O "treino livre" do FreakyFit continua disponível para o aluno.
- A criação de rotinas pelo próprio aluno sai enquanto ele estiver matriculado.
- A biblioteca de exercícios do FreakyFit (`js/data.js`) é a base comum. Cada academia
  pode cadastrar exercícios próprios.

### 5.5.1 O que a equipe vê do aluno **[decisão do design]**
- O painel tem uma página por aluno com:
  - os treinos feitos;
  - a evolução de carga por exercício;
  - o peso e as medidas;
  - as presenças;
  - a ficha atual.
- Tudo respeita a regra de privacidade da seção 5.4: só aparece o que é do período da
  matrícula nessa academia.
- O professor precisa disso para ajustar a ficha.
- Aluno matriculado que ainda não tem ficha vê no app "Sua ficha está sendo preparada",
  com o treino livre disponível.
- Aluno que já tem conta, vinda de outra academia, e recebe convite: o link liga a conta
  existente à nova academia, sem criar outra conta.
- Na primeira versão, cada academia é **uma unidade**. Redes com várias unidades ficam
  para depois. As tabelas não devem impedir agrupar academias numa rede no futuro.

### 5.6 Presença **[decidido]**
Conta como presença do dia o aluno **começar um treino no app** ou **escanear o QR code**
da entrada da academia, o que acontecer primeiro.

**[decisão do design]**
- O QR code é fixo por academia e fica disponível para imprimir no painel.
- Ele pode ser fotografado e escaneado de casa. Essa fraude é aceitável na primeira
  versão. Um QR que muda sozinho fica para depois.
- A presença criada sem internet é enviada quando a conexão voltar, com a data e hora
  reais em que aconteceu.

### 5.7 Alunos sumidos **[proposta]**
- Aluno sumido é aquele com matrícula ativa e **7 dias ou mais sem presença**. Cada
  academia pode mudar esse número.
- O painel mostra a lista com nome, dias sem vir, último treino, professor e telefone.
- Um botão abre o **WhatsApp** do aluno (link `wa.me`) com uma mensagem pronta, que a
  academia pode editar.

**[decisão do design]**
- Na lista, a equipe marca "já chamei", com data, para duas pessoas não ligarem para o
  mesmo aluno.
- Aluno recém-cadastrado que ainda não treinou também aparece, contando os dias a partir
  do cadastro. Os primeiros dias são os mais críticos.

## 6. Partes técnicas e o que fica a critério de quem constrói

**Decidido**
- Abordagem A.
- Supabase (Postgres, Auth e RLS).
- Hospedagem estática na Vercel.
- O treino continua funcionando sem internet.

**Decisões do design**
- **Estrutura no repositório:**
  - O app do aluno continua na raiz.
  - O painel fica em `/painel/` e reaproveita o CSS e os utilitários do FreakyFit.
  - A administração da plataforma fica em `/admin/`.
- **Sincronização do app do aluno:**
  - O `js/store.js` mantém a cópia local (localStorage + IndexedDB) como hoje.
  - É acrescentada uma fila de envio para o Supabase.
  - Treinos e presenças só são criados pelo aluno e nunca editados por outra pessoa, então
    não há conflito: o envio usa o id gerado no aparelho e ignora duplicados.
  - As fichas só são editadas pelo professor. O app baixa a versão mais nova e guarda uma
    cópia local.
- **Segurança:**
  - Toda tabela com dado de academia tem `academia_id` e regra de acesso (RLS).
  - As regras precisam de testes automáticos que provem que uma academia não lê nem
    escreve dados de outra.
- **Dados de exemplo:**
  - O modo demonstração do FreakyFit sai do app do aluno.
  - Uma academia de demonstração com dados fictícios serve para apresentar o sistema a
    academias interessadas.

**A critério de quem constrói**
- O desenho exato das tabelas e das funções do Supabase.
- A biblioteca de leitura de QR code. Preferir a API nativa do navegador, com uma
  biblioteca de reserva.
- O layout do painel, desde que siga o visual do FreakyFit.
- Como migrar os dados locais de quem já usa o FreakyFit sozinho. É desejável oferecer a
  importação do histórico local na primeira entrada com conta, mas não é obrigatório.
- A ordem de construção, desde que a primeira entrega útil seja o caminho completo:
  cadastrar academia, convidar aluno, professor monta ficha, aluno treina e a presença
  aparece no painel.
