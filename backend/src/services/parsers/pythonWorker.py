"""
Isolated Python AST worker for RepoPilot.

Reads:  JSON line on stdin  { "source": "<source code>", "filePath": "<path>" }
Writes: JSON line on stdout { "language": "python", "filePath": "...",
                              "symbols": [...], "error": null | "<msg>" }

Security: uses ast.parse() which only builds a syntax tree.
          No eval(), exec(), or import of user code ever occurs.
"""
import ast
import json
import sys


def extract_symbols(source: str, file_path: str) -> dict:
    try:
        tree = ast.parse(source, filename=file_path)
    except SyntaxError as e:
        return {"language": "python", "filePath": file_path, "symbols": [], "error": str(e)}

    symbols = []
    links = []
    for item in ast.walk(tree):
        line = getattr(item, 'lineno', 1)
        if isinstance(item, (ast.Import, ast.ImportFrom)):
            for alias in item.names:
                module = alias.name if isinstance(item, ast.Import) else '.' * item.level + (item.module or '')
                links.append(dict(kind='imports', line=line, module=module, local=alias.asname or alias.name,
                                  imported=alias.name if isinstance(item, ast.ImportFrom) else None))
        if isinstance(item, ast.Call) and isinstance(item.func, ast.Name):
            links.append(dict(kind='calls', line=line, name=item.func.id))
        if isinstance(item, ast.ClassDef):
            for base in item.bases:
                if isinstance(base, ast.Name):
                    links.append(dict(kind='inherits', line=line, name=base.id))
        if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)):
            for dec in item.decorator_list:
                if isinstance(dec, ast.Call) and isinstance(dec.func, ast.Attribute) and dec.args:
                    route = dec.args[0]
                    if dec.func.attr in ('get','post','put','delete','patch','route','websocket') and isinstance(route, ast.Constant) and isinstance(route.value, str):
                        methods = [dec.func.attr.upper()]
                        if dec.func.attr == 'route':
                            methods = ['GET']
                            for kw in dec.keywords:
                                if kw.arg == 'methods':
                                    methods = [m.value for m in getattr(kw.value, 'elts', []) if isinstance(m, ast.Constant) and isinstance(m.value,str)]
                        for method in methods:
                            links.append(dict(kind='route', line=dec.lineno, method=method, path=route.value, handler=item.lineno))


    for node in ast.walk(tree):
        # ── Functions / async functions ──────────────────────────────────
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            symbols.append({
                "kind": "function",
                "name": node.name,
                "startLine": node.lineno,
                "endLine": node.end_lineno,
            })

        # ── Classes ──────────────────────────────────────────────────────
        elif isinstance(node, ast.ClassDef):
            symbols.append({
                "kind": "class",
                "name": node.name,
                "startLine": node.lineno,
                "endLine": node.end_lineno,
            })

        # ── Imports ──────────────────────────────────────────────────────
        elif isinstance(node, ast.Import):
            for alias in node.names:
                symbols.append({
                    "kind": "import",
                    "name": alias.name,
                    "startLine": node.lineno,
                    "endLine": node.lineno,
                })

        elif isinstance(node, ast.ImportFrom):
            module = node.module or ""
            for alias in node.names:
                symbols.append({
                    "kind": "import",
                    "name": f"{module}.{alias.name}" if module else alias.name,
                    "startLine": node.lineno,
                    "endLine": node.lineno,
                })

    return {"language": "python", "filePath": file_path, "symbols": symbols, "links": links, "error": None}


def main():
    raw = sys.stdin.read()
    try:
        payload = json.loads(raw)
        result = extract_symbols(payload["source"], payload["filePath"])
    except Exception as e:
        result = {"language": "python", "filePath": "", "symbols": [], "error": f"worker error: {e}"}

    sys.stdout.write(json.dumps(result) + "\n")
    sys.stdout.flush()


if __name__ == "__main__":
    main()
