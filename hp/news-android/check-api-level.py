#!/usr/bin/env python3
"""API-level gate: catch calls to APIs newer than minSdk.

2026-12-25 crash: Matcher.appendTail(StringBuilder) is
Android API 34+ and minSdk was 28 then (34 since
2026-12-28), so the mail HTML
conversion died with NoSuchMethodError. JVM/Robolectric
tests cannot see this (the JDK has the method), and the
standalone Android lint refuses Gradle projects, so this
checker does the NewApi job directly:

  1. read since-levels from the SDK's api-versions.xml
     (the same database lint uses),
  2. disassemble the compiled classes with javap,
  3. flag every method/field/class reference whose
     since > minSdk, unless the calling bytecode method
     reads Build.VERSION.SDK_INT and compares it against
     a threshold >= that since-level (directly, or via
     one same-app helper call), or the source line sits
     under @RequiresApi.

Usage: check-api-level.py <classes-dir> [--min-sdk 34]
       [--api-versions PATH] [--javap PATH]
Exit 1 and print one FAIL line per violation; otherwise
print a single ok line. Reflection by name is not covered.
"""
import argparse
import pathlib
import re
import subprocess
import sys
import xml.etree.ElementTree as ET


def load_api(path):
    classes = {}   # name -> {'since': int, 'extends': str|None,
    #                          'methods': {sig: since},
    #                          'fields': {name: since}}
    for c in ET.parse(path).getroot().iter('class'):
        entry = {'since': int(c.get('since', '1')),
                 'extends': None, 'methods': {}, 'fields': {}}
        for m in c:
            if m.tag == 'extends':
                entry['extends'] = m.get('name')
            elif m.tag == 'method':
                entry['methods'][m.get('name')] = int(
                    m.get('since', '1'))
            elif m.tag == 'field':
                entry['fields'][m.get('name')] = int(
                    m.get('since', '1'))
        classes[c.get('name')] = entry
    return classes


def member_since(api, cls, kind, name, desc):
    """Since-level of a member, walking superclasses."""
    seen = set()
    while cls and cls in api and cls not in seen:
        seen.add(cls)
        entry = api[cls]
        table = entry['methods'] if kind == 'method' \
            else entry['fields']
        key = name + desc if kind == 'method' else name
        if key in table:
            return table[key]
        cls = entry['extends']
    return None


REF = re.compile(
    r'// (Method|InterfaceMethod|Field|class) '
    r'([\w/$]+)(?:\."?([\w$<>]+)"?:(\S+))?$')
PUSH = re.compile(r'^\s*\d+: (?:bipush|sipush)\s+(-?\d+)')
ICONST = re.compile(r'^\s*\d+: iconst_([0-5])')
LDC_INT = re.compile(r'// int (-?\d+)$')
INSTR = re.compile(r'^\s*(\d+): (\w+)')
LINE = re.compile(r'^\s*line (\d+): (\d+)')


