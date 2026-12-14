# Kovarex

Site estático com API Node.js e MongoDB. O GitHub Pages hospeda somente o site; a API precisa de hospedagem separada e HTTPS.

## Páginas e dados

- `index.html`: página inicial; links com código do fornecedor direcionam à consulta pública.
- `pages/pedidos/pedidos.html`: consulta de pedidos para usuários autenticados ou por código do fornecedor na URL.
- `pages/pedidos/criar.html`: criação e edição dos pedidos.
- `pages/pedidos/pedido.html`: prazos, mensagens e notas fiscais.
- `pages/alterar-senha.html`: troca obrigatória da senha após aprovação da recuperação.
- `pages/redefinir-senha.html`: orientação para solicitar recuperação com aprovação.
- `pages/adm/cadastros.html`: guias de licitações, itens, unidades de medida e departamentos; a guia de usuários reúne solicitações pendentes e contas aprovadas.
- `config/config.js`: configuração do endereço da API. Os scripts e estilos ficam em `js/` e `css/`.
- A API e o acesso ao MongoDB ficam no projeto irmão `KovAPI`; a aplicação não usa um arquivo JSON local de pedidos.

## Configuração e publicação do site

1. Configure e hospede o projeto separado `KovAPI` conforme o README dele, usando MongoDB Atlas ou replica set para as transações e permitindo a origem deste site em `ALLOWED_ORIGINS`.
2. Altere `window.API_BASE_URL` em `config/config.js` para a URL HTTPS pública da API, sem barra final. Esse endereço é público; não inclua credenciais nele. Para desenvolvimento local, sirva o site por HTTP e use a URL local da API.
3. Em **Settings → Pages**, selecione **GitHub Actions**. O workflow publica o site e o modelo de importação a cada push para `main`, sem a API e o JSON antigo.

## Contas e permissões

Um administrador cria as contas de comprador no projeto `KovAPI`, conforme as instruções de seu README. Novos solicitadores e fornecedores podem solicitar uma conta na janela de login; ela só permite acesso após aprovação de um administrador em **Cadastros**.

Use **Entrar** para abrir a janela de login sobre a página atual.
Ao entrar, o site aguarda até 30 segundos pela inicialização da API antes de enviar as credenciais. A API atualizada deve ser publicada antes do site.
Use o ícone de tema na navegação para alternar entre os modos claro e escuro; a preferência fica salva no navegador.
Ao rolar uma página longa, a navegação permanece compacta no topo e oferece **Voltar ao topo**.
Na barra superior, o símbolo azul leva ao início; em telas estreitas, os botões podem ocupar mais de uma linha.

Cada conta nova exige um e-mail exclusivo, distinto do campo de contato da empresa. As senhas devem ter ao menos 8 caracteres, com letras, números e símbolos. Em **Esqueci minha senha**, o solicitante recebe um código na tela e deve informá-lo pessoalmente a um comprador ou administrador; o código também aparece no ticket em **Cadastros**. Após a aprovação, o código permite um login temporário e a troca de senha é obrigatória. A aprovação encerra as sessões existentes. Contas antigas sem e-mail precisam que um comprador ou administrador o cadastre no quadro **Usuários aprovados** em **Cadastros**, após confirmar a identidade; apenas administradores podem alterar o e-mail de contas administradoras. Alterar o e-mail cancela solicitações pendentes.

Em **Usuários aprovados**, filtre as contas por tipo e use **Editar** para bloquear, desbloquear ou excluir uma conta. O bloqueio impede o login e encerra as sessões; a exclusão preserva o histórico e reserva o nome de usuário. Apenas administradores podem bloquear ou excluir administradores, e ninguém pode bloquear ou excluir a própria conta. Publique a API atualizada antes do site.

O administrador deve verificar a identidade e o vínculo do representante com o fornecedor por um canal confiável antes de aprovar: conhecer o CPF ou CNPJ não comprova a identidade. O fornecedor precisa estar previamente cadastrado; vários representantes podem ser vinculados ao mesmo fornecedor. Cadastros recusados não permitem acesso e devem ser tratados pelo administrador da API.

Ao solicitar acesso como representante, informe endereço, telefone e e-mail; CEP, número e complemento são opcionais. Ao informar o CEP completo, o ViaCEP preenche o endereço, que pode ser corrigido manualmente. Esses dados ficam pendentes até a aprovação e, quando aprovados, substituem os dados correspondentes no fornecedor. Solicitações antigas sem dados adicionais não alteram o cadastro do fornecedor.

