"""Prepare the desk turntable from ugarychev's "Vinyl player Pioneer" (CC BY 4.0).

    python3 artwork/turntable/prepare.py source.glb shared/assets/models/turntable/pioneer-xl-a700s.glb

The source merges everything by material. This splits it into loose parts and
regroups them as four nodes the room can move: Body, Platter (with the record),
Arm and Lid. Platter and Arm have their origins on their real pivots. Units are
metres, Y up, front +Z. Textures are resized to 512px (the record keeps 1024px).
Needs numpy and Pillow.
"""
import io, json, struct, sys
import numpy as np
from PIL import Image

RECORD_CENTRE = (-.0615, .0055)   # source coordinates (Z up)
ARM_PIVOT = (.137, .097)

raw = open(sys.argv[1], 'rb').read()
size = struct.unpack('<I', raw[12:16])[0]
src, blob = json.loads(raw[20:20 + size]), raw[28 + size:]


def accessor(i):
    a = src['accessors'][i]; v = src['bufferViews'][a['bufferView']]
    n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    t = np.dtype({5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']])
    offset = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.ndarray((a['count'], n), t, blob, offset, (v.get('byteStride') or n * t.itemsize, t.itemsize)).copy()


def loose_parts(pos, tri):
    """Label triangles by connected piece, welding vertices that share a position."""
    weld = np.unique(np.round(pos * 1e5).astype(int), axis=0, return_inverse=True)[1].ravel()
    parent = list(range(weld.max() + 1))
    def find(x):
        while parent[x] != x: parent[x] = parent[parent[x]]; x = parent[x]
        return x
    for a, b, c in weld[tri]:
        parent[find(b)] = find(a); parent[find(c)] = find(a)
    return np.array([find(x) for x in weld[tri[:, 0]]])


def part_name(material, lo, hi):
    centre = (lo + hi) / 2
    if material == 'glass': return 'Lid'
    on_axis = np.hypot(centre[0] - RECORD_CENTRE[0], centre[1] - RECORD_CENTRE[1]) < .004
    if on_axis and lo[2] > .08: return 'Platter'
    if material in ('steel_2.0', 'colored'): return 'Arm'
    if lo[2] > .113 and centre[0] < .11: return 'Arm'          # headshell and cartridge
    if lo[2] > .115 and centre[1] > .075: return 'Arm'         # gimbal and counterweight
    return 'Body'


groups = {}
for mesh in src['meshes']:
    for prim in mesh['primitives']:
        attr = prim['attributes']; mat = prim['material']; name = src['materials'][mat]['name']
        pos, nor, uv = (accessor(attr[k]) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0'))
        tri = accessor(prim['indices']).reshape(-1, 3).astype(int); label = loose_parts(pos, tri)
        for k in np.unique(label):
            t = tri[label == k]; p = pos[t.ravel()]
            groups.setdefault((part_name(name, p.min(0), p.max(0)), mat), []).append((pos, nor, uv, t))

out, views, accessors, nodes, meshes = bytearray(), [], [], [], []
def view(data, target=None):
    while len(out) % 4: out.append(0)
    views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(data), **({'target': target} if target else {})})
    out.extend(data); return len(views) - 1
def store(array, kind, component, target, bounds=False):
    a = {'bufferView': view(array.tobytes(), target), 'componentType': component, 'count': len(array), 'type': kind}
    if bounds: a.update(min=array.min(0).tolist(), max=array.max(0).tolist())
    accessors.append(a); return len(accessors) - 1

y_up = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1).astype('<f4')
origins = {'Platter': (RECORD_CENTRE[0], 0, -RECORD_CENTRE[1]), 'Arm': (ARM_PIVOT[0], 0, -ARM_PIVOT[1])}
for part in ('Body', 'Platter', 'Arm', 'Lid'):
    prims, origin, triangles = [], np.array(origins.get(part, (0, 0, 0)), '<f4'), 0
    for (owner, mat), pieces in sorted(groups.items()):
        if owner != part: continue
        verts, index, base = [], [], 0
        for pos, nor, uv, tri in pieces:
            used, inverse = np.unique(tri, return_inverse=True)
            verts.append((y_up(pos[used]) - origin, y_up(nor[used]), uv[used].astype('<f4')))
            index.append(inverse.ravel() + base); base += len(used)
        p, n, u = (np.concatenate(x) for x in zip(*verts)); ix = np.concatenate(index).astype('<u2')
        triangles += len(ix) // 3
        prims.append({'attributes': {'POSITION': store(p, 'VEC3', 5126, 34962, True), 'NORMAL': store(n, 'VEC3', 5126, 34962),
                                     'TEXCOORD_0': store(u, 'VEC2', 5126, 34962)},
                      'indices': store(ix.reshape(-1, 1), 'SCALAR', 5123, 34963), 'material': mat})
    meshes.append({'name': part, 'primitives': prims})
    nodes.append({'name': part, 'mesh': len(meshes) - 1, 'translation': origin.tolist()})
    print(part, len(prims), 'materials', triangles, 'triangles')

plastic = next(m for m in src['materials'] if m['name'] == 'plastic')['pbrMetallicRoughness']
sharp = {src['textures'][plastic[k]['index']]['source'] for k in ('baseColorTexture', 'metallicRoughnessTexture')}
images = []
for i, im in enumerate(src['images']):
    v = src['bufferViews'][im['bufferView']]; o = v.get('byteOffset', 0)
    picture = Image.open(io.BytesIO(blob[o:o + v['byteLength']])).convert('RGB')
    if i not in sharp: picture = picture.resize((512, 512), Image.LANCZOS)
    jpeg = io.BytesIO(); picture.save(jpeg, 'JPEG', quality=88, subsampling=0)
    images.append({'bufferView': view(jpeg.getvalue()), 'mimeType': 'image/jpeg'})

nodes.append({'name': 'Pioneer XL-A700S', 'children': [0, 1, 2, 3]})
while len(out) % 4: out.append(0)
gltf = {'asset': {'version': '2.0', 'extras': src['asset']['extras']}, 'scene': 0, 'scenes': [{'nodes': [4]}], 'nodes': nodes,
        'meshes': meshes, 'materials': src['materials'], 'textures': src['textures'], 'samplers': src['samplers'], 'images': images,
        'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(out)}]}
head = json.dumps(gltf, separators=(',', ':')).encode(); head += b' ' * (-len(head) % 4)
with open(sys.argv[2], 'wb') as f:
    f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(out)) + struct.pack('<I4s', len(head), b'JSON') + head
            + struct.pack('<I4s', len(out), b'BIN\0') + out)
print(28 + len(head) + len(out), 'bytes')
