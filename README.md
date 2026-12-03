# Sistema de Pedidos — GitHub Pages

Aplicação estática para cadastrar, consultar e acompanhar pedidos, sem API ou servidor.

## Páginas e dados

- `site/index.html`: consulta, edição, status, pesquisa por código do fornecedor e valores agregados.
- `site/criar.html`: cadastro e edição de pedidos, incluindo fornecedor, código hexadecimal, AF, prazo e quantidades entregues.
- `site/data/pedidos.json`: arquivo publicado que contém os registros.

## Publicar no GitHub Pages

1. Envie este projeto para um repositório GitHub com a branch `main`.
2. Em **Settings → Pages → Build and deployment**, selecione **GitHub Actions** como origem.
3. O workflow `.github/workflows/pages.yml` publica a pasta `site/` a cada push para `main`.

## Cadastrar, editar ou alterar status

1. Cadastre ou edite um pedido; o formulário baixa o arquivo atualizado `pedidos.json`.
2. Na consulta, use os botões **Concluído** ou **Em aberto**; a alteração também baixa o JSON atualizado.
3. Substitua `site/data/pedidos.json` pelo arquivo baixado e publique o commit na branch `main`.

O GitHub Pages não grava alterações automaticamente. Publique cada arquivo atualizado antes de iniciar uma nova alteração, para evitar perder mudanças ou gerar números de pedido repetidos.

O código do fornecedor usa os primeiros 16 caracteres hexadecimais do SHA-256 do tipo e do CPF/CNPJ normalizado e pode ser copiado no cadastro. O documento é usado somente no navegador e não é incluído no JSON. Para pedidos antigos sem código, edite o pedido e informe o CPF/CNPJ para gerar o código. Arquivos antigos com códigos de 64 caracteres devem ser atualizados para conter somente os primeiros 16 caracteres antes de serem publicados.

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
- Os comentários são registrados no formulário de cadastro ou edição, com data e hora, e incluídos no JSON ao salvar. Para compartilhá-los, publique o arquivo atualizado; não há atualização em tempo real nem identificação automática do autor.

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

GitHub Pages não oferece armazenamento de escrita nem autenticação para proteger os arquivos publicados. Os pedidos, seus comentários e o próprio JSON ficam públicos para quem puder acessar o site/repositório. Não publique informações pessoais, sigilosas ou dados que não devam ser públicos.

O SHA-256 não é anonimização: códigos derivados de CPF podem ser descobertos por tentativa e comparação. Prefira usar CNPJ. Se o uso de CPF for necessário, avalie se o repositório e os pedidos podem ficar públicos antes de publicar.
