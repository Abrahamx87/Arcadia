"""Qué nunca debe entrar al repo (es público). Lo usan la revisión rápida y los frenos de Claude Code."""
import re

ARCHIVOS = re.compile(
    r'(\.(p12|pfx|jks|keystore|pem|key|wav|mp3|m4a|flac|ogg|aac|mp4|mov|mkv|webm|apk|aab|arcadia|pth|onnx|ckpt|safetensors)'
    r'|(^|/)\.env(\.(?!example$)[^/]+)?)$', re.I)

SECRETOS = [
    ('llave de GitHub', re.compile(r'\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})')),
    ('llave de Modal', re.compile(r'\ba[ks]-[A-Za-z0-9]{20,}\b')),
    ('llave de IA', re.compile(r'\bsk-[A-Za-z0-9_-]{24,}')),
    ('llave de Google', re.compile(r'\bAIza[A-Za-z0-9_-]{35}')),
    ('llave de AWS', re.compile(r'\bAKIA[A-Z0-9]{16}\b')),
    ('llave privada', re.compile(r'-----BEGIN [A-Z ]*PRIVATE KEY-----')),
]


def secreto(texto):
    """Nombre del tipo de secreto que aparece en el texto, o None. Nunca devuelve el valor."""
    return next((n for n, r in SECRETOS if r.search(texto)), None)
