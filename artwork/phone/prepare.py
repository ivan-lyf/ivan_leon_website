"""Prepare the desk phone from Macky's "Low Poly iPhone 1st Gen" (CC BY 4.0).

    assimp export iphone1.blend iphone.obj
    python3 artwork/phone/prepare.py iphone.obj iphone_0.jpeg shared/assets/models/phone/iphone.glb

Lays the phone flat: metres at the real 115 mm length, screen centred on the
origin and facing +Y, top edge towards -Z, back resting at Y = 0. The shape is
unchanged. The picture's home screen and the logo on the back are painted out;
the room draws its own live screen (shared/penthouse-phone.js). Needs numpy, Pillow.
"""
import io, json, struct, sys
from collections import defaultdict
import numpy as np
from PIL import Image

LENGTH = .115
# name, base colour factor, metalness, roughness, uses the picture
LOOK = {
    'Material': ('Glass', (1, 1, 1), .1, .12, True), 'Material.001': ('Back', (1, 1, 1), .45, .38, True),
    'Material.002': ('Rim', (1, 1, 1), .75, .2, True), 'Material.006': ('Screen', (.005, .005, .006), .1, .12, False),
}
BUTTON = ('Buttons', (.02, .02, .022), .3, .4, False)

pos, tex, faces, name = [], [], defaultdict(list), None
for line in open(sys.argv[1]):
    w = line.split()
    if not w: continue
    if w[0] == 'v': pos.append([float(x) for x in w[1:4]])
    elif w[0] == 'vt': tex.append([float(x) for x in w[1:3]])
    elif w[0] == 'usemtl': name = w[1]
    elif w[0] == 'f':
        face = [[int(x or 0) - 1 for x in c.split('/')[:2]] for c in w[1:]]
        # The source's body is wound inside out (its material is double-sided); the buttons are not.
        faces[name].append(face[::-1] if name in LOOK else face)
pos, tex = np.array(pos), np.array(tex)
screen = pos[[c[0] for c in faces['Material.006'][0]]]
middle, back = (screen.min(0) + screen.max(0)) / 2, pos[:, 0].min()
scale = LENGTH / np.ptp(pos[[c[0] for f in faces['Material.001'] for c in f], 2])
pos = np.stack([pos[:, 1] - middle[1], pos[:, 0] - back, middle[2] - pos[:, 2]], 1) * scale


def normal(face):
    p = pos[[c[0] for c in face]]
    n = np.cross(p, np.roll(p, -1, 0)).sum(0)   # Newell
    return n / (np.linalg.norm(n) or 1)


def triangles(face):
    """Ear clipping; a few of the faces are not convex."""
    n, ring, out = normal(face), list(range(len(face))), []
    p = pos[[c[0] for c in face]]
    side = lambda a, b, c: np.dot(np.cross(b - a, c - a), n)
    while len(ring) > 3:
        best = None
        for i, b in enumerate(ring):
            a, c = ring[i - 1], ring[(i + 1) % len(ring)]
            if side(p[a], p[b], p[c]) <= 1e-13: continue
            if any(min(side(p[a], p[b], p[k]), side(p[b], p[c], p[k]), side(p[c], p[a], p[k])) > 1e-13 for k in ring if k not in (a, b, c)): continue
            best = i; break
        if best is None: best = 1
        out.append((ring[best - 1], ring[best], ring[(best + 1) % len(ring)])); ring.pop(best)
    return out + [tuple(ring)]


# Shade smoothly across edges softer than 40 degrees.
around = defaultdict(list)
key = lambda i: tuple(np.round(pos[i] * 1e6).astype(int))
for group in faces.values():
    for face in group:
        p = pos[[c[0] for c in face]]; area = np.linalg.norm(np.cross(p, np.roll(p, -1, 0)).sum(0))
        for c in face: around[key(c[0])].append((normal(face), area))

groups = defaultdict(lambda: ([], [], [])); looks = {}
for material, group in faces.items():
    look = LOOK.get(material, BUTTON); looks[look[0]] = look; P, N, T = groups[look[0]]
    for face in group:
        n = normal(face)
        for tri in triangles(face):
            for k in tri:
                v, t = face[k]
                soft = sum(m * a for m, a in around[key(v)] if np.dot(m, n) > .766)
                P.append(pos[v]); N.append(soft / np.linalg.norm(soft)); T.append([tex[t][0], 1 - tex[t][1]] if t >= 0 else [0, 0])

image = Image.open(sys.argv[2]).convert('RGB')
image.paste((5, 5, 6), (199, 124, 512, 593))
image.paste(image.crop((785, 260, 865, 365)), (782, 131))
picture = io.BytesIO(); image.save(picture, 'JPEG', quality=86)

blob, views, accessors, primitives, materials = b'', [], [], [], []
def view(data, target=None):
    global blob
    blob += b'\0' * (-len(blob) % 4)
    views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data), **({'target': target} if target else {})})
    blob += data; return len(views) - 1
def accessor(a, kind):
    a = np.asarray(a, '<f4')
    accessors.append({'bufferView': view(a.tobytes(), 34962), 'componentType': 5126, 'count': len(a), 'type': kind,
                      **({'min': a.min(0).tolist(), 'max': a.max(0).tolist()} if kind == 'VEC3' else {})})
    return len(accessors) - 1
nodes, meshes = [], []
for label, (P, N, T) in groups.items():
    _, colour, metal, rough, pictured = looks[label]
    materials.append({'name': 'Phone ' + label.lower(), 'pbrMetallicRoughness': {'baseColorFactor': [*colour, 1], 'metallicFactor': metal, 'roughnessFactor': rough, **({'baseColorTexture': {'index': 0}} if pictured else {})}})
    meshes.append({'name': label, 'primitives': [{'attributes': {'POSITION': accessor(P, 'VEC3'), 'NORMAL': accessor(N, 'VEC3'), 'TEXCOORD_0': accessor(T, 'VEC2')}, 'material': len(materials) - 1}]})
    nodes.append({'name': 'PHONE_' + label, 'mesh': len(meshes) - 1})
    print(label, len(P) // 3, 'triangles', np.ptp(np.array(P), 0).round(5), 'y', np.array(P)[:, 1].min().round(5), np.array(P)[:, 1].max().round(5))
img = view(picture.getvalue()); blob += b'\0' * (-len(blob) % 4)
doc = {'asset': {'version': '2.0', 'copyright': 'Low Poly iPhone 1st Gen by Macky (sketchfab.com/mackydesign), CC BY 4.0, modified'},
       'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'materials': materials,
       'textures': [{'source': 0, 'sampler': 0}], 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}],
       'images': [{'bufferView': img, 'mimeType': 'image/jpeg'}], 'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}
head = json.dumps(doc, separators=(',', ':')).encode(); head += b' ' * (-len(head) % 4)
with open(sys.argv[3], 'wb') as out:
    out.write(struct.pack('<III', 0x46546C67, 2, 28 + len(head) + len(blob)) + struct.pack('<II', len(head), 0x4E4F534A) + head + struct.pack('<II', len(blob), 0x004E4942) + blob)
