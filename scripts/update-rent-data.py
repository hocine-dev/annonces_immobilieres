#!/usr/bin/env python3
"""Importe les indicateurs communaux de la Carte des loyers du ministère du Logement."""

import argparse
import csv
import io
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen

RESOURCE = 'carte-des-loyers-indicateurs-de-loyers-dannonce-par-commune-en-{}'
CATALOG = 'https://www.data.gouv.fr/api/1/datasets/'
OUTPUT = Path(__file__).resolve().parents[1] / 'src/lib/estimation/rent-data.json'
TYPES = (
    'Indicateurs de loyer appartement',
    'Indicateur de loyer appartement de 1 ou 2 pièces',
    'Indicateur de loyer appartement de 3 pièces ou plus',
    'Indicateurs de loyer maison',
)


def number(value):
    try:
        return float(value.replace(',', '.'))
    except (AttributeError, ValueError):
        return None


def indicators(url):
    result = {}
    with urlopen(url, timeout=60) as response:
        payload = response.read()
        try:
            text = payload.decode('utf-8-sig')
        except UnicodeDecodeError:
            text = payload.decode('cp1252')
        for row in csv.DictReader(io.StringIO(text), delimiter=';'):
            center, low, high = (number(row[key]) for key in ('loypredm2', 'lwr.IPm2', 'upr.IPm2'))
            if center is None or low is None or high is None or not 0 < low <= center <= high:
                continue
            observations = number(row['nbobs_com'])
            quality = number(row['R2_adj'])
            pooled = row['TYPPRED'] == 'maille'
            fragile = observations is None or observations < 30 or quality is None or quality < 0.5 or high - low > center
            result[row['INSEE_C']] = [round(center, 2), round(low, 2), round(high, 2), int(pooled) + 2 * int(fragile)]
    if not result:
        raise ValueError(f'Aucun loyer exploitable dans {url}.')
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('year', type=int, help='Millésime publié de la Carte des loyers')
    args = parser.parse_args()
    resource = RESOURCE.format(args.year)
    with urlopen(f'{CATALOG}{resource}/', timeout=30) as response:
        catalog = json.load(response)
    urls = {entry['title']: entry['url'] for entry in catalog['resources'] if entry['format'] == 'csv'}
    with ThreadPoolExecutor(max_workers=len(TYPES)) as pool:
        series = list(pool.map(indicators, (urls[kind] for kind in TYPES)))
    communes = sorted(set().union(*(prices.keys() for prices in series)))
    temporary = OUTPUT.with_suffix('.tmp')
    with temporary.open('w') as destination:
        metadata = {'year': args.year, 'source': f'https://www.data.gouv.fr/datasets/{resource}/'}
        destination.write(json.dumps(metadata, separators=(',', ':'))[:-1] + ',"communes":{\n')
        for index, code in enumerate(communes):
            if index:
                destination.write(',\n')
            prices = [group.get(code) for group in series]
            destination.write(json.dumps(code) + ':' + json.dumps(prices, separators=(',', ':')))
        destination.write('\n}}\n')
    temporary.replace(OUTPUT)
    print(f'{len(communes):,} communes et arrondissements, millésime {args.year}.')


if __name__ == '__main__':
    main()
