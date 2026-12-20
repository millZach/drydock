"""Download what the art starts from, all CC0: scanned materials and the sky (Poly Haven), and a human body (MakeHuman).
    python art/fetch.py            -> art/src/<id>/{diff,nor,arm}.jpg, art/src/<sky>.hdr and art/src/human/
Skips what is already there, so it is safe to run again."""
import concurrent.futures as cf
import hashlib
import json
import pathlib
import urllib.request

SRC = pathlib.Path(__file__).parent / 'src'
SKIES = {'sky': 'kloofendal_48d_partly_cloudy_puresky', 'hilltown': 'industrial_sunset_02_puresky'}
SETS = {
    # concrete
    'concrete_floor_worn_001': '2k', 'dirty_concrete': '2k', 'concrete_wall_007': '2k', 'concrete_floor_02': '2k',
    # paint and rust
    'green_metal_rust': '2k', 'blue_metal_plate': '2k', 'rusty_metal_04': '2k', 'rusty_metal_02': '2k', 'rust_coarse_01': '2k', 'rusty_metal_05': '2k',
    # walked-on metal, timber, ground
    'metal_plate': '2k', 'metal_grate_rusty': '2k', 'rough_wood': '2k', 'old_planks_02': '2k', 'asphalt_04': '2k',
    # Hill Town: lime plaster (smoothed by hand, over rubble, flaking) and the bare render under it, limestone, clay, cloth
    'clay_plaster': '2k', 'plastered_stone_wall': '2k', 'white_rough_plaster': '2k', 'white_plaster_02': '2k',
    'rock_boulder_dry': '2k', 'red_plaster_weathered': '2k', 'rough_linen': '2k',
}
BODY = 'https://raw.githubusercontent.com/makehumancommunity/mpfb2/232321450cb8f1090efb30dd70465c6749dc94d6/'
HUMAN = {   # path in that repository -> its git hash
    'LICENSE.ASSETS.md': 'f3ede1fc3318f8d794e2cb51924186c62f02f71a',
    'LICENSE.md': '88cf832acc18dd64fd27ff2efb84625718bf2201',
    'src/mpfb/data/3dobjs/base.obj': 'd26635e9326e3cca30778fd7b9c00062b03cce09',
    'src/mpfb/data/mesh_metadata/basemesh_vertex_groups.json': 'b7604262dd96d6a6428645897340f10b8a84142e',
    'src/mpfb/data/rigs/standard/rig.game_engine.json': 'e0903a1bc1ed7aae1516b1a8d0fe3085bbc6e5f0',
    'src/mpfb/data/rigs/standard/weights.game_engine.json': 'c9366e4bfe5d1af69c66ebdf4065874b996af6b1',
    'src/mpfb/data/targets/cheek/l-cheek-bones-incr.target.gz': '6dcd1f96fa7666811605c46753d61a4984c4c634',
    'src/mpfb/data/targets/cheek/r-cheek-bones-incr.target.gz': '3eca5afc671d5b66d7bd1ec9b189bfc44e40f56d',
    'src/mpfb/data/targets/chin/chin-prominent-incr.target.gz': '2525c49575e206274a2611f6777547e847ed9926',
    'src/mpfb/data/targets/chin/chin-width-incr.target.gz': 'cb6446913d1707993fdeb1fa9aae0f86efd2f8b7',
    'src/mpfb/data/targets/head/head-age-incr.target.gz': 'c0bfa37ad0fc31c7bfabb0069ca4bdc3bb0d3bb3',
    'src/mpfb/data/targets/head/head-fat-decr.target.gz': '4c60bb3065e0e68223d9619e0292bba939a48f92',
    'src/mpfb/data/targets/head/head-rectangular.target.gz': '6cd57dba0ff5b4a712c75eae7875e27b229aa9c9',
    'src/mpfb/data/targets/macrodetails/caucasian-male-young.target.gz': 'a422546d7026c93e17f04679249f5c7e2d3b7800',
    'src/mpfb/data/targets/macrodetails/height/male-young-averagemuscle-averageweight-maxheight.target.gz': '7fea82314435466609f1b9fd4b51f6c1e5ba5b52',
    'src/mpfb/data/targets/macrodetails/height/male-young-maxmuscle-averageweight-maxheight.target.gz': '06834d3b2e1fc71bfab20d111e6e1c3601239b24',
    'src/mpfb/data/targets/macrodetails/proportions/male-young-averagemuscle-averageweight-idealproportions.target.gz': '2a22920c349e0db6aa601589db07bc8942f6f944',
    'src/mpfb/data/targets/macrodetails/proportions/male-young-maxmuscle-averageweight-idealproportions.target.gz': 'd6796c75c4c4b143a219bccfbbedf6d6ceb6b6c4',
    'src/mpfb/data/targets/macrodetails/universal-male-young-averagemuscle-averageweight.target.gz': '4cc4b83c564a121719ce45f0389e50b01932f358',
    'src/mpfb/data/targets/macrodetails/universal-male-young-maxmuscle-averageweight.target.gz': 'f25c95bed371d2e03eec1b43e61d47f8c658c21e',
    'src/mpfb/data/targets/neck/neck-scale-horiz-incr.target.gz': '58c951a1961e66eaf672f927f2c22c5ec64bd6a3',
    'src/mpfb/data/targets/nose/nose-hump-incr.target.gz': 'edeb60198859ec783f01ad4d79e55708ab20e112',
}
MAPS = {'diff': ('Diffuse', 'diff', 'diffuse'), 'nor': ('nor_gl',), 'arm': ('arm',)}


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'asset-fetch/1.0'}), timeout=120).read()


def md5(data):
    return hashlib.md5(data).hexdigest()


def blob(data):
    return hashlib.sha1(b'blob %d\0' % len(data) + data).hexdigest()


def save(url, want, path, sign=md5):
    if path.exists() and sign(path.read_bytes()) == want:
        return f'have {path.parent.name}/{path.name}'
    for _ in range(4):
        try:
            data = get(url)
            if sign(data) == want:
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(data)
                return f'got  {path.parent.name}/{path.name} {len(data) // 1024} KB'
        except OSError:
            pass
    raise SystemExit(f'failed: {url}')


def main():
    jobs = [(BODY + p, want, SRC / 'human' / p.split('/')[-1], blob) for p, want in HUMAN.items()]
    for name, res in SETS.items():
        files = json.loads(get(f'https://api.polyhaven.com/files/{name}'))
        for out, keys in MAPS.items():
            key = next(k for k in keys if k in files)
            f = files[key][res]['jpg']
            jobs.append((f['url'], f['md5'], SRC / name / f'{out}.jpg'))
    for name, sky in SKIES.items():
        f = json.loads(get(f'https://api.polyhaven.com/files/{sky}'))['hdri']['4k']['hdr']
        jobs.append((f['url'], f['md5'], SRC / f'{name}.hdr'))
    with cf.ThreadPoolExecutor(6) as pool:
        for line in pool.map(lambda j: save(*j), jobs):
            print(line)


main()
