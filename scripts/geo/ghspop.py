#!/usr/bin/env python3
"""Einwohner im 100-m-Gitter für die Länder (Geo-Teil „laender“, scripts/geo/laender.mjs).

Quelle: GHS-POP R2023A, Epoche 2025, 100 m in World Mollweide (ESRI:54009), Kacheln zu 1000 km
(Schiavina u. a. 2023, © Europäische Union, JRC, CC BY 4.0). Modellierte Verteilung der amtlichen Einwohnerzahlen
auf die Bebauung – kein Zensus, aber für alle Länder einheitlich (Europa und Japan).

Aufruf: ghspop.py <auftrag.json> <ausgabeordner>
  auftrag.json: { "url": ".../..._R{r}_C{c}.zip", "items": [{ "cc": "FR", "bb": [west, süd, ost, nord] }, …] }
  Ausgabe: <ausgabeordner>/<Land>.csv mit „lat,lon,einwohner“ je bewohnter 100-m-Zelle in einer der Boxen (jede Zelle einmal je Land)
"""
import csv
import json
import math
import os
import sys
import time
import urllib.request
import zipfile

import numpy as np
import rasterio
from pyproj import Transformer

X0, Y0, TILE = -18041000.0, 9000000.0, 1000000.0  # Kachelraster der GHSL in Mollweide (36 × 18 Kacheln zu 1000 km)
UA = "mobility-pulse-geo (+https://github.com/fcou1005/mobility-pulse)"


def tiles_of(bb, fwd):
    """Kacheln, die eine Box (Grad) berührt – Ecken und Kanten verdichtet in Mollweide umgerechnet"""
    w, s, e, n = bb
    xs, ys = [], []
    for i in range(6):
        for j in range(6):
            x, y = fwd.transform(w + (e - w) * i / 5, s + (n - s) * j / 5)
            xs.append(x)
            ys.append(y)
    c0, c1 = int((min(xs) - X0) // TILE) + 1, int((max(xs) - X0) // TILE) + 1
    r0, r1 = int((Y0 - max(ys)) // TILE) + 1, int((Y0 - min(ys)) // TILE) + 1
    return [(r, c) for r in range(r0, r1 + 1) for c in range(c0, c1 + 1)], (min(xs), min(ys), max(xs), max(ys))


def fetch(url, path):
    for k in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=600) as r, open(path, "wb") as f:
                while True:
                    b = r.read(1 << 20)
                    if not b:
                        break
                    f.write(b)
            return True
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return False  # Kachel ohne Land (Meer)
            if k == 2:
                raise
        except Exception:  # noqa: BLE001 – Netzfehler: noch einmal
            if k == 2:
                raise
        time.sleep(15 * (k + 1))
    return False


def main(job_file, out_dir):
    with open(job_file, encoding="utf-8") as f:
        job = json.load(f)
    fwd = Transformer.from_crs("EPSG:4326", "ESRI:54009", always_xy=True)
    inv = Transformer.from_crs("ESRI:54009", "EPSG:4326", always_xy=True)
    by_tile = {}
    for it in job["items"]:
        tl, mb = tiles_of(it["bb"], fwd)
        for t in tl:
            by_tile.setdefault(t, []).append((it["cc"], mb))
    os.makedirs(out_dir, exist_ok=True)
    seen = {}  # Land → Menge der Zellen (globaler Index), jede Zelle einmal
    writers, files = {}, {}
    tmp = os.path.join(out_dir, "kachel.zip")
    t0, got, cells = time.time(), 0, 0
    for (r, c), boxes in sorted(by_tile.items()):
        url = job["url"].replace("{r}", str(r)).replace("{c}", str(c))
        if not fetch(url, tmp):
            print(f"R{r}_C{c}: keine Kachel", file=sys.stderr)
            continue
        got += 1
        member = next((n for n in zipfile.ZipFile(tmp).namelist() if n.lower().endswith(".tif")), None)
        if not member:
            continue
        with rasterio.open(f"/vsizip/{tmp}/{member}") as ds:
            tr, res = ds.transform, ds.transform.a
            for cc, (mx0, my0, mx1, my1) in boxes:
                c0, c1 = max(0, math.floor((mx0 - 200 - tr.c) / res)), min(ds.width, math.ceil((mx1 + 200 - tr.c) / res))
                r0, r1 = max(0, math.floor((tr.f - my1 - 200) / res)), min(ds.height, math.ceil((tr.f - my0 + 200) / res))
                if c1 <= c0 or r1 <= r0:
                    continue
                win = rasterio.windows.Window(c0, r0, c1 - c0, r1 - r0)
                a = ds.read(1, window=win)
                rr, cc_ = np.nonzero(a > 0)
                if not len(rr):
                    continue
                xs = tr.c + (win.col_off + cc_ + 0.5) * res
                ys = tr.f - (win.row_off + rr + 0.5) * res
                gk = np.round((xs - X0) / res).astype(np.int64) * 1000000 + np.round((Y0 - ys) / res).astype(np.int64)
                s = seen.setdefault(cc, set())
                keep = np.array([k not in s for k in gk.tolist()], dtype=bool)
                if not keep.any():
                    continue
                s.update(gk[keep].tolist())
                lon, lat = inv.transform(xs[keep], ys[keep])
                v = a[rr[keep], cc_[keep]]
                if cc not in writers:
                    files[cc] = open(os.path.join(out_dir, f"{cc}.csv"), "w", newline="", encoding="utf-8")
                    writers[cc] = csv.writer(files[cc])
                for la, lo, ew in zip(lat, lon, v):
                    writers[cc].writerow([f"{la:.6f}", f"{lo:.6f}", f"{float(ew):.1f}"])
                cells += int(keep.sum())
        os.remove(tmp)
    for f in files.values():
        f.close()
    print(f"GHS-POP: {got} Kacheln, {cells} bewohnte Zellen, {len(files)} Länder ({time.time() - t0:.0f} s)")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("Aufruf: ghspop.py <auftrag.json> <ausgabeordner>")
    main(sys.argv[1], sys.argv[2])
