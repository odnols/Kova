(() => {
  "use strict";
  const roles = { solicitador: "Solicitador", comprador: "Comprador", administrador: "Administrador", fornecedor: "Fornecedor" };
  const render = (list, comments, emptyMessage) => {
    list.replaceChildren();
    if (!comments.length) {
      const empty = document.createElement("p");
      empty.className = "comments-empty";
      empty.textContent = emptyMessage;
      list.appendChild(empty);
      return;
    }
    comments.forEach((comment) => {
      const entry = document.createElement("article");
      entry.className = comment.tipo === "sistema" ? "comment comment-system" : "comment";
      const date = document.createElement("time");
      date.dateTime = comment.data;
      const name = comment.autor_nome || comment.autor || "Usuário";
      const identity = comment.autor && comment.autor_nome && comment.autor !== comment.autor_nome
        ? `${name} (@${comment.autor})` : name;
      const author = comment.categoria === "fornecedor" && comment.tipo === "sistema" ? "🏭 Fornecedor"
        : comment.tipo === "sistema" ? "🤖 Sistema" : `${identity} · ${roles[comment.autor_tipo] || "Perfil não informado"}`;
      date.textContent = `${author} · ${new Date(comment.data).toLocaleString("pt-BR")}`;
      const text = document.createElement("p");
      text.textContent = comment.texto;
      entry.append(date, text);
      list.appendChild(entry);
    });
  };
  window.CommentUI = Object.freeze({ render });
})();
