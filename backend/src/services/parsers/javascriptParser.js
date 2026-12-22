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
    const links = []
    function walk(n) {
      if (!n || typeof n !== 'object') return
      const line = n.loc?.start.line
      const add = data => links.push({line,...data})
      if (n.source?.type === 'StringLiteral' && /^(Import|Export)/.test(n.type)) {
        add({kind:'imports',module:n.source.value})
        if (n.type === 'ImportDeclaration') for (const sp of n.specifiers) {
          add({kind:'imports',module:n.source.value,local:sp.local.name,imported:sp.imported?.name || 'default'})
        }
      }
      if (n.superClass?.type === 'Identifier') add({kind:'inherits',name:n.superClass.name})
      if (['CallExpression','NewExpression'].includes(n.type)) {
        const arg = n.arguments[0]
        const value = arg?.type === 'StringLiteral' ? arg.value : null
        const method = n.callee.property?.name
        const obj = n.callee.object?.name
        if (n.callee.name) add({kind:'calls', name:n.callee.name})
        if (value && n.callee.name === 'require') add({kind:'imports',module:value})
        if (value && n.callee.name === 'WebSocket') add({kind:'request',path:value,method:'WEBSOCKET'})
        if (value && n.callee.name === 'fetch') {
          const opt = n.arguments[1]?.properties?.find(p => p.key?.name === 'method')
          if (!opt || typeof opt.value?.value === 'string') add({kind:'request',path:value,method:opt ? opt.value.value.toUpperCase() : 'GET'})
        }
        if (value && ['get','post','put','patch','delete'].includes(method)) {
          if (['app','router'].includes(obj)) add({kind:'route',path:value,method:method.toUpperCase()})
          if (obj === 'axios') add({kind:'request',path:value,method:method.toUpperCase()})
        }
      }
      for (const [k,v] of Object.entries(n)) {
        if (k === 'loc') continue
        if (Array.isArray(v)) v.forEach(walk)
        else if (v?.type) walk(v)
      }
    }
    walk(ast.program)
    return {...this._ok(filePath,symbols),links}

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
