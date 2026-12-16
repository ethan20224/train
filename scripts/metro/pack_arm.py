"""Pack _src/ao.jpg (R) + _src/rough.jpg (G) + zero metal (B) into arm.jpg. Blender headless helper for fetch-textures.mjs."""
import os
import sys

import bpy
import numpy as np

d = sys.argv[sys.argv.index('--dir') + 1]


def load(n):
    p = os.path.join(d, '_src', n)
    if not os.path.isfile(p):
        return None
    im = bpy.data.images.load(p)
    im.colorspace_settings.name = 'Non-Color'
    w, h = im.size
    a = np.empty(w * h * 4, dtype=np.float32)
    im.pixels.foreach_get(a)
    return w, h, a.reshape(h, w, 4)[..., 0]


r = load('rough.jpg')
ao = load('ao.jpg')
w, h, rough = r
out = np.ones((h, w, 4), dtype=np.float32)
out[..., 0] = ao[2] if ao else 1.0
out[..., 1] = rough
out[..., 2] = 0.0
im = bpy.data.images.new('arm', w, h, alpha=False)
im.colorspace_settings.name = 'Non-Color'
im.pixels.foreach_set(out.ravel())
im.filepath_raw = os.path.join(d, 'arm.jpg')
im.file_format = 'JPEG'
bpy.context.scene.render.image_settings.quality = 92
im.save()
