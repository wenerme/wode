// Built with ../ast/parser.peggy to share the query grammar and AST construction.
QueryMain = _ q:QueryStatement _ ";"? _ EOF {
  // Check AST nodes so text in names, strings and comments doesn't match.
  // Use a stack to handle deep expression chains, as in numberParams.
  const stack = [q];
  while (stack.length) {
    const node = stack.pop();
    if ((node.type === "Select" || node.type === "SetOp" || node.type === "QueryGroup") && node.into) {
      error("INTO is not allowed in query-only parsing");
    }
    if (node.type === "Select" && node.locking?.length) {
      error("Locking clauses are not allowed in query-only parsing");
    }
    if (node.type === "Binary" && node.op === ":=") {
      error("Variable assignment is not allowed in query-only parsing");
    }
    for (const child of Object.values(node)) if (child && typeof child === "object") stack.push(child);
  }
  return numberParams(q);
}
