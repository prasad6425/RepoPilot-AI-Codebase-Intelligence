const sources={
  'pkg/__init__.py':'from .core import detect',
  'pkg/core.py':'class Base: pass\nclass Camera(Base):\n    def stream(self):\n        return detect()\ndef detect():\n    return 3',
  'pkg/api.py':"from .core import detect\n@app.get('/count')\ndef count():\n    return detect()",
  'web/main.jsx':"import {load} from './net';\nimport './style.css';\nfunction start(){load()}",
  'web/net/index.js':"export function load(){return fetch('/count')}",
  'web/style.css':'body{}',
  'a.js':"export * from './b'",
  'b.js':"const a=require('./a')",
  'notes.md':'isolated'
}
module.exports=Object.entries(sources).map(([filePath,content])=>({filePath,content,language:'unknown'}))
