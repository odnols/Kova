(() => {
  "use strict";
  const roles = { solicitador: "Solicitador", comprador: "Comprador", administrador: "Administrador", fornecedor: "Fornecedor" };
  const commentText = (comment) => {
    if (comment.tipo !== "sistema") return comment.texto;
    const cancellation = /^(AF|OS) (\d+) cancelado para (\d{4}-\d{2}-\d{2}) por (.+)\.$/.exec(comment.texto);
    const updated = /^Data de cancelamento atualizada para (\d{4}-\d{2}-\d{2}) por (.+)\.$/.exec(comment.texto);
    if (!cancellation && !updated) return comment.texto;
    const date = window.OrderData.formatDate(cancellation ? cancellation[3] : updated[1]);
    if (date === "Data inválida") return comment.texto;
    return cancellation
      ? `${cancellation[1]} ${cancellation[2]} cancelada em ${date} por ${cancellation[4]}.`
      : `Data de cancelamento atualizada para ${date} por ${updated[2]}.`;
  };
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
      text.textContent = commentText(comment);
      entry.append(date, text);
      list.appendChild(entry);
    });
  };
  window.CommentUI = Object.freeze({ render });
})();
