# Sistema de Pedidos

Site estático com API Node.js e MongoDB. O GitHub Pages hospeda somente o site; a API precisa de hospedagem separada e HTTPS.

## Páginas e dados

- `index.html`: consulta de pedidos por código do fornecedor.
- `criar.html`: criação e edição dos pedidos.
- `pedido.html`: prazos, mensagens e notas fiscais.
- `server/`: API e acesso ao MongoDB. O arquivo antigo `data/pedidos.json` não é importado nem usado pela aplicação.

## Configuração da API

1. Instale Node.js 20 ou superior e execute `npm install`.
2. Crie um banco MongoDB vazio, configure a rede e um usuário de banco com as permissões necessárias. Não compartilhe nem publique a URI.
3. Copie `.env.example` para `.env` localmente e preencha `MONGODB_URI`, `MONGODB_DB` e `ALLOWED_ORIGINS`. `ALLOWED_ORIGINS` contém as origens completas do site, separadas por vírgula, sem caminhos ou barra final, por exemplo `https://usuario.github.io`. Para desenvolvimento, sirva o site por HTTP e inclua sua origem, por exemplo `http://localhost:5500`.
4. Execute `npm start`. A API cria os índices necessários na inicialização; erros de conexão impedem a inicialização.
5. Em produção, configure as mesmas variáveis no provedor de hospedagem da API. Use HTTPS e configure `TRUST_PROXY` com a quantidade exata de proxies confiáveis entre o cliente e a API; deixe `0` se a API receber conexões diretamente.
6. Altere `window.API_BASE_URL` em `js/config.js` para a URL HTTPS pública da API, sem barra final. Esse endereço é público; não inclua credenciais nele.
7. Em **Settings → Pages**, selecione **GitHub Actions**. O workflow publica somente as páginas e os arquivos CSS/JavaScript a cada push para `main`, sem a API e o JSON antigo.

A limitação de tentativas de login é por IP e por processo. Em hospedagens com múltiplas instâncias, configure limitação compartilhada no proxy ou provedor; configure o proxy confiável corretamente para não bloquear usuários indevidamente.

Execute `npm test` para verificar a API. Para incluir o teste de persistência real, defina `TEST_MONGODB_URI` apontando para um servidor MongoDB de teste isolado; o teste cria e remove um banco temporário próprio.

## Contas e permissões

Um administrador com acesso seguro ao ambiente da API cria as contas individualmente usando um terminal interativo conectado ao mesmo banco:

```powershell
npm run create-user -- usuario solicitador
npm run create-user -- usuario comprador
npm run create-user -- usuario fornecedor CODIGODE16DIGITOS
```

Para fornecedores, substitua `CODIGODE16DIGITOS` pelo código hexadecimal real. Informe a senha quando solicitado, sem colocá-la no comando, no repositório ou em mensagens. Ela deve ter entre 12 e 128 caracteres. A criação e administração de contas é feita pelo terminal do administrador, não pela página pública.

- Sem login: consulta apenas os pedidos associados ao código informado; mensagens e notas fiscais não são disponibilizadas.
- Solicitador: cria pedidos e envia mensagens. A tela de criação exige uma sessão válida de solicitador ou comprador.
- Comprador: cria e edita pedidos, altera status e envia mensagens.
- Fornecedor: acessa apenas os pedidos vinculados ao código de sua conta, altera prazos, envia mensagens e anexa notas fiscais PDF ou XML de até 5 MB.

Todos os usuários autenticados que podem acessar um pedido podem baixar suas notas fiscais. O código de fornecedor é um filtro, não uma senha: qualquer pessoa que o conheça pode consultar os dados públicos do fornecedor. Não inclua dados sigilosos nessa consulta. As sessões expiram após oito horas. Alterações concorrentes de pedidos são recusadas quando a versão está desatualizada; recarregue antes de tentar novamente.

O código do fornecedor usa os primeiros 16 caracteres hexadecimais do SHA-256 do tipo e do CPF/CNPJ normalizado e pode ser copiado no cadastro. O documento é usado somente no navegador e não é incluído no banco.

O campo de documento formata números como CPF até 11 dígitos e como CNPJ a partir do 12º; letras também acionam o formato de CNPJ.

## Campos e cálculos

- Cada pedido possui fornecedor, número da AF e status (`em aberto` ou `concluido`).
- O código hexadecimal é determinístico: pedidos com o mesmo CPF/CNPJ normalizado recebem o mesmo código.
- Na consulta, use o código hexadecimal de 16 caracteres para filtrar os pedidos daquele fornecedor, ou abra `index.html?code=CODIGO` para aplicar o filtro ao carregar a página. O filtro de status permite exibir pedidos em aberto ou finalizados.
- Cada pedido possui prazo de entrega (`data_entrega`).
- O prazo é estimado em sete dias úteis a partir do dia seguinte à data do pedido, excluindo sábados, domingos e feriados nacionais, inclusive a Paixão de Cristo. Pontos facultativos e feriados estaduais e municipais não são considerados.
- O prazo pode ser alterado manualmente. Ao mudar a data do pedido, a estimativa é recalculada; ao abrir um pedido para edição, o prazo salvo é preservado até a data ser alterada.
- Os feriados nacionais estão definidos no código e precisam ser atualizados caso a legislação mude. O calendário segue as datas nacionais do [governo federal para 2026](https://www.gov.br/gestao/pt-br/assuntos/noticias/2025/dezembro/confira-o-calendario-oficial-de-feriados-nacionais-e-pontos-facultativos-em-2026).
- Pedidos em aberto com prazo anterior à data atual ficam destacados em vermelho quando a consulta está filtrada pelo código do fornecedor.
- Cada item guarda quantidade total, quantidade entregue e valor unitário.
- Na edição, o botão ✓ ao lado de cada item preenche a quantidade entregue com a quantidade total; o status do pedido continua sendo alterado separadamente.
- O valor total é quantidade total × valor unitário.
- O valor entregue é quantidade entregue × valor unitário.
- O valor em aberto é valor total − valor entregue.
- A quantidade entregue deve estar entre zero e a quantidade total.
- As mensagens e notas são acessadas em **Detalhes**. As mensagens registram usuário e horário e não atualizam em tempo real; recarregue a página para ver mensagens novas.

Exemplo resumido do formato:

```json
[
  {
    "id": "PED-000001",
    "data": "2026-12-03",
    "descricao": "Pedido de materiais",
    "fornecedor": "Fornecedor Exemplo",
    "codigo_fornecedor": "d98e3e7d2ab30f5b",
    "AF": "AF 2026",
    "data_entrega": "2026-12-20",
    "status": "em aberto",
    "comentarios": [
      {
        "texto": "Entrega parcial recebida.",
        "autor": "usuario",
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

Os dados básicos de pedidos são públicos para quem conhecer o código do fornecedor. O workflow não publica `data/pedidos.json` no Pages, mas o arquivo continua acessível no histórico e no repositório se este for público. Não publique informações pessoais ou sigilosas.

O SHA-256 não é anonimização: códigos derivados de CPF podem ser descobertos por tentativa e comparação. Prefira usar CNPJ. Se o uso de CPF for necessário, avalie se o repositório e os pedidos podem ficar públicos antes de publicar.
