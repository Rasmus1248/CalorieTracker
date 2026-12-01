#!/usr/bin/env python3
"""Reduce NEVO2025_v9.0.csv (RIVM) to public/nevo.json. Values are copied UNCHANGED (licence requirement).
Usage: python3 scripts/build_nevo.py path/to/NEVO2025_v9.0.csv"""
import csv, json, sys
rows = list(csv.reader(open(sys.argv[1], encoding='utf-8-sig'), delimiter='|'))
h = rows[0]; ix = {k: h.index(k) for k in ['NEVO-code', 'Voedingsmiddelnaam/Dutch food name', 'Engelse naam/Food name',
    'Voedingsmiddelgroep', 'Hoeveelheid/Quantity', 'ENERCC (kcal)', 'PROT (g)', 'FAT (g)', 'CHO (g)']}
num = lambda s: float(s.replace(',', '.')) if s.strip() else 0.0
out = []
for r in rows[1:]:
    if not r[ix['ENERCC (kcal)']].strip(): continue
    # [code, dutch name, english name, group, kcal, protein, fat, carbs, per100ml?]
    out.append([r[ix['NEVO-code']], r[ix['Voedingsmiddelnaam/Dutch food name']].strip(), r[ix['Engelse naam/Food name']].strip(),
        r[ix['Voedingsmiddelgroep']].strip(), num(r[ix['ENERCC (kcal)']]), num(r[ix['PROT (g)']]), num(r[ix['FAT (g)']]),
        num(r[ix['CHO (g)']]), 1 if 'ml' in r[ix['Hoeveelheid/Quantity']] else 0])
json.dump(out, open('public/nevo.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'foods')
