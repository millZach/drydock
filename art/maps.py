"""Where each map keeps its looks. What is held or worn is the same on every map and stays in client/materials.json."""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
CLIENT, MODELS, TEXTURES, BUILD = ROOT / 'client', ROOT / 'public' / 'models', ROOT / 'public' / 'textures', ROOT / 'art' / 'build'


def table(map_id='dock'):
    """light, sets, materials and the rest of client/maps/<id>.json, with gear."""
    own = CLIENT / 'maps' / f'{map_id}.json'
    return {**json.loads((CLIENT / 'materials.json').read_text(encoding='utf-8')), **(json.loads(own.read_text(encoding='utf-8')) if own.exists() else {})}


def sky(map_id='dock'):
    """The photographed sky a map stands under, from art/fetch.py."""
    return ROOT / 'art' / 'src' / ('sky.hdr' if map_id == 'dock' else f'{map_id}.hdr')
