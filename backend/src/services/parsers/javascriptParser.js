const babelParser = require('@babel/parser');
const BaseParser = require('./parserInterface');

const BABEL_PLUGINS = [
  'jsx',
  'typescript',
  'decorators-legacy',
  'classProperties',
  'dynamicImport',
  'exportDefaultFrom',
  'exportNamespaceFrom',
  'optionalChaining',
  'nullishCoalescingOperator',
];

class JavaScriptParser extends BaseParser {
  get language() {
    return 'javascript';
  }

  async parse(filePath, source) {
    let ast;
    try {
      ast = babelParser.parse(source, {
        sourceType: 'unambiguous',
        allowImportExportEverywhere: true,
        errorRecovery: false,
        plugins: BABEL_PLUGINS,
      });
    } catch (e) {
      return this._err(filePath, e.message);
    }

    const symbols = [];
    traverse(ast.program.body, symbols);
    return this._ok(filePath, symbols);
  }
}

function traverse(nodes, symbols) {
  if (!Array.isArray(nodes)) return;
  for (const node of nodes) {
    if (!node) continue;
    visitNode(node, symbols);
  }
}

function visitNode(node, symbols) {
  const loc = node.loc;
  const start = loc?.start?.line ?? 0;
  const end = loc?.end?.line ?? 0;

  switch (node.type) {
    // ── Functions ──────────────────────────────────────────────────────────
    case 'FunctionDeclaration':
    case 'TSDeclareFunction':
      symbols.push({ kind: 'function', name: node.id?.name ?? '<anonymous>', startLine: start, endLine: end });
      traverse(node.body?.body, symbols);
      break;

    case 'VariableDeclaration':
      for (const decl of node.declarations) {
        const init = decl.init;
        if (init && (init.type === 'FunctionExpression' || init.type === 'ArrowFunctionExpression')) {
          symbols.push({ kind: 'function', name: decl.id?.name ?? '<anonymous>', startLine: start, endLine: end });
          traverse(init.body?.body, symbols);
        }
      }
      break;

    // ── Classes ────────────────────────────────────────────────────────────
    case 'ClassDeclaration':
    case 'ClassExpression':
      symbols.push({ kind: 'class', name: node.id?.name ?? '<anonymous>', startLine: start, endLine: end });
      traverse(node.body?.body, symbols);
      break;

    case 'ClassMethod':
    case 'ClassPrivateMethod':
      symbols.push({ kind: 'function', name: methodName(node), startLine: start, endLine: end });
      traverse(node.body?.body, symbols);
      break;

    // ── Imports ────────────────────────────────────────────────────────────
    case 'ImportDeclaration':
      symbols.push({ kind: 'import', name: node.source.value, startLine: start, endLine: end });
      break;

    // ── Exports ────────────────────────────────────────────────────────────
    case 'ExportNamedDeclaration':
    case 'ExportDefaultDeclaration':
    case 'ExportAllDeclaration': {
      const inner = node.declaration;
      if (inner) {
        const exportName = inner.id?.name ?? (node.type === 'ExportDefaultDeclaration' ? 'default' : '<export>');
        symbols.push({ kind: 'export', name: exportName, startLine: start, endLine: end });
        visitNode(inner, symbols);
      } else if (node.specifiers) {
        for (const spec of node.specifiers) {
          symbols.push({ kind: 'export', name: spec.exported?.name ?? '<export>', startLine: start, endLine: end });
        }
      }
      break;
    }

    // ── Recurse into module body ───────────────────────────────────────────
    default:
      if (node.body && Array.isArray(node.body)) traverse(node.body, symbols);
      else if (node.body?.body) traverse(node.body.body, symbols);
      break;
  }
}

function methodName(node) {
  if (node.key?.type === 'Identifier') return node.key.name;
  if (node.key?.type === 'StringLiteral') return node.key.value;
  return '<method>';
}

module.exports = new JavaScriptParser();
