# Wrap top-level single-line rules whose selector has :hover and body has transform
# in @media (hover: hover) and (pointer: fine). Non-hover selectors in the same list stay put.
import re, sys
apply = '--apply' in sys.argv
files = [a for a in sys.argv[1:] if a != '--apply']
total = 0
for p in files:
    lines = open(p).read().split('\n'); out = []; depth = 0; changed = 0
    for ln in lines:
        m = re.match(r'^([^@\s{][^{]*)\{(.*)\}\s*$', ln)
        if depth == 0 and m and ':hover' in m.group(1) and re.search(r'\btransform\s*:', m.group(2)):
            sels = [s.strip() for s in m.group(1).split(',')]
            hov = [s for s in sels if ':hover' in s]; rest = [s for s in sels if ':hover' not in s]
            if rest: out.append(f"{', '.join(rest)} {{{m.group(2)}}}")
            out.append(f"@media (hover: hover) and (pointer: fine) {{ {', '.join(hov)} {{{m.group(2)}}} }}")
            changed += 1
        else:
            out.append(ln)
        depth += ln.count('{') - ln.count('}')
    if changed:
        total += changed; print(changed, p)
        if apply: open(p, 'w').write('\n'.join(out))
print('total', total)
