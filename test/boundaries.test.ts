import test from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import ts from "typescript";

function imports(path: string) {
  const source = ts.createSourceFile(
    path,
    readFileSync(path, "utf8"),
    ts.ScriptTarget.Latest,
  );
  const edges = new Map<string, boolean>();
  function add(value: ts.Node, typeOnly: boolean) {
    if (!ts.isStringLiteral(value) || !value.text.startsWith(".")) return;
    const target = posix.join(posix.dirname(path), value.text);
    edges.set(target, edges.get(target) || !typeOnly);
  }
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node))
      add(node.moduleSpecifier, !!node.importClause?.isTypeOnly);
    if (ts.isExportDeclaration(node) && node.moduleSpecifier)
      add(node.moduleSpecifier, node.isTypeOnly);
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
      add(node.argument.literal, true);
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    )
      add(node.arguments[0], false);
    ts.forEachChild(node, visit);
  }
  visit(source);
  return edges;
}

test("production modules keep side effects at entry points and have no runtime import cycles", () => {
  const graph = new Map<string, string[]>();
  for (const file of globSync([
    "web/**/*.ts",
    "shared/**/*.ts",
    "server/**/*.ts",
  ])) {
    const path = file.replaceAll("\\", "/");
    const importsAtRuntime: string[] = [];
    graph.set(path, importsAtRuntime);
    for (const [target, runtime] of imports(path)) {
      const why = path + " -> " + target;
      assert.ok(!["server/main.ts", "web/app.ts"].includes(target), why);
      const layer = path.split("/")[0];
      assert.ok(
        target.startsWith(layer + "/") || target.startsWith("shared/"),
        why,
      );
      if (target === "server/engine.ts")
        assert.ok(
          path === "server/main.ts" || path.startsWith("server/api/"),
          why,
        );
      if (runtime) importsAtRuntime.push(target);
    }
  }
  const visited = new Set<string>();
  function traverse(file: string, chain: string[]) {
    assert.ok(!chain.includes(file), [...chain, file].join(" -> "));
    if (visited.has(file)) return;
    visited.add(file);
    for (const dep of graph.get(file) ?? []) traverse(dep, [...chain, file]);
  }
  for (const entry of graph.keys()) traverse(entry, []);
});