Em **Cadastros**, compradores e administradores gerenciam os departamentos, cadastram unidades e itens e configuram licitações. A lista oferece acesso aos pedidos quando já existe algum vinculado à licitação. Após o login, solicitadores, compradores e administradores veem as licitações cadastradas e seus prazos na página inicial. Departamentos vinculados a usuários, limites de licitações ou pedidos não podem ser excluídos. Solicitadores selecionam ao menos um departamento no cadastro; o comprador pode alterar a seleção ao aprovar. Cadastre departamentos antes de receber solicitações. Contas antigas sem departamento permanecem acessíveis, mas precisam ter departamentos vinculados para criar pedidos; solicitações antigas de solicitador devem receber departamentos na aprovação.

Um departamento pode ter um endereço padrão entre os locais de entrega cadastrados e uma das quatro cores disponíveis. Ao criar um pedido ou dispensa, escolher o departamento preenche esse endereço, mas o solicitador pode selecionar outro. Um local definido como padrão não pode ser excluído enquanto estiver vinculado. Cores antigas fora da paleta precisam ser substituídas ao editar o departamento. Publique a API e o site atualizados em conjunto.

Na página inicial, pesquise licitações por nome ou número e use **Ver itens** para consultar todos os itens por fornecedor, incluindo quantidades licitadas, preços e itens desertos. O número da licitação aparece abaixo do título quando informado. O ícone **(i)** entre descrição e unidade mostra a descrição completa ao passar o mouse ou receber foco; o total da ATA aparece abaixo dos itens de cada fornecedor. **Iniciar pedido** abre a criação com a selecionado quando ele estiver disponível para a conta; escolha o departamento e os itens autorizados. Licitações expiradas, incompletas ou sem itens autorizados não permitem iniciar pedidos. Publique a API atualizada junto com o site.

Em **Cadastros → Licitações → Dados gerais**, o número do pregão é opcional e pode ser informado ou alterado no formato número/ano, como `010/2026`. Publique a API atualizada antes do site.

Ao deslocar horizontalmente uma lista de itens, as listas dos demais fornecedores e de itens desertos acompanham até o limite de rolagem de cada uma.

Na consulta de pedidos, a pílula da AF/OS identificada abre seus detalhes, que exigem login. Nos detalhes e na edição, o título dos itens identifica a AF ou OS; pedidos sem tipo definido usam **Itens do pedido**. O atalho de edição também identifica a AF ou OS, mantendo **Editar AF/OS** quando o tipo não está definido. Pedidos em aberto que necessitam coleta exibem o aviso verde **Necessita coleta, verificar detalhes** no lugar do prazo de entrega; a pílula azul continua identificando a AF ou OS. Ao ativar a coleta na edição, os dados de endereço cadastrados do fornecedor são sugeridos quando disponíveis; confira e edite os campos antes de salvar. Um endereço de coleta já preenchido é preservado. Cada AF exibe somente seu valor em aberto; na exibição agrupada por fornecedor, os valores dos itens da AF também são limitados ao valor em aberto. Os indicadores gerais e as OS mantêm os demais valores. Cada item exibe seu lote e número quando disponíveis. Passe o mouse ou foque **(i)** para ver a descrição completa dos itens vinculados ao catálogo. Em pedidos antigos sem vínculo ou descrição completa cadastrada, é mostrado o texto salvo no pedido. Publique a API atualizada antes do site.

Compradores e administradores podem excluir uma dispensa aprovada nos detalhes do pedido; essa ação também exclui todas as AF/OS geradas e os documentos originais. A exclusão é recusada se a dispensa ou algum pedido vinculado tiver entregas, notas fiscais ou histórico de cancelamento.

Em **Pedidos**, o campo de pesquisa reúne número, descrição, AF/OS, nome do fornecedor, código e CPF/CNPJ; o filtro de status continua aplicado aos resultados e inclui **Cancelado**. Códigos curtos de compartilhamento diferenciam maiúsculas de minúsculas. Sem login, abra um link público para consultar o fornecedor e use o campo para pesquisar nos pedidos públicos carregados.

Os pedidos cancelados continuam na lista e na contagem, mas seus valores não entram nos indicadores financeiros, independentemente do filtro aplicado.
Nos detalhes, um aviso informa que pedidos cancelados não devem ser entregues.
Mensagens antigas de cancelamento são exibidas com a data por extenso, sem alterar o histórico armazenado. Publique a API atualizada para aplicar o formato aos novos eventos.

Na atualização das quantidades entregues, fornecedores também podem consultar lote, item e descrição completa pelo ícone **(i)**.

Nos detalhes da AF/OS, a guia **Itens** lista todos os itens e o status; **Local de entrega e anexos** reúne o endereço e os arquivos do pedido. Compradores e administradores podem anexar um PDF da AF/OS de até 5 MB e excluí-lo para substituição. Solicitadores e fornecedores com acesso ao pedido podem visualizá-lo em outra aba; permita pop-ups. Publique a API atualizada antes do site.

As informações de item exibem a descrição completa e, quando cadastrada, a unidade de medida em destaque abaixo. Itens antigos sem esses dados mantêm a descrição disponível no pedido.

