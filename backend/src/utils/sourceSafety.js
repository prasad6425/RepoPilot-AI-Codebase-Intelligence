const sensitivePath = path => /(^|[/\\])(\.env(?:\..*)?|\.npmrc|\.netrc|\.aws|\.ssh|id_(rsa|dsa|ed25519|ecdsa)|credentials.*|secrets?(?:\..*)?|service[-_]?account.*|.*\.(pem|key|p12|pfx|jks))$/i.test(path)
function redact(text) {
  return text.replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/gi, m => '[redacted]' + '\n'.repeat(m.split('\n').length-1))
    .replace(/^.*(?:\b\w*(?:password|passwd|api[_-]?key|secret|token|authorization|private[_-]?key)\b['"]?\s*[:=]|(?:mongodb(?:\+srv)?|postgres|mysql|https?):\/\/[^/\s]+:[^/\s]+@|\b(?:sk-|gsk_|gh[pousr]_|AKIA)[\w-]{12,}|bearer\s+\S+).*$/gim, '[redacted]')
}
module.exports = { sensitivePath, redact }
