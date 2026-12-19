"""Download the scanned materials and the sky the dock is built from. All Poly Haven, all CC0.
    python art/fetch.py            -> art/src/<id>/{diff,nor,arm}.jpg and art/src/sky.hdr
Skips what is already there, so it is safe to run again."""
import concurrent.futures as cf
import hashlib
import json
import pathlib
import urllib.request

SRC = pathlib.Path(__file__).parent / 'src'
SKY = 'kloofendal_48d_partly_cloudy_puresky'
SETS = {
    # concrete
    'concrete_floor_worn_001': '2k', 'dirty_concrete': '2k', 'concrete_wall_007': '2k', 'concrete_floor_02': '2k',
    # paint and rust
    'green_metal_rust': '2k', 'blue_metal_plate': '2k', 'rusty_metal_04': '2k', 'rusty_metal_02': '2k', 'rust_coarse_01': '2k', 'rusty_metal_05': '2k',
    # walked-on metal, timber, ground
    'metal_plate': '2k', 'metal_grate_rusty': '2k', 'rough_wood': '2k', 'old_planks_02': '2k', 'asphalt_04': '2k',
}
MAPS = {'diff': ('Diffuse', 'diff', 'diffuse'), 'nor': ('nor_gl',), 'arm': ('arm',)}


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'asset-fetch/1.0'}), timeout=120).read()


def save(url, md5, path):
    if path.exists() and hashlib.md5(path.read_bytes()).hexdigest() == md5:
        return f'have {path.parent.name}/{path.name}'
    for _ in range(4):
        try:
            data = get(url)
            if hashlib.md5(data).hexdigest() == md5:
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(data)
                return f'got  {path.parent.name}/{path.name} {len(data) // 1024} KB'
        except OSError:
            pass
    raise SystemExit(f'failed: {url}')


def main():
    jobs = []
    for name, res in SETS.items():
        files = json.loads(get(f'https://api.polyhaven.com/files/{name}'))
        for out, keys in MAPS.items():
            key = next(k for k in keys if k in files)
            f = files[key][res]['jpg']
            jobs.append((f['url'], f['md5'], SRC / name / f'{out}.jpg'))
    sky = json.loads(get(f'https://api.polyhaven.com/files/{SKY}'))['hdri']
    jobs.append((sky['4k']['hdr']['url'], sky['4k']['hdr']['md5'], SRC / 'sky.hdr'))
    with cf.ThreadPoolExecutor(6) as pool:
        for line in pool.map(lambda j: save(*j), jobs):
            print(line)


main()