A guia **Entregas** agrupa pedidos em aberto por local de entrega, excluindo pedidos-pai e documentos não identificados. Solicitadores veem os pedidos de seus departamentos, fornecedores os de seu fornecedor e compradores todos; pedidos sem local cadastrado aparecem em **Endereço não informado**. Os cartões de AF mostram até três itens com lote, número e quantidade e indicam quantos itens restantes existem; os cartões de OS mostram todos os itens. O link abre os detalhes. Cada AF mostra seu valor em aberto, e o total do endereço soma os valores em aberto das AFs exibidas, sem incluir OS. Em cada endereço, **Ver em lista** mostra somente as AFs em aberto, sem itens, e a soma de seus valores em aberto; **Voltar aos cartões** restaura a visualização normal. Compradores podem editar AF/OS elegíveis pelos detalhes. Publique a API atualizada antes do site.

A pesquisa em **Cadastros** reúne resultados em blocos, incluindo locais de entrega e solicitações de cadastro pendentes. Use **Editar** no resultado para abrir o registro correspondente; solicitações pendentes têm a ação **Analisar**.

Nos formulários de **Cadastros**, use **Descartar alterações** para limpar os campos e sair da edição sem salvar. Caso haja alterações, será solicitada confirmação. Nas solicitações de solicitador, a mesma ação limpa os departamentos selecionados sem enviar uma decisão.

Naturezas de itens podem ter um emoji opcional, exibido junto à natureza e aos itens vinculados na pesquisa e nas opções de natureza do cadastro de itens, inclusive ao cadastrar um item durante uma dispensa. Publique a API atualizada antes do site.

Ao passar o mouse sobre o ícone **(i)** dos itens, a descrição acompanha o cursor até sair do ícone. Para percorrer uma descrição longa, use a roda do mouse sobre o ícone. Ela também pode ser consultada pelo teclado; na pesquisa de itens da dispensa, clique no ícone para manter a descrição aberta.

No cadastro manual de itens, selecione o tipo **Material**, **Serviço** ou **Patrimônio**. Itens antigos e importados sem tipo precisam ser classificados ao serem editados. Publique a API e o site atualizados em conjunto.

Na guia **Usuários**, solicitações aguardando aprovação aparecem com status amarelo e contas aprovadas com status verde.

As listas de licitações, itens, unidades, locais de entrega, fornecedores e departamentos aparecem em cartões separados dos formulários e mostram os 10 cadastros mais recentes. A pesquisa superior continua consultando todos os registros.

Cadastre naturezas de itens na guia **Naturezas de itens** e selecione uma natureza opcional no cadastro do item. Itens antigos e importados permanecem sem natureza até serem editados. Naturezas vinculadas a itens não podem ser excluídas. Publique a API atualizada antes do site.

Cadastre fornecedores com nome, CPF ou CNPJ, endereço, telefone e e-mail; CEP, número e observação são opcionais. CPF e CNPJ são formatados durante a digitação. Ao informar o CEP completo, o ViaCEP preenche o endereço; confira-o e informe número e complemento. Caso o CEP não tenha logradouro ou a consulta falhe, preencha o endereço manualmente. A lista destaca fornecedores sem representante aprovado. A prévia usa o endereço, CEP e número informados e consulta o OpenStreetMap. Contas antigas de fornecedor só podem acessar o sistema após o cadastro do fornecedor correspondente ao seu código; contas antigas cujo código não corresponda a um fornecedor cadastrado precisam solicitar uma nova conta com o documento correto.

Na lista de fornecedores, **Ver representantes** mostra as contas aprovadas. Fornecedores com pregões, pedidos, representantes ou solicitações pendentes não podem ser excluídos. Os botões de exclusão dos cadastros ficam desativados enquanto houver vínculos; a API confere novamente antes de excluir. Publique a API atualizada antes do site.

Cadastre primeiro as unidades de medida e os produtos. Na licitação, informe a data de expiração e, para cada item com vencedor, lote, número, marca, preço unitário, fornecedor e quantidade total. Na guia **ATAs**, informe opcionalmente a data de expiração da ATA de cada empresa vencedora vinculada. Por padrão, inclusive nas licitações já cadastradas, todos os departamentos compartilham o saldo de cada item. Para restringir quantidades, ative **Definir limites por departamento** e informe os departamentos e limites de cada item com vencedor. A tela mostra a quantidade distribuída e a ainda não distribuída; departamentos sem limite não podem solicitar o item. Ao ativar essa opção, os limites precisam cobrir as quantidades já solicitadas por cada departamento; ao desativá-la, os limites ficam salvos, mas deixam de ser aplicados. A soma dos limites não pode ultrapassar o total, e o total não pode ser reduzido abaixo da quantidade já utilizada. Quantidades de itens devem ser inteiras em cadastros, pedidos, entregas, cancelamentos e importações; preços aceitam centavos. Valores fracionários antigos não são arredondados automaticamente e devem ser regularizados ao editar.

