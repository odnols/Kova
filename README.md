# Sistema de Pedidos

Site estático com API Node.js e MongoDB. O GitHub Pages hospeda somente o site; a API precisa de hospedagem separada e HTTPS.

## Páginas e dados

- `index.html`: página inicial; links com código do fornecedor direcionam à consulta pública.
- `pages/pedidos/pedidos.html`: consulta de pedidos para usuários autenticados ou por código do fornecedor na URL.
- `pages/pedidos/criar.html`: criação e edição dos pedidos.
- `pages/pedidos/pedido.html`: prazos, mensagens e notas fiscais.
- `pages/adm/usuarios.html`: revisão de cadastros pendentes por moderadores.
- `config/config.js`: configuração do endereço da API. Os scripts e estilos ficam em `js/` e `css/`.
- A API e o acesso ao MongoDB ficam no projeto irmão `KovAPI`; a aplicação não usa um arquivo JSON local de pedidos.

## Configuração e publicação do site

1. Configure e hospede o projeto separado `KovAPI` conforme o README dele, permitindo a origem deste site em `ALLOWED_ORIGINS`.
2. Altere `window.API_BASE_URL` em `config/config.js` para a URL HTTPS pública da API, sem barra final. Esse endereço é público; não inclua credenciais nele. Para desenvolvimento local, sirva o site por HTTP e use a URL local da API.
3. Em **Settings → Pages**, selecione **GitHub Actions**. O workflow publica somente as páginas e os arquivos CSS/JavaScript a cada push para `main`, sem a API e o JSON antigo.

## Contas e permissões

Um administrador cria as contas de comprador no projeto `KovAPI`, conforme as instruções de seu README. Novos solicitadores e fornecedores podem solicitar uma conta na janela de login; ela só permite acesso após aprovação de um administrador em **Cadastros**.

Use **Entrar** para abrir a janela de login sobre a página atual.

O administrador deve verificar a identidade e, para fornecedores, o vínculo com o código informado por um canal confiável antes de aprovar: conhecer o código não comprova a identidade. Cadastros recusados não permitem acesso e devem ser tratados pelo administrador da API.

- Sem login: consulta apenas os pedidos associados ao código informado na URL; sem código, a página sugere entrar no sistema. Mensagens e notas fiscais não são disponibilizadas.
- Solicitador: cria pedidos e envia mensagens. A tela de criação exige uma sessão válida de solicitador ou comprador.
- Comprador: cria e edita pedidos, altera status e envia mensagens.
- Fornecedor: acessa apenas os pedidos vinculados ao código de sua conta, altera prazos, envia mensagens e anexa notas fiscais PDF ou XML de até 5 MB.

Todos os usuários autenticados que podem acessar um pedido podem baixar suas notas fiscais. O código de fornecedor é um filtro, não uma senha: qualquer pessoa que o conheça pode consultar os dados públicos do fornecedor. Não inclua dados sigilosos nessa consulta. As sessões expiram após oito horas. Alterações concorrentes de pedidos são recusadas quando a versão está desatualizada; recarregue antes de tentar novamente.

O código do fornecedor usa os primeiros 16 caracteres hexadecimais do SHA-256 do tipo e do CPF/CNPJ normalizado e pode ser copiado no cadastro. O documento é usado somente no navegador e não é incluído no banco.

O campo de documento formata números como CPF até 11 dígitos e como CNPJ a partir do 12º; letras também acionam o formato de CNPJ.

## Campos e cálculos

- Cada pedido possui fornecedor, número da AF e status (`em aberto` ou `concluido`).
- O código hexadecimal é determinístico: pedidos com o mesmo CPF/CNPJ normalizado recebem o mesmo código.
- Para a consulta pública, abra `index.html?code=CODIGO` ou `pages/pedidos/pedidos.html?code=CODIGO`, usando o código hexadecimal de 16 caracteres do fornecedor. Usuários autenticados podem filtrar pelo código na consulta. O filtro de status permite exibir pedidos em aberto ou finalizados.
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

Os dados básicos de pedidos são públicos para quem conhecer o código do fornecedor. O arquivo JSON antigo não é publicado no Pages, mas pode continuar acessível no histórico do repositório. Não publique informações pessoais ou sigilosas.

O SHA-256 não é anonimização: códigos derivados de CPF podem ser descobertos por tentativa e comparação. Prefira usar CNPJ. Se o uso de CPF for necessário, avalie se o repositório e os pedidos podem ficar públicos antes de publicar.
