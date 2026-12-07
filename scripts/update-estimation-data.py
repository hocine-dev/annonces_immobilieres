#!/usr/bin/env python3
"""Construit les comparables du conseiller à partir de DVF et de l’API Géo."""

import argparse
import csv
import gzip
import itertools
import json
import re
import shutil
import tempfile
from collections import defaultdict
from pathlib import Path
from urllib.request import urlopen

CATALOG = 'https://www.data.gouv.fr/api/1/datasets/demandes-de-valeurs-foncieres-geolocalisees/'
GEO = 'https://geo.api.gouv.fr/communes?fields=nom,code,codeDepartement,codesPostaux,population'
OUTPUT = Path(__file__).resolve().parents[1] / 'src/lib/estimation/market-data.json'
SURFACE_BANDS = {'A': [30, 45, 60, 80, 110], 'M': [70, 95, 120, 160, 220]}
MIN_SALES = 8


def fetch_json(url):
    with urlopen(url, timeout=60) as response:
        return json.load(response)


def download(url, path):
    with urlopen(url, timeout=90) as response, path.open('wb') as output:
        shutil.copyfileobj(response, output)


def fetch_sources(directory):
    yearly = []
    for resource in fetch_json(CATALOG)['resources']:
        match = re.fullmatch(r'DVF (20\d{2})(?: \(.*\))?', resource['title'])
        if match and resource['url'].startswith('https://static.data.gouv.fr/'):
            yearly.append((int(match[1]), resource['url']))
    latest = sorted(yearly)[-2:]
    if len(latest) != 2 or latest[0][0] != latest[1][0] - 1:
        raise ValueError('Les deux millésimes DVF attendus sont indisponibles.')
    for year, url in latest:
        download(url, directory / f'{year}.csv.gz')
    for name, suffix in [('communes', ''), ('arrondissements', '&type=arrondissement-municipal')]:
        download(GEO + suffix, directory / f'{name}.json')


def comparable(rows):
    homes = [row for row in rows if row['code_type_local'] in ('1', '2')]
    parcels = {row['id_parcelle'] for row in rows if row['id_parcelle']}
    dispositions = {row['numero_disposition'] for row in rows}
    if len(homes) != 1 or len(parcels) != 1 or len(dispositions) != 1:
        return None
    if any(row['code_type_local'] == '4' for row in rows):
        return None
    home = homes[0]
    try:
        area = float(home['surface_reelle_bati'])
        price = float(home['valeur_fonciere'])
    except (TypeError, ValueError):
        return None
    if home['nature_mutation'] != 'Vente' or not 10 <= area <= 650:
        return None
    if not 150 <= price / area <= 40000:
        return None
    kind = 'M' if home['code_type_local'] == '1' else 'A'
    return (home['code_commune'], kind), (area, round(price / area), home['date_mutation'])


def percentile(values, proportion):
    position = (len(values) - 1) * proportion
    lower = int(position)
    upper = min(lower + 1, len(values) - 1)
    return round(values[lower] + (values[upper] - values[lower]) * (position - lower))


def summarize(sales):
    if len(sales) < MIN_SALES:
        return None
    prices = sorted(sale[1] for sale in sales)
    dates = [sale[2] for sale in sales]
    return [len(sales), *(percentile(prices, q) for q in (0.25, 0.5, 0.75)), min(dates), max(dates)]


def build(directory):
    paths = sorted(directory.glob('????.csv.gz'))
    if len(paths) != 2 or int(paths[0].name[:4]) + 1 != int(paths[1].name[:4]):
        raise ValueError('Le dossier doit contenir deux millésimes DVF consécutifs.')
    sales = defaultdict(list)
    dates = []
    for path in paths:
        print(f'Lecture de {path.name}', flush=True)
        seen = set()
        with gzip.open(path, 'rt', encoding='utf-8-sig', newline='') as source:
            for identifier, group in itertools.groupby(csv.DictReader(source), lambda row: row['id_mutation']):
                if identifier in seen:
                    raise ValueError('Le fichier DVF doit regrouper les lignes de chaque mutation.')
                seen.add(identifier)
                rows = list(group)
                dates.append(rows[0]['date_mutation'])
                result = comparable(rows)
                if result:
                    key, sale = result
                    sales[key].append(sale)
    if not dates or not sales:
        raise ValueError('Les fichiers ne contiennent aucune vente comparable.')

    communes = {}
    for name in ('communes', 'arrondissements'):
        for place in json.loads((directory / f'{name}.json').read_text()):
            communes[place['code']] = place

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    temporary = OUTPUT.with_suffix('.tmp')
    first_day, last_day = min(dates), max(dates)
    with temporary.open('w') as destination:
        destination.write(f'{{"period":["{first_day}","{last_day}"],"communes":[\n')
        for index, (code, place) in enumerate(sorted(communes.items())):
            markets = {}
            for kind, bands in SURFACE_BANDS.items():
                comparables = sales[code, kind]
                overall = summarize(comparables)
                if not overall:
                    continue
                buckets = [[] for _ in range(len(bands) + 1)]
                for sale in comparables:
                    band = sum(sale[0] >= limit for limit in bands)
                    buckets[band].append(sale)
                markets[kind] = [overall, *map(summarize, buckets)]
            row = [code, place['nom'], place['codeDepartement'], place.get('codesPostaux', []), place.get('population', 0), markets]
            if index:
                destination.write(',\n')
            destination.write(json.dumps(row, ensure_ascii=False, separators=(',', ':')))
        destination.write('\n]}\n')
    temporary.replace(OUTPUT)
    print(f'{len(communes):,} communes et arrondissements, {sum(map(len, sales.values())):,} ventes retenues, {first_day} → {last_day}.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, help='Réutilise des fichiers DVF annuels et le référentiel déjà téléchargés.')
    args = parser.parse_args()
    if args.cache:
        build(args.cache)
    else:
        with tempfile.TemporaryDirectory() as directory:
            directory = Path(directory)
            fetch_sources(directory)
            build(directory)


if __name__ == '__main__':
    main()