A marca pertence ao item da licitação, podendo variar para o mesmo produto. Para manter um item deserto, deixe o fornecedor vazio; marca, preço e limites são opcionais e o item não pode ser usado em pedidos. Um item já utilizado não pode ser alterado para deserto. Novos lotes usam vencedores por item; ao editar, a modalidade dos itens existentes é preservada e novos itens seguem a modalidade dos itens com vencedor no mesmo lote. Um lote com vencedor único exige o mesmo fornecedor para todos os itens com vencedor. O mesmo produto pode aparecer em itens distintos com saldos separados. Ao editar licitações antigas, informe a data de expiração e complete as marcas dos itens com vencedor.

Em **Importações**, compradores e administradores podem baixar um modelo Excel para pregões, fornecedores ou itens e importar arquivos `.xlsx` de até 5 MB. Pregões aceitam até 1000 itens, enviados em blocos de até 200 com uma confirmação e salvos integralmente ou não salvos; fornecedores e itens aceitam até 200 registros. Não são aceitos números de item repetidos no mesmo lote, inclusive entre blocos. Um pregão só é considerado duplicado quando nome e número/ano coincidem (desconsiderando diferenças de maiúsculas, espaços e zeros iniciais do número). Cada modelo explica suas colunas na segunda aba; informe CPF/CNPJ e CEP como texto para preservar zeros iniciais. Na planilha de fornecedores, nome e CPF/CNPJ são obrigatórios; se informar algum contato, endereço, telefone e e-mail são obrigatórios. Na de itens, preencha nome abreviado, descrição completa e unidade. Para pregões, informe identificação e número e deixe o lote vazio para usar lote 1. As unidades importadas são normalizadas para singular e comparadas com unidades e siglas já cadastradas para evitar duplicações. Informe a marca na planilha ou na prévia para cada item com vencedor; planilhas antigas sem a coluna de marca também podem ser revisadas. Para itens desertos, deixe fornecedor e CPF/CNPJ vazios. Informe a data de expiração na prévia. Fornecedores e itens também podem ser importados separadamente a partir de PDF de homologação no formato reconhecido; outros layouts podem ser recusados. Cadastros existentes são reutilizados sem alteração. Fornecedores importados sem contato precisam ser completados posteriormente. Pregões importados usam saldo geral por padrão; os limites por departamento podem ser ativados em **Cadastros**.

Na planilha e na prévia de pregões, as colunas seguem esta ordem: lote, item, descrição completa, marca, unidade, quantidade, preço unitário, CPF/CNPJ e fornecedor. Modelos anteriores continuam aceitos.

A barra indica que a prévia ou a importação está em processamento, sem estimativa de percentual. Em **Cadastros**, compradores e administradores podem excluir licitações que não possuam pedidos; produtos e fornecedores cadastrados são preservados. Publique a API atualizada junto com o site para habilitar essas funções.

O nome abreviado dos itens aceita até 100 caracteres e a descrição completa até 2000. Ao importar pregões, a descrição completa é usada como nome abreviado para itens novos, sem cortar uma palavra no limite de caracteres; itens já cadastrados continuam inalterados. Na pesquisa de itens ao criar pedidos, o botão **i** mostra a descrição completa.

Na página inicial, os filtros mostram pregões ativos em **Todos**, aqueles com prazo amarelo ou vermelho em **Expirando em breve**, e expirados ou fracassados em **Encerrados**. A pesquisa por nome ou número é aplicada ao filtro escolhido. Os cartões ocupam no máximo duas linhas, conforme a largura disponível; refine a pesquisa para encontrar os demais. Nos itens do pregão, fornecedores aparecem primeiro e os itens desertos ficam sempre no final.

Em **Cadastros**, os mesmos filtros de situação são aplicados às licitações antes do limite de dez registros. Pregões vencidos com todos os itens desertos aparecem como **Fracassado**; os demais com itens aparecem como **Expirado**, e pregões sem itens são identificados separadamente.

Preços unitários são exibidos com duas casas decimais. Nos campos editáveis, a formatação é aplicada ao sair do campo, sem corrigir automaticamente valores inválidos.

Na data de expiração e depois dela, não é possível criar novos pedidos para a licitação; pedidos existentes continuam editáveis. Licitações antigas sem data também não permitem novos pedidos até serem regularizadas. A data atual considera o fuso de São Paulo.

