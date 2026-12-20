"""Blender side of the surfaces in client/materials.json, the daylight, and quick check renders.

    blender -b --factory-startup -P art/look.py -- <module> [--view x,y,z,tx,ty,tz] [--out file.png] [--samples 64] [--size 1280x720] [--lens 35]

<module> is a file in art/ with a build() function, or <module>:<name> for its build_<name>(). It is rendered under the sun
and sky of its own map.
"""
import importlib
import json
import math
import pathlib
import sys

import bpy
from mathutils import Vector

ART = pathlib.Path(__file__).resolve().parent
sys.path[:0] = [str(ART), str(ART / 'build')]
import maps  # noqa: E402

SRC, TABLE = ART / 'src', maps.table()
MAP = 'dock'


def use(map_id):
    """Surfaces and daylight of another map."""
    global MAP, TABLE
    MAP, TABLE = map_id, maps.table(map_id)


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1,)


def image(set_, kind):
    path = SRC / set_ / f'{kind}.jpg'
    im = bpy.data.images.load(str(path), check_existing=True)
    if kind != 'diff':
        im.colorspace_settings.name = 'Non-Color'
    return im


def surface(name):
    """The layered material as Cycles nodes. client/surface.js is the same recipe in the game."""
    s = TABLE['materials'][name]
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    N, L = nt.nodes.new, nt.links.new
    out, bsdf = N('ShaderNodeOutputMaterial'), N('ShaderNodeBsdfPrincipled')
    L(bsdf.outputs[0], out.inputs[0])
    uv, col = N('ShaderNodeUVMap'), N('ShaderNodeVertexColor')
    uv.uv_map, col.layer_name = 'UVMap', 'Col'
    sep = N('ShaderNodeSeparateColor'); L(col.outputs[0], sep.inputs[0])

    def tex(set_, kind):
        m = N('ShaderNodeMapping'); r = 1 / TABLE['sets'][set_]
        m.inputs['Scale'].default_value = (r, r, 1)
        L(uv.outputs[0], m.inputs[0])
        t = N('ShaderNodeTexImage'); t.image = image(set_, kind); L(m.outputs[0], t.inputs[0])
        return t.outputs[0]

    def math_(op, a, b=0.0, clamp=False):
        n = N('ShaderNodeMath'); n.operation = op; n.use_clamp = clamp
        for i, x in enumerate((a, b)):
            if isinstance(x, (int, float)): n.inputs[i].default_value = x
            else: L(x, n.inputs[i])
        return n.outputs[0]

    def mix(f, a, b, kind='RGBA'):
        n = N('ShaderNodeMix'); n.data_type = kind
        i = {'RGBA': (6, 7, 2), 'FLOAT': (2, 3, 0), 'VECTOR': (4, 5, 1)}[kind]
        for k, x in ((0, f), (i[0], a), (i[1], b)):
            if isinstance(x, (int, float, tuple)): n.inputs[k].default_value = x
            else: L(x, n.inputs[k])
        return n.outputs[i[2]]

    grey = N('ShaderNodeRGBToBW'); d = tex(s['base'], 'diff'); L(d, grey.inputs[0])
    # tint keeps the scan's light and dark, and as much of its own colour as `keep` says
    lum = math_('ADD', math_('MULTIPLY', grey.outputs[0], 1.6), 0.55)
    tint = N('ShaderNodeVectorMath'); tint.operation = 'SCALE'; tint.inputs[0].default_value = srgb(s['tint'])[:3]; L(lum, tint.inputs['Scale'])
    base = mix(s['keep'], tint.outputs[0], d)

    noise = N('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 1.1; noise.inputs['Detail'].default_value = 9; noise.inputs['Roughness'].default_value = 0.68
    geo = N('ShaderNodeNewGeometry'); L(geo.outputs['Position'], noise.inputs['Vector'])
    streakmap = N('ShaderNodeMapping'); streakmap.inputs['Scale'].default_value = (5, 5, 0.35); L(geo.outputs['Position'], streakmap.inputs[0])
    streak = N('ShaderNodeTexNoise'); streak.inputs['Scale'].default_value = 1.0; streak.inputs['Detail'].default_value = 6; L(streakmap.outputs[0], streak.inputs['Vector'])
    up = N('ShaderNodeSeparateXYZ'); L(geo.outputs['Normal'], up.inputs[0])
    side = math_('SUBTRACT', 1.0, math_('ABSOLUTE', up.outputs[2]))
    amount = math_('ADD', math_('MULTIPLY', sep.outputs[0], s.get('wear', 0)), math_('ADD', s['rust'] * 0.5, math_('MULTIPLY', sep.outputs[1], s['rust'] * 1.1)))
    amount = math_('ADD', amount, math_('MULTIPLY', side, math_('MULTIPLY', math_('SUBTRACT', streak.outputs[0], 0.45), s.get('streak', 0) * 1.3)))
    mask = math_('MULTIPLY', math_('SUBTRACT', math_('ADD', noise.outputs[0], amount), 0.98), 9.0, True)

    L(mix(mask, base, tex(s['under'], 'diff')), bsdf.inputs['Base Color'])
    armA, armB = N('ShaderNodeSeparateColor'), N('ShaderNodeSeparateColor')
    L(tex(s['base'], 'arm'), armA.inputs[0]); L(tex(s['under'], 'arm'), armB.inputs[0])
    ra = math_('ADD', math_('MULTIPLY', armA.outputs[1], 0.5), s['rough'] * 0.62, True) if 'rough' in s else armA.outputs[1]
    L(mix(mask, ra, armB.outputs[1], 'FLOAT'), bsdf.inputs['Roughness'])
    L(mix(mask, float(s['metal']), 0.0, 'FLOAT'), bsdf.inputs['Metallic'])
    nm = N('ShaderNodeNormalMap'); nm.uv_map = 'UVMap'; nm.inputs['Strength'].default_value = 0.9
    L(mix(mask, tex(s['base'], 'nor'), tex(s['under'], 'nor')), nm.inputs['Color'])
    L(nm.outputs[0], bsdf.inputs['Normal'])
    return mat


def surfaces():
    for m in bpy.data.materials:
        if m.name in TABLE['materials']:
            surface(m.name)


def to_blender(v):
    return Vector((v[0], -v[2], v[1]))


def daylight():
    """Sun as a lamp, sky from the HDRI turned so its own sun sits behind the lamp."""
    sc, light = bpy.context.scene, TABLE['light']
    w = sc.world = bpy.data.worlds.new('sky')
    w.use_nodes = True
    nt = w.node_tree; nt.nodes.clear()
    env, bg, out, m, tc = (nt.nodes.new(t) for t in ('ShaderNodeTexEnvironment', 'ShaderNodeBackground', 'ShaderNodeOutputWorld', 'ShaderNodeMapping', 'ShaderNodeTexCoord'))
    env.image = bpy.data.images.load(str(maps.sky(MAP)), check_existing=True)
    d = to_blender(Vector(light['sun']).normalized())
    m.inputs['Rotation'].default_value = (0, 0, sky_turn() - math.atan2(d.y, d.x))
    nt.links.new(tc.outputs['Generated'], m.inputs[0]); nt.links.new(m.outputs[0], env.inputs[0])
    # the sun's own pixels are clipped, because the lamp already does that job
    cl = nt.nodes.new('ShaderNodeVectorMath'); cl.operation = 'MINIMUM'; cl.inputs[1].default_value = (light['skyMax'],) * 3
    nt.links.new(env.outputs[0], cl.inputs[0]); nt.links.new(cl.outputs[0], bg.inputs[0]); nt.links.new(bg.outputs[0], out.inputs[0])
    bg.inputs[1].default_value = light['sky']
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = light['power']; sun.angle = math.radians(0.6); sun.color = light['color']
    o = bpy.data.objects.new('sun', sun); o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); sc.collection.objects.link(o)
    return o


