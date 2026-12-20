"""The edge of Hill Town and what lies beyond it, which nobody reaches: the fronts of the houses that close the town in (hill_rim), and
the hillside, the neighbours, the coast and the harbour's water line (hill_far).

    sh tools/model.sh town_rim:hill_rim town_rim:hill_far
"""


def border(s):
    """Is this solid one of the houses round the edge? town.py leaves those to hill_rim. It stands above the imports because town.py asks for it."""
    if s['mat'] != 'plaster' or s['kind'] != 'box' or s['ry']:
        return False
    x, z, w, d = abs(s['x']), s['z'], s['w'], s['d']; x0, z0, z1 = x - w / 2, z - d / 2, z + d / 2
    return x0 > 30.9 or z1 < -24.9 or (x0 > 15.9 and z0 < -24.9 and z1 < -19.9) or (x0 > 23.9 and z0 > 19.9)


MAP = 'hilltown'