Na criação de pedidos, os itens de pregão com fornecedor vencedor são listados para o departamento selecionado; o filtro pesquisa nessa lista. Informe apenas quantidades inteiras, dentro do saldo disponível. Saldo e preço unitário são definidos pelo pregão, e somente itens com quantidade maior que zero são enviados. Materiais e patrimônio geram AF; serviços geram OS. Informe os desdobros de cada tipo selecionado: um pedido misto apresenta os dois campos. Ao salvar, a API cria um pedido pai e agrupa sub-pedidos pendentes por fornecedor e tipo, mesmo quando o fornecedor é o mesmo. Itens antigos sem tipo válido devem ser classificados no cadastro antes do pedido. Ao passar o mouse ou focar o ícone (i), a descrição completa e a unidade aparecem. Na dispensa, pesquise itens cadastrados para adicioná-los, informe preço estimado e, se necessário, edite lote e número do item; não há saldo do pregão. O pai e os sub-pedidos se referenciam nos detalhes, mas a lista exibe somente os sub-pedidos; o status do pai é derivado dos filhos. A edição de um pedido existente continua limitada a um fornecedor. A API confere fornecedor e preço ao salvar. Nos cadastros do pregão, as guias Dados gerais, Departamentos vinculados e Itens separam as configurações; sem departamentos selecionados, o pregão fica disponível a todos. Publique a API atualizada antes do site; cadastre os fornecedores e regularize as licitações antes de retomar os pedidos.

Após criar um pedido de pregão, a tela apresenta as comandas individuais de todos os sub-pedidos em um único bloco de texto, com botão para copiar tudo. Cada comanda inclui fornecedor, tipo, pregão e número, departamento, desdobros correspondentes, local de entrega, data de criação, itens e valores, além do total do sub-pedido. Ao colar, use uma fonte monoespaçada, como Courier New, para preservar o alinhamento das colunas. As comandas informam que o pedido está pendente de liberação; nenhuma mensagem é enviada automaticamente. Comandas não são geradas para dispensas nem ao editar pedidos.

Para uma dispensa, selecione essa modalidade no novo pedido e anexe, na criação, o termo de referência, a reserva orçamentária e a formalização de demanda, cada um em PDF de até 5 MB. Se necessário, o solicitador pode cadastrar um item do catálogo na própria tela e selecionar sua natureza opcional entre as já cadastradas. Os preços informados são estimativas. Os documentos e a solicitação ficam disponíveis aos compradores e ao departamento solicitante.

Na criação da dispensa, a descrição resumida do item é exibida em um campo somente leitura, com até 30 caracteres e reticências quando necessário; o texto original é preservado no pedido.

Nos detalhes da dispensa, a guia **Itens** apresenta a tabela e a formalização; **Endereço e anexos** reúne o local de entrega e os documentos. Os documentos abrem para visualização em outra aba; permita pop-ups caso o navegador os bloqueie. A tabela mostra o valor total final e, à direita, o indicador de item fracassado; o ícone **(i)** mostra a descrição completa. As AFs/OSs formalizadas aparecem abaixo, agrupadas por fornecedor.

Na criação de pedidos, informe pelo menos um desdobro inteiro positivo; use **Adicionar desdobro** para incluir outros, sem repetição. Os números podem ser consultados nos detalhes. Na edição geral, pedidos antigos também precisam receber um desdobro. Ao formalizar uma dispensa antiga sem desdobro, o comprador deve informá-lo; os números ficam vinculados à dispensa. Alterações posteriores em um pedido não modificam os demais. Publique a API e o site atualizados em conjunto.

Em **Tabela**, solicitadores e compradores podem consultar pedidos pendentes ou em aberto de um pregão, agrupados por fornecedor e item, com as quantidades solicitadas e seus desdobros por departamento. A tabela respeita o acesso de cada usuário; quantidades e totais por departamento consideram as quantidades originalmente solicitadas, inclusive eventuais cancelamentos. Se os preços unitários diferirem, todos são exibidos. No rodapé de cada fornecedor, o comprador pode informar AF/OS e liberar cada pedido pendente individualmente, junto ao total do departamento; o prazo de entrega é atualizado para sete dias úteis a partir da liberação, seguindo o calendário nacional usado na criação. Publique a API atualizada antes do site para salvar o prazo junto com a liberação.

Os nomes dos departamentos refletem o cadastro atual; se um departamento não estiver disponível no cadastro, é mostrado o nome histórico do pedido.

Na edição de uma AF/OS identificada, o comprador pode alterar o departamento do documento. Para pregões, o departamento de destino deve ter acesso à licitação e saldo para os itens. A alteração não modifica o departamento da dispensa ou dos demais documentos vinculados. Publique a API e o site atualizados em conjunto.

Na tabela, pedidos em aberto exibem o prazo de entrega sob a AF/OS. Quando há atraso, o prazo e a coluna do departamento no respectivo fornecedor são destacados em vermelho; o destaque acompanha os filtros selecionados.

Em **Exibição**, o modo **Editável** separa os itens por fornecedor e permite a liberação dos pedidos. **Condensado** reúne os itens em uma única tabela, em ordem alfabética de lote e item, com os totais por departamento e sem ações, links de AF/OS ou destaques de atraso.