def sky_turn():
    """Azimuth of the brightest spot in the HDRI, in Blender's world mapping."""
    import numpy as np
    im = bpy.data.images.load(str(maps.sky(MAP)), check_existing=True)
    w, h = im.size
    px = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(px)
    lum = px.reshape(h, w, 4)[:, :, :3].sum(2)
    y, x = np.unravel_index(lum.argmax(), lum.shape)
    print(f'sky: sun at azimuth {360 * (x + 0.5) / w:.1f}, elevation {180 * (y + 0.5) / h - 90:.1f}')
    return math.pi - 2 * math.pi * (x + 0.5) / w


def gpu(samples):
    sc = bpy.context.scene
    p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = 'OPTIX'; p.get_devices()
    for d in p.devices:
        d.use = d.type == 'OPTIX'
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'GPU'; sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'


def camera(eye, target, lens):
    sc = bpy.context.scene
    c = bpy.data.cameras.new('cam'); c.lens = lens; c.clip_end = 2000
    o = bpy.data.objects.new('cam', c); o.location = to_blender(eye)
    o.rotation_euler = (to_blender(eye) - to_blender(target)).to_track_quat('Z', 'Y').to_euler()
    sc.collection.objects.link(o); sc.camera = o


def render(path, view, size=(1280, 720), samples=64, lens=35):
    sc = bpy.context.scene
    gpu(samples); camera(view[:3], view[3:], lens)
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]
    opt = {a[i][2:]: a[i + 1] for i in range(1, len(a) - 1) if a[i].startswith('--')}
    clear()
    module, _, name = a[0].partition(':')
    mod = importlib.import_module(module)
    use(getattr(mod, 'MAP', 'dock'))
    getattr(mod, f'build_{name}' if name else 'build')()
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
    print(f'{a[0]}: {tris} triangles in {len([o for o in bpy.data.objects if o.type == "MESH"])} objects')
    from kit import Kit
    g = Kit('ground'); g.box((-40, -0.2, -40), (40, 0, 40), 'conc_floor', bevel=0); g.build() if opt.get('ground', '1') == '1' else None
    surfaces(); daylight()
    for i, v in enumerate(opt.get('view', '6,2.2,6,0,1.2,0').split(';')):
        out = pathlib.Path(opt.get('out', str(ART / 'build' / f'{name or module}.png'))).resolve()
        out.parent.mkdir(parents=True, exist_ok=True)
        if i:
            out = out.with_stem(f'{out.stem}-{i + 1}')
        render(out, [float(x) for x in v.split(',')], tuple(int(x) for x in opt.get('size', '1280x720').split('x')), int(opt.get('samples', 64)), float(opt.get('lens', 35)))
        print('wrote', out)