def parse_javap(text):
    """Yield (source_file, method_sig, sites, thresholds,
    helper_calls). sites: (offset, kind, cls, name, desc);
    thresholds: SDK_INT comparison constants in the method;
    helper_calls: same-app method refs (cls.name+desc)."""
    source = None
    method = None
    sites, thresholds, helpers = [], [], []
    lines = []          # (offset, source_line)
    pending_sdk = 0     # instructions left to find push
    in_code = False

    def flush():
        if method is not None:
            yield (source, method, sites, thresholds,
                   helpers, lines)

    for raw in text.splitlines():
        m = re.match(r'Compiled from "(.+)"', raw)
        if m:
            yield from flush()
            source, method = m.group(1), None
            sites, thresholds, helpers, lines = [], [], [], []
            continue
        # Method header: two-space indent, signature with
        # parens, ends ';' (abstract) or not. Package-
        # private methods have no modifier keyword, so do
        # not require one (self-test OldMatcher.run).
        if re.match(r'^  \S.*\(.*\);?$', raw) \
                and not raw.endswith(':') \
                and '=' not in raw:
            yield from flush()
            method = raw.strip()
            sites, thresholds, helpers, lines = [], [], [], []
            in_code = False
            continue
        if raw.strip() == 'Code:':
            in_code = True
            continue
        if raw.strip() == 'LineNumberTable:':
            in_code = False
            continue
        lm = LINE.match(raw)
        if lm and not in_code:
            lines.append((int(lm.group(2)), int(lm.group(1))))
            continue
        im = INSTR.match(raw)
        if not im or not in_code:
            continue
        offset, op = int(im.group(1)), im.group(2)
        rm = REF.search(raw)
        if rm:
            kind, cls, name, desc = rm.groups()
            if kind == 'class':
                sites.append((offset, 'class', cls, None, None))
            else:
                k = 'field' if kind == 'Field' else 'method'
                sites.append((offset, k, cls, name, desc))
                if cls.startswith('com/tarematsu/news/'):
                    helpers.append(cls + '.' + name + desc)
                if (cls == 'android/os/Build$VERSION'
                        and name == 'SDK_INT'):
                    pending_sdk = 4
                    continue
        if pending_sdk > 0:
            pending_sdk -= 1
            pm = PUSH.match(raw) or ICONST.match(raw)
            if pm:
                thresholds.append(int(pm.group(1)))
                pending_sdk = 0
            else:
                lm2 = LDC_INT.search(raw)
                if lm2:
                    thresholds.append(int(lm2.group(1)))
                    pending_sdk = 0
    yield from flush()


def source_line(lines, offset):
    best = None
    for off, line in sorted(lines):
        if off <= offset:
            best = line
    return best


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('classes')
    ap.add_argument('--min-sdk', type=int, default=34)
    ap.add_argument('--api-versions', required=True)
    ap.add_argument('--javap', default='javap')
    args = ap.parse_args()

    api = load_api(args.api_versions)
    class_files = sorted(
        str(p) for p in pathlib.Path(args.classes)
        .rglob('*.class'))
    if not class_files:
        print('FAIL api-level: no class files under '
              + args.classes)
        return 1
    out = subprocess.run(
        [args.javap, '-c', '-p', '-l'] + class_files,
        capture_output=True, text=True, check=True).stdout
    methods = list(parse_javap(out))

    # Same-app helper guard: method -> max SDK_INT threshold
    # it checks, keyed by cls.name+desc as referenced.
    # javap prints the declaring class per Compiled-from
    # block only via the class header line; recover it from
    # the header preceding each block instead: simpler to
    # key helpers by name+desc alone (app is one package).
    helper_guard = {}
    for _src, sig, _sites, thresholds, _h, _l in methods:
        if not thresholds:
            continue
        m = re.search(r'([\w$<>]+)\(([^)]*)\)', sig)
        if m:
            key = m.group(1) + '(' + m.group(2) + ')'
            # descriptor form differs; also store bare name
            helper_guard[m.group(1)] = max(
                helper_guard.get(m.group(1), 0),
                max(thresholds))

    violations = []
    checked = 0
    for source, sig, sites, thresholds, helpers, lines \
            in methods:
        guard = max(thresholds) if thresholds else 0
        for h in helpers:
            name = h.rsplit('.', 1)[-1].split('(')[0]
            guard = max(guard, helper_guard.get(name, 0))
        for offset, kind, cls, name, desc in sites:
            if cls.startswith('com/tarematsu/news/'):
                continue
            if kind == 'class':
                since = api.get(cls, {}).get('since')
                label = cls
            else:
                since = member_since(api, cls, kind, name, desc)
                label = f'{cls}.{name}{desc or ""}'
            if since is None:
                continue
            checked += 1
            if since > args.min_sdk and guard < since:
                line = source_line(lines, offset)
                violations.append(
                    f'{source}:{line} {label} '
                    f'since API {since} > minSdk '
                    f'{args.min_sdk}, no SDK_INT guard '
                    f'>= {since} in {sig}')
    if violations:
        for v in sorted(set(violations)):
            print('FAIL api-level: ' + v)
        return 1
    print(f'ok   api-level ({checked} refs, '
          f'minSdk {args.min_sdk})')
    return 0


if __name__ == '__main__':
    sys.exit(main())