No modo **Editável**, ao deslocar horizontalmente uma tabela, as demais acompanham até o limite de rolagem de cada uma.

O comprador aprova ou indefere a dispensa; uma solicitação indeferida não pode ser reenviada. Após a aprovação, adicione os fornecedores cadastrados e arraste os itens para eles; pelo teclado, selecione o item com Enter e pressione Enter no fornecedor. Itens que não gerarão documento podem ser marcados como fracassados e não podem ser arrastados. Informe os preços finais e os números das AFs/OSs. Quando houver mais de um desdobro para o tipo, selecione uma despesa para cada item: os itens do mesmo fornecedor, tipo e desdobro geram uma única AF/OS, com número próprio. O desdobro desses documentos não pode ser alterado após a formalização. Use **Salvar rascunho** para continuar a distribuição depois; alterações não salvas não são preservadas. Ao encerrar, todos os itens ainda pendentes devem estar distribuídos ou marcados como fracassados; também é possível encerrar uma dispensa com todos os itens fracassados. A geração é feita em conjunto, e os itens fracassados tornam-se definitivos. Cada AF/OS gerada possui link público próprio, exibido nos detalhes. Publique a API e o site atualizados em conjunto.

Dispensas aprovadas permanecem na lista de pedidos para que o comprador possa continuar a formalização.

Cadastros recém-criados ficam disponíveis nas pesquisas da própria página sem recarregá-la. Ao voltar para uma aba aberta de cadastros, criação de pedido ou formalização de dispensa, as opções são atualizadas preservando os dados preenchidos.

Representantes aprovados e solicitadores podem informar as quantidades entregues nos detalhes de AFs/OSs em aberto; solicitadores acessam apenas pedidos de seus departamentos e não alteram quantidade total, preço unitário ou status. Mudanças de quantidade ficam registradas nos comentários com o responsável, item, lote e valores anterior e novo; em pedidos antigos sem lote, o evento indica que ele não foi informado. Alterações feitas pelo fornecedor aparecem como **🏭 Fornecedor**. Pedidos concluídos precisam ser reabertos pelo comprador antes de atualizar entregas. Publique a API e o site atualizados em conjunto.

Após entrar, o ícone de notificações na barra superior mostra eventos novos dos pedidos acompanhados. A criação e as interações registradas iniciam o acompanhamento; representantes acompanham automaticamente pedidos liberados para seu fornecedor. Nos detalhes, ao lado de **Voltar**, use **🔔 Acompanhar** ou **🔕 Não acompanhar**. Pedidos antigos sem criador registrado podem ser acompanhados manualmente. Seus próprios eventos não geram notificações; a leitura é individual, inclusive entre representantes. Passe o cursor sobre uma notificação ou acesse-a pelo teclado para marcá-la como vista; em telas de toque, toque nela. A lista atualiza ao voltar à página e aproximadamente a cada 30 segundos. Eventos anteriores à implantação não geram notificações e quem começa a acompanhar recebe somente eventos posteriores.

O fornecedor pode solicitar o cancelamento parcial ou total das unidades não entregues de cada item. O comprador aprova ou recusa e, ao aprovar, escolhe se o saldo retorna à licitação. O ofício em PDF de até 5 MB pode ser anexado posteriormente no quadro de solicitações. Enquanto houver solicitações pendentes ou aprovadas, a edição geral do pedido preserva seus itens e quantidades; a atualização das entregas continua disponível ao fornecedor.

Em locais de entrega, informe a descrição com o nome do local e o CEP completo para preencher o endereço pelo ViaCEP. Informe número e complemento e confira o endereço; **Buscar** exibe a prévia no OpenStreetMap quando disponível. Se a consulta falhar ou o CEP não tiver logradouro, informe o endereço manualmente. Se o mapa estiver indisponível, ainda é possível confirmar o endereço encontrado. A cidade e a UF retornadas pela consulta são salvas junto ao endereço.
Para editar um local existente, salve as alterações diretamente; não é necessário consultar o CEP novamente.
Na criação e edição, o seletor mostra o nome salvo do local. Nos detalhes da AF/OS, o endereço cadastrado aparece abaixo do nome e é enviado ao OpenStreetMap para exibir uma prévia; a precisão depende do endereço e do serviço. Pedidos antigos sem local ou endereço exibem uma mensagem de indisponibilidade. Para completar cidade e UF de um local antigo, edite o cadastro e consulte novamente o CEP. Se um local antigo tiver o endereço salvo como nome, corrija seu cadastro.

