# Отпечатки моделей и карты в sw.js. Запускать перед каждым коммитом: телефон перекачает только изменившиеся файлы.
import hashlib, json, os, re
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); t = {}
for d in ('models', 'arena', 'audio'):
    for b, _, fs in os.walk(os.path.join(R, d)):
        for f in fs:
            p = os.path.join(b, f); t[os.path.relpath(p, R)] = hashlib.sha256(open(p, 'rb').read()).hexdigest()[:12]
p = os.path.join(R, 'sw.js'); s = open(p).read()
s, n = re.subn(r"const REVS = \{.*?\};", lambda m: 'const REVS = ' + json.dumps(dict(sorted(t.items())), indent=1) + ';', s, flags=re.S); assert n == 1
open(p, 'w').write(s); print(len(t), 'файлов')
