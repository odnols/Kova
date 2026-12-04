# Kovarex

Site estático com API Node.js e MongoDB. O GitHub Pages hospeda somente o site; a API precisa de hospedagem separada e HTTPS.

## Páginas e dados

- `index.html`: página inicial; links com código do fornecedor direcionam à consulta pública.
- `pages/pedidos/pedidos.html`: consulta de pedidos para usuários autenticados ou por código do fornecedor na URL.
- `pages/pedidos/criar.html`: criação e edição dos pedidos.
- `pages/pedidos/pedido.html`: prazos, mensagens e notas fiscais.
- `pages/adm/usuarios.html`: revisão de cadastros pendentes por moderadores.
- `pages/adm/cadastros.html`: guias de licitações, itens, unidades de medida e departamentos; a guia de usuários leva à revisão de cadastros.
- `config/config.js`: configuração do endereço da API. Os scripts e estilos ficam em `js/` e `css/`.
- A API e o acesso ao MongoDB ficam no projeto irmão `KovAPI`; a aplicação não usa um arquivo JSON local de pedidos.

## Configuração e publicação do site

1. Configure e hospede o projeto separado `KovAPI` conforme o README dele, usando MongoDB Atlas ou replica set para as transações e permitindo a origem deste site em `ALLOWED_ORIGINS`.
2. Altere `window.API_BASE_URL` em `config/config.js` para a URL HTTPS pública da API, sem barra final. Esse endereço é público; não inclua credenciais nele. Para desenvolvimento local, sirva o site por HTTP e use a URL local da API.
3. Em **Settings → Pages**, selecione **GitHub Actions**. O workflow publica somente as páginas e os arquivos CSS/JavaScript a cada push para `main`, sem a API e o JSON antigo.

## Contas e permissões

Um administrador cria as contas de comprador no projeto `KovAPI`, conforme as instruções de seu README. Novos solicitadores e fornecedores podem solicitar uma conta na janela de login; ela só permite acesso após aprovação de um administrador em **Cadastros**.

Use **Entrar** para abrir a janela de login sobre a página atual.
Ao entrar, o site aguarda até 30 segundos pela inicialização da API antes de enviar as credenciais. A API atualizada deve ser publicada antes do site.
Use **Modo escuro** na navegação para alternar o tema; a preferência fica salva no navegador.

O administrador deve verificar a identidade e, para fornecedores, o vínculo com o código informado por um canal confiável antes de aprovar: conhecer o código não comprova a identidade. Cadastros recusados não permitem acesso e devem ser tratados pelo administrador da API.

Em **Cadastros**, compradores e administradores gerenciam os departamentos, cadastram unidades e itens e configuram licitações. Departamentos vinculados a usuários ou licitações não podem ser excluídos. Solicitadores selecionam ao menos um departamento no cadastro; o comprador pode alterar a seleção ao aprovar. Cadastre departamentos antes de receber solicitações. Contas antigas sem departamento permanecem acessíveis, mas precisam ter departamentos vinculados para criar pedidos; solicitações antigas de solicitador devem receber departamentos na aprovação.

A pesquisa em **Cadastros** reúne resultados de todas as guias em blocos, incluindo locais de entrega e solicitações de cadastro pendentes. Abra a guia correspondente para editar os registros.

As listas de licitações, itens, unidades, locais de entrega e departamentos aparecem em cartões separados dos formulários somente quando houver registros.

Cadastre primeiro as unidades de medida, informando nome e sigla, e depois os itens, com nome abreviado, unidade e descrição completa. Na licitação, adicione cada item, sua quantidade total e os limites individuais dos departamentos; a soma dos limites não pode ultrapassar o total. As quantidades aceitam até três casas decimais. Uma edição da licitação não pode remover um limite ou reduzi-lo abaixo do que já foi solicitado.

Em locais de entrega, informe a descrição com o nome do local, consulte o CEP e informe o número para visualizar o endereço e, quando disponível, a prévia no mapa. A consulta utiliza ViaCEP e OpenStreetMap; se o mapa estiver indisponível, ainda é possível confirmar o endereço encontrado.