- Sem login: consulta apenas os pedidos liberados associados ao código informado na URL; sem código, a página sugere entrar no sistema. Mensagens e notas fiscais não são disponibilizadas.
- Solicitador: cria pedidos e acessa somente pedidos dos departamentos vinculados à sua conta, independentemente do status, inclusive em Pedidos, Tabela, Entregas, detalhes e notificações. Pedidos antigos sem departamento não aparecem até serem regularizados por um comprador. A tela de criação exige uma sessão válida de solicitador ou comprador. Publique a API atualizada para aplicar a restrição.
- Comprador: cria e edita pedidos, altera status e envia mensagens.
- Na edição, compradores e administradores podem excluir permanentemente pedidos comuns de qualquer status, desde que não tenham entregas, notas fiscais, anexos ou histórico de cancelamento. AFs identificadas geradas por dispensa também podem ser excluídas sob essas condições; os itens retornam à dispensa aprovada para nova formalização. Pedidos-pai, dispensas e OS de dispensa não podem ser excluídos por essa operação. Publique a API atualizada junto com o site.
- Administrador: possui as mesmas permissões de comprador e é criado pelo comando administrativo da API.
- Fornecedor: acessa apenas os pedidos liberados vinculados ao código de sua conta, altera prazos, envia mensagens e anexa notas fiscais PDF ou XML de até 5 MB, informando o número da nota. Pedidos concluídos continuam disponíveis.

Todos os usuários autenticados que podem acessar um pedido podem baixar suas notas fiscais. Sem login, qualquer pessoa com um link de compartilhamento pode consultar os dados públicos correspondentes; compartilhe-o somente com quem deve ter acesso e não inclua dados sigilosos nessa consulta. As sessões expiram após oito horas. Alterações concorrentes de pedidos são recusadas quando a versão está desatualizada; recarregue antes de tentar novamente.

O código interno de identificação do fornecedor usa os primeiros 16 caracteres hexadecimais do SHA-256 do tipo e do CPF/CNPJ normalizado. Ele é diferente do código aleatório de compartilhamento. O CPF ou CNPJ, endereço e contatos são armazenados no cadastro do fornecedor.

O campo de documento formata números como CPF até 11 dígitos e como CNPJ a partir do 12º; letras também acionam o formato de CNPJ.

## Campos e cálculos

