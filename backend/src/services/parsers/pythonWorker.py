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

    return {"language": "python", "filePath": file_path, "symbols": symbols, "error": None}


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