- Sem login: consulta apenas os pedidos liberados associados ao código informado na URL; sem código, a página sugere entrar no sistema. Mensagens e notas fiscais não são disponibilizadas.
- Solicitador: cria pedidos e envia mensagens. A tela de criação exige uma sessão válida de solicitador ou comprador.
- Comprador: cria e edita pedidos, altera status e envia mensagens.
- Administrador: possui as mesmas permissões de comprador e é criado pelo comando administrativo da API.
- Fornecedor: acessa apenas os pedidos liberados vinculados ao código de sua conta, altera prazos, envia mensagens e anexa notas fiscais PDF ou XML de até 5 MB, informando o número da nota. Pedidos concluídos continuam disponíveis.

Todos os usuários autenticados que podem acessar um pedido podem baixar suas notas fiscais. O código de fornecedor é um filtro, não uma senha: qualquer pessoa que o conheça pode consultar os dados públicos do fornecedor. Não inclua dados sigilosos nessa consulta. As sessões expiram após oito horas. Alterações concorrentes de pedidos são recusadas quando a versão está desatualizada; recarregue antes de tentar novamente.

O código do fornecedor usa os primeiros 16 caracteres hexadecimais do SHA-256 do tipo e do CPF/CNPJ normalizado e pode ser copiado no cadastro. O documento é usado somente no navegador e não é incluído no banco.

O campo de documento formata números como CPF até 11 dígitos e como CNPJ a partir do 12º; letras também acionam o formato de CNPJ.

## Campos e cálculos

- Na criação, o solicitador seleciona AF (materiais) ou OS (serviços). O número, somente com dígitos, é opcional nesse momento. O pedido começa pendente e não fica disponível para fornecedores ou consulta pública.
- O comprador confirma ou altera o tipo e o número ao liberar o pedido como **Em aberto**, na lista ou nos detalhes. Após a liberação, AF ou OS identifica o pedido nas telas e na URL, inclusive se ele for concluído ou reaberto.
- O ano é o da data do pedido: por exemplo, `26 AF 8235` tem o código `AF8235.2026`. Não são permitidos dois pedidos com o mesmo tipo, número e ano; zeros à esquerda não diferenciam números.
- O identificador interno `PED-...` permanece para preservar links e anexos, e códigos anteriores continuam válidos caso a identificação seja corrigida.
- Pedidos antigos conservam seus status. Os que não têm tipo ou número numérico exigem correção na edição ou na próxima mudança de status, sem presumir AF ou OS.
- O código hexadecimal é determinístico: pedidos com o mesmo CPF/CNPJ normalizado recebem o mesmo código.
- Para a consulta pública, abra `index.html?code=CODIGO` ou `pages/pedidos/pedidos.html?code=CODIGO`, usando o código hexadecimal de 16 caracteres do fornecedor. Usuários autenticados podem filtrar pelo código na consulta. O filtro de status permite exibir pedidos em aberto ou finalizados.
- Cada pedido possui prazo de entrega (`data_entrega`).
- O prazo é estimado em sete dias úteis a partir do dia seguinte à data do pedido, excluindo sábados, domingos e feriados nacionais, inclusive a Paixão de Cristo. Pontos facultativos e feriados estaduais e municipais não são considerados.
- O prazo pode ser alterado manualmente. Ao mudar a data do pedido, a estimativa é recalculada; ao abrir um pedido para edição, o prazo salvo é preservado até a data ser alterada.
- Os feriados nacionais estão definidos no código e precisam ser atualizados caso a legislação mude. O calendário segue as datas nacionais do [governo federal para 2026](https://www.gov.br/gestao/pt-br/assuntos/noticias/2025/dezembro/confira-o-calendario-oficial-de-feriados-nacionais-e-pontos-facultativos-em-2026).
- Pedidos em aberto com prazo anterior à data atual ficam destacados em vermelho quando a consulta está filtrada pelo código do fornecedor.
- Cada item guarda quantidade total, quantidade entregue e valor unitário.
- Novos pedidos exigem licitação e departamento; o solicitador escolhe entre os departamentos vinculados à sua conta e os itens com limite naquele pregão. A quantidade solicitada é descontada desde a criação, inclusive para pedidos pendentes ou concluídos. A API valida o saldo em transação, inclusive em solicitações concorrentes e edições. Licitação e departamento de um pedido vinculado não podem ser alterados na edição; a redução de quantidade libera saldo. Pedidos antigos sem esses vínculos permanecem editáveis, mas não consomem saldos de licitações.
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