- Na criação de pedidos de licitação, o tipo AF ou OS é definido pelos itens e o número ainda não é informado. O pedido começa pendente e não fica disponível para fornecedores ou consulta pública.
- O comprador confirma ou altera o tipo e o número ao liberar o pedido como **Em aberto**, na lista ou nos detalhes. Após a liberação, AF ou OS identifica o pedido nas telas e na URL, inclusive se ele for concluído ou reaberto.
- O ano é o da data do pedido: por exemplo, `2026-AF-8235` identifica o pedido no link e na pesquisa. Não são permitidos dois pedidos com o mesmo tipo, número e ano; zeros à esquerda não diferenciam números.
- O identificador interno `PED-...` permanece para preservar links e anexos, e códigos anteriores continuam válidos caso a identificação seja corrigida.
- Pedidos antigos conservam seus status. Os que não têm tipo ou número numérico exigem correção na edição ou na próxima mudança de status, sem presumir AF ou OS.
- Ao abrir uma AF/OS identificada, um código aleatório único de 10 caracteres é criado para o fornecedor cadastrado, caso ainda não exista. Ele contém números e letras maiúsculas e minúsculas, que devem ser respeitadas. Um código de compartilhamento antigo de 64 caracteres é substituído nessa ocasião e seu link deixa de funcionar; compartilhe o novo link. Clique na pílula ao lado do número para copiar o link de compartilhamento; se a cópia não estiver disponível, copie o endereço exibido manualmente. O link abre `pages/pedidos/pedidos.html?code=CODIGO` e mostra somente os pedidos em aberto e concluídos do fornecedor, inclusive AF/OS de dispensa, sem mensagens, cancelamentos ou notas fiscais. Com sessão de solicitador, a consulta também é limitada aos departamentos da conta; sem sessão, o link permite a consulta pública de todos os pedidos compartilhados do fornecedor. Sem fornecedor cadastrado, a tela informa o erro. Códigos curtos são mais fáceis de adivinhar; não exponha dados sigilosos na consulta pública.
- Na edição de uma AF/OS identificada, o departamento original é selecionado e pode ser alterado; fornecedor, CPF/CNPJ e tipo do documento ficam bloqueados. Um aviso aparece caso o CPF/CNPJ não esteja disponível. A identificação interna não é exibida nas telas. O cabeçalho também mostra a identificação e a pílula de compartilhamento. Os itens existentes não podem ser renomeados nem removidos; seus nomes abreviados preservam a descrição completa. O rodapé identifica o criador como Sistema ou pelo nome do usuário, com o ícone correspondente. Publique a API e o site atualizados em conjunto.
- Links antigos com o código determinístico de 16 caracteres e links individuais de dispensa de 32 caracteres continuam disponíveis com suas regras anteriores. Também é possível usar `index.html?code=CODIGO`. Usuários autenticados podem filtrar por status, incluindo pedidos atrasados. A opção **Atrasado** mostra pedidos em aberto com prazo anterior à data atual. Publique a API e o site atualizados em conjunto.
- Cada pedido possui prazo de entrega (`data_entrega`).
- AFs e OSs identificadas podem receber o status **Cancelado** com a data correspondente. A data aparece nos detalhes e na lista, e o status fica destacado com contorno preto. Ao cancelar um pedido de licitação, o saldo ainda não entregue é liberado; para concluir um pedido cancelado, reabra-o primeiro.
- O prazo é estimado em sete dias úteis a partir do dia seguinte à data do pedido, excluindo sábados, domingos e feriados nacionais, inclusive a Paixão de Cristo. Pontos facultativos e feriados estaduais e municipais não são considerados.
- O prazo pode ser alterado manualmente. Ao mudar a data do pedido, a estimativa é recalculada; ao abrir um pedido para edição, o prazo salvo é preservado até a data ser alterada.
- Os feriados nacionais estão definidos no código e precisam ser atualizados caso a legislação mude. O calendário segue as datas nacionais do [governo federal para 2026](https://www.gov.br/gestao/pt-br/assuntos/noticias/2025/dezembro/confira-o-calendario-oficial-de-feriados-nacionais-e-pontos-facultativos-em-2026).
- Pedidos em aberto com prazo anterior à data atual ficam destacados em vermelho na lista, inclusive quando a consulta está filtrada pelo código do fornecedor.
- Cada item guarda quantidade total, quantidade entregue e valor unitário.
- Pedidos de licitação exigem licitação e departamento; o solicitador escolhe entre os departamentos vinculados à sua conta. No uso geral, a quantidade solicitada por todos os departamentos consome o total do item; com limites ativados, cada departamento usa seu próprio limite. A quantidade é descontada desde a criação, inclusive para pedidos pendentes ou concluídos. Ao indeferir, o saldo não entregue é liberado; quantidades entregues ou canceladas sem devolução continuam consumidas. Reabrir um pedido indeferido valida e reserva o saldo novamente. A API valida o saldo em transação, inclusive em solicitações concorrentes e edições. Licitação e departamento de um pedido vinculado não podem ser alterados na edição; a redução de quantidade libera saldo. Pedidos antigos sem esses vínculos permanecem editáveis, mas não consomem saldos de licitações.
- Na edição, o botão ✓ ao lado de cada item preenche a quantidade entregue com a quantidade total; o status do pedido continua sendo alterado separadamente.
- O valor total é quantidade total × valor unitário.
- O valor entregue é quantidade entregue × valor unitário.
- O valor em aberto é valor total − valor entregue.
- A quantidade entregue deve estar entre zero e a quantidade total.
- Use o puxador **Comentários** na criação ou nos detalhes para abrir o painel lateral. As mensagens registram nome, usuário, perfil e horário; mensagens antigas sem perfil são identificadas como tal. Alterações de prazo, conclusão/reabertura e inclusão de nota geram mensagens do sistema, destacadas em azul. Elas não atualizam em tempo real; recarregue a página para ver mensagens novas. As notas são acessadas em **Detalhes**.

Exemplo resumido do formato:

```json
[
  {
    "id": "PED-000001",
    "data": "2026-12-03",
    "descricao": "Pedido de materiais",
    "fornecedor": "Fornecedor Exemplo",
    "codigo_fornecedor": "d98e3e7d2ab30f5b",
    "AF": "8235",
    "tipo_documento": "AF",
    "identificado": true,
    "codigo_documento": "AF8235.2026",
    "codigos_documento": ["AF8235.2026"],
    "data_entrega": "2026-12-20",
    "status": "em aberto",
    "comentarios": [
      {
        "texto": "Entrega parcial recebida.",
        "autor": "usuario",
        "autor_nome": "Nome do usuário",
        "autor_tipo": "fornecedor",
        "data": "2026-12-03T18:00:00.000Z"
      }
    ],
    "itens": [
      {
        "codigo": 1,
        "descricao": "Teclado USB ABNT2",
        "quantidade": 10,
        "quantidade_entregue": 4,
        "valor_unitario": 45.9,
        "valor_total": 459,
        "valor_entregue": 183.6,
        "valor_aberto": 275.4
      }
    ],
    "total": 459,
    "valor_entregue": 183.6,
    "valor_aberto": 275.4
  }
]
```

## Privacidade e limites

Os dados básicos de pedidos são públicos para quem conhecer o código do fornecedor. O arquivo JSON antigo não é publicado no Pages, mas pode continuar acessível no histórico do repositório. Não publique informações pessoais ou sigilosas.

O SHA-256 não é anonimização: códigos derivados de CPF podem ser descobertos por tentativa e comparação. Prefira usar CNPJ. Se o uso de CPF for necessário, avalie se o repositório e os pedidos podem ficar públicos antes de publicar.
