"""The Bale Gardener Class's bale art (S12-U1): one hay bale drawn at three stages,
fresh, cooking and spent, on its edge with the cut ends up and the twine around
the sides, as Jeremy approved on Dec 20 ("These work").

Writes bale/art.js, which holds the three as SVG <symbol>s (bale-fresh,
bale-cooking, bale-spent) for the page to draw with <use>. Run it after
changing the drawing, then tools/build-bale-page.py.
Usage: python3 tools/bale_art.py            (writes bale/art.js)
       python3 tools/bale_art.py <stage> <out.svg>   (one stage, as its own SVG)
"""
import json, math, os, random, re, sys

W, H = 520, 360

def draw(STAGE):
  random.seed(11)

  S = {
   'fresh':   dict(h=1.00, sag=0,  bulge=7,  spread=0,  top='#f5d56e', front=('#f6c955', '#e3a937'), side=('#df9f30', '#c88624'),
                   fib_f=['#c4851f', '#d39a2e', '#b87a1c'], fib_s=['#a86d18', '#bf7f1e', '#93600f'], hi='#fde7a2', hi_n=70,
                   ring=('#fbe7a6', ['#c99630', '#b98422', '#d8a640'], '#a8761c'), rings=300, outline='#55350f',
                   wisp_top='#f8dc7c', wisp_f='#eebb44', wisp_s='#d7972a', twine_sag=3, twine=('#f6ecd0', '#d8c59a', '#8a6a3a'),
                   steam=0, mush=0, crumbs=0, broken=False),
   'cooking': dict(h=0.93, sag=7,  bulge=11, spread=6,  top='#d9ad58', front=('#d69d45', '#b37a2e'), side=('#b47a2c', '#946020'),
                   fib_f=['#9c6a22', '#ad7a2c', '#8a5a1a'], fib_s=['#7e5216', '#8f5f1c', '#6c440f'], hi='#e8c47a', hi_n=40,
                   ring=('#e6c785', ['#a87a2a', '#94681f', '#b78a36'], '#7c5516'), rings=240, outline='#4a2e0d',
                   wisp_top='#ddb15e', wisp_f='#c9913a', wisp_s='#a8722a', twine_sag=6, twine=('#e9dcb8', '#c8b285', '#76582e'),
                   steam=3, mush=0, crumbs=0, broken=False),
   'spent':   dict(h=0.74, sag=15, bulge=17, spread=14, top='#7d5c3a', front=('#77553a', '#5a3e27'), side=('#5c4029', '#45301d'),
                   fib_f=['#4e3520', '#5d4129', '#3f2a18'], fib_s=['#3c2816', '#4a321d', '#2f1f11'], hi='#9a7a55', hi_n=25,
                   ring=('#8f6d47', ['#5a3e25', '#4c341f', '#6a4b2e'], '#3a2614'), rings=120, outline='#2b1a0b',
                   wisp_top='#8c6a44', wisp_f='#6e4f33', wisp_s='#553b25', twine_sag=16, twine=('#cfc2a2', '#a99773', '#5e4628'),
                   steam=0, mush=0, crumbs=260, broken=False),
  }[STAGE]

  # Geometry: the front face, slumped by h and spread at the base
  # Longer and lower than a cube, like a real bale on its edge (Jeremy, |M1833: "a little more rectangular").
  base_y = 318
  A0, B0 = (46, 178), (392, 178)
  height = (base_y - A0[1]) * S['h']
  A = (A0[0] + S['spread'] * 0.4, base_y - height); B = (B0[0] - S['spread'] * 0.2, base_y - height)
  C = (B0[0] + S['spread'] * 0.5, base_y); D = (A0[0] - S['spread'], base_y)
  DX, DY = 84, -54 * (0.9 + 0.1 * S['h'])
  A2 = (A[0] + DX, A[1] + DY); B2 = (B[0] + DX, B[1] + DY); C2 = (C[0] + DX + S['spread'] * 0.4, C[1] + DY)
  BULGE, SAG = S['bulge'], S['sag']
  T1, T2 = 0.33, 0.69

  def lerp(p, q, t): return (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
  def mid(p, q): return lerp(p, q, 0.5)
  def push(p, d): return (p[0] + d[0], p[1] + d[1])

  out = []
  add = out.append
  add('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d">' % (W, H, W, H))
  add('<ellipse cx="%.1f" cy="%.1f" rx="%d" ry="20" fill="#000" opacity="0.18"/>' % ((D[0] + C2[0]) / 2 + 8, base_y + 8, 250 + S['spread'] * 2))

  def soft_face(ps, normals):
    d = 'M%.1f %.1f' % ps[0]
    for i in range(4):
      p, q = ps[i], ps[(i + 1) % 4]
      c = push(mid(p, q), normals[i])
      d += ' Q%.1f %.1f %.1f %.1f' % (c[0], c[1], q[0], q[1])
    return d + 'Z'

  # Top edges sag down in the middle as the bale slumps; the sides swell
  FRONT = soft_face([A, B, C, D], [(0, -BULGE * 0.6 + SAG), (BULGE, 0), (0, BULGE * 0.7), (-BULGE, 0)])
  SIDE = soft_face([B, B2, C2, C], [(1, -BULGE * 0.6 + SAG), (BULGE, 0), (BULGE * 0.6, BULGE * 0.7), (BULGE * 0.3, 0)])
  TOP = soft_face([A, B, B2, A2], [(0, SAG), (BULGE * 0.6, -BULGE * 0.6 + SAG), (0, -BULGE + SAG), (-BULGE * 0.6, -BULGE * 0.4 + SAG)])
  add('<defs><clipPath id="cf"><path d="%s"/></clipPath><clipPath id="cs"><path d="%s"/></clipPath><clipPath id="ct"><path d="%s"/></clipPath>'
      '<linearGradient id="gf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="%s"/><stop offset="1" stop-color="%s"/></linearGradient>'
      '<linearGradient id="gs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="%s"/><stop offset="1" stop-color="%s"/></linearGradient></defs>'
      % (FRONT, SIDE, TOP, S['front'][0], S['front'][1], S['side'][0], S['side'][1]))

  # Compost behind and under the bale (spent): a mound spreading past the base
  def compost(n, layer):
    for _ in range(n):
      x = random.uniform(D[0] - 30, C2[0] + 25)
      edge = base_y if x < C[0] else base_y - (x - C[0]) / (C2[0] - C[0]) * (base_y - C2[1])
      y = edge + random.uniform(-14, 10) if layer == 'front' else edge - random.uniform(0, 8)
      r = random.uniform(2.5, 7.5)
      add('<ellipse cx="%.1f" cy="%.1f" rx="%.1f" ry="%.1f" fill="%s" stroke="%s" stroke-width="0.8"/>'
          % (x, y, r, r * 0.65, random.choice(['#3d281a', '#4e3423', '#2e1d12', '#5b3f28']), '#1e130b'))
  def heap():
    # a lumpy heap: bumps along its top edge, soft at the ends
    x0, x1 = D[0] - 26, C2[0] + 28
    yb = base_y + 16
    d = 'M%.1f %.1f' % (x0, yb)
    n = 14
    for i in range(n):
      xa = x0 + (x1 - x0) * (i + 0.5) / n; xb = x0 + (x1 - x0) * (i + 1) / n
      rise = 10 + 26 * math.sin(math.pi * (i + 1) / (n + 1)) + random.uniform(-6, 6)
      d += ' Q%.1f %.1f %.1f %.1f' % (xa, yb - rise - 8, xb, yb - rise * (0.4 if i == n - 1 else 0.85))
    d += ' L%.1f %.1f Q%.1f %.1f %.1f %.1f Z' % (x1, yb, (x0 + x1) / 2, yb + 16, x0, yb)
    add('<path d="%s" fill="#3e2919" stroke="#1e130b" stroke-width="2"/>' % d)
  add('<path d="%s" fill="%s"/>' % (TOP, S['top']))
  add('<path d="%s" fill="url(#gf)"/>' % FRONT)
  add('<path d="%s" fill="url(#gs)"/>' % SIDE)

  def fibers(clip, p_tl, p_tr, p_br, p_bl, n, colors, width):
    add('<g clip-path="url(#%s)">' % clip)
    for _ in range(n):
      u = random.random(); v = random.uniform(-0.1, 0.85)
      top = lerp(p_tl, p_tr, u); bot = lerp(p_bl, p_br, u)
      x0, y0 = lerp(top, bot, v)
      L = random.uniform(22, 60) * (0.75 + 0.25 * S['h']); lean = random.uniform(-6, 6) * (1 + (1 - S['h']) * 3)
      add('<path d="M%.1f %.1fq%.1f %.1f %.1f %.1f" stroke="%s" stroke-width="%.1f" fill="none" stroke-linecap="round" opacity="%.2f"/>'
          % (x0, y0, lean * 0.2 + random.uniform(-4, 4), L / 2, lean, L, random.choice(colors), width * random.uniform(0.7, 1.2), random.uniform(0.5, 0.95)))
    add('</g>')
  fibers('cf', A, B, C, D, 230, S['fib_f'], 2.3)
  fibers('cs', B, B2, C2, C, 120, S['fib_s'], 2.1)
  add('<g clip-path="url(#cf)">')
  for _ in range(S['hi_n']):
    u = random.random(); v = random.uniform(0, 0.85)
    x0, y0 = lerp(lerp(A, B, u), lerp(D, C, u), v)
    add('<path d="M%.1f %.1fq%.1f %.1f %.1f %.1f" stroke="%s" stroke-width="1.7" fill="none" stroke-linecap="round" opacity="0.8"/>' % (x0, y0, random.uniform(-2, 2), 8, random.uniform(-3, 3), random.uniform(12, 26), S['hi']))
  add('</g>')

  # The top: cut ends of the stalks
  add('<g clip-path="url(#ct)">')
  for _ in range(S['rings']):
    u, v = random.random(), random.random()
    x, y = lerp(lerp(A, B, u), lerp(A2, B2, u), v)
    y += SAG * 4 * u * (1 - u) * 0.8
    r = random.uniform(1.6, 3.2)
    add('<ellipse cx="%.1f" cy="%.1f" rx="%.1f" ry="%.1f" fill="%s" stroke="%s" stroke-width="0.9"/>' % (x, y, r, r * 0.62, S['ring'][0], random.choice(S['ring'][1])))
    add('<ellipse cx="%.1f" cy="%.1f" rx="%.1f" ry="%.1f" fill="%s" opacity="0.7"/>' % (x, y, r * 0.35, r * 0.22, S['ring'][2]))
  if STAGE == 'spent':   # crumbled, dark patches on the top
    for _ in range(60):
      u, v = random.random(), random.random()
      x, y = lerp(lerp(A, B, u), lerp(A2, B2, u), v)
      r = random.uniform(3, 8)
      add('<ellipse cx="%.1f" cy="%.1f" rx="%.1f" ry="%.1f" fill="%s" opacity="0.85"/>' % (x, y + SAG * 2.5 * u * (1 - u), r, r * 0.55, random.choice(['#3d281a', '#4e3423', '#5b3f28'])))
  add('</g>')

  # Twine: two belts around the sides, sinking deeper and going slack with age
  TW, TWM, TWD = S['twine']
  def strand(d, clip):
    add('<path d="%s" stroke="#3a240c" stroke-width="14" fill="none" opacity="0.3" clip-path="url(#%s)"/>' % (d, clip))
    add('<path d="%s" stroke="%s" stroke-width="8" fill="none" stroke-linecap="round"/>' % (d, TWD))
    add('<path d="%s" stroke="%s" stroke-width="5.6" fill="none" stroke-linecap="round"/>' % (d, TWM))
    add('<path d="%s" stroke="%s" stroke-width="2.4" fill="none" stroke-linecap="round" transform="translate(0,-1.2)"/>' % (d, TW))
  def twists(p, q, sag):
    n = int(math.dist(p, q) / 9)
    for i in range(1, n):
      x, y = lerp(p, q, i / n); y += sag * 4 * (i / n) * (1 - i / n)
      add('<path d="M%.1f %.1fl3.4 -4.6" stroke="%s" stroke-width="1.2" stroke-linecap="round"/>' % (x - 1.7, y + 2.3, TWD))
  def overlay(p, q, clip):
    for _ in range(int(math.dist(p, q) / 27)):
      x, y = lerp(p, q, random.random())
      add('<path d="M%.1f %.1fq%.1f 5 %.1f 13" stroke="%s" stroke-width="2.2" fill="none" stroke-linecap="round"/>' % (x, y - 7, random.uniform(-2, 2), random.uniform(-2, 2), (S['fib_f'] if clip == 'cf' else S['fib_s'])[0]))
  def belt(t, broken=False):
    f0 = push(lerp(A, D, t), (-BULGE * 0.8, 0)); f1 = lerp(B, C, t); s1 = push(lerp(B2, C2, t), (BULGE * 0.8, 0))
    sag = S['twine_sag']
    if broken:
      # snapped on the front: one end hangs loose from the left, the other from the corner
      p, q = f0, lerp(f0, f1, 0.42)
      c = push(mid(p, q), (0, sag))
      end = push(q, (14, 44))
      strand('M%.1f %.1fQ%.1f %.1f %.1f %.1f Q%.1f %.1f %.1f %.1f' % (p[0], p[1], c[0], c[1], q[0], q[1], q[0] + 16, q[1] + 10, end[0], end[1]), 'cf')
      p2 = lerp(f0, f1, 0.66); start = push(p2, (-16, 42))
      strand('M%.1f %.1fQ%.1f %.1f %.1f %.1f Q%.1f %.1f %.1f %.1f' % (start[0], start[1], p2[0] - 18, p2[1] + 12, p2[0], p2[1], (p2[0] + f1[0]) / 2, (p2[1] + f1[1]) / 2 + sag, f1[0], f1[1]), 'cf')
      c = push(mid(f1, s1), (0, sag * 0.8))
      strand('M%.1f %.1fQ%.1f %.1f %.1f %.1f' % (f1[0], f1[1], c[0], c[1], s1[0], s1[1]), 'cs')
      return
    for (p, q, clip) in ((f0, f1, 'cf'), (f1, s1, 'cs')):
      sg = sag if clip == 'cf' else sag * 0.7
      c = push(mid(p, q), (0, sg))
      strand('M%.1f %.1fQ%.1f %.1f %.1f %.1f' % (p[0], p[1], c[0], c[1], q[0], q[1]), clip)
      twists(p, q, sg * 0.5)
      overlay(p, q, clip)
  belt(T1, S['broken']); belt(T2)

  # Outlines
  for face in (FRONT, SIDE, TOP):
    add('<path d="%s" fill="none" stroke="%s" stroke-width="2.4"/>' % (face, S['outline']))

  def wisps(p, q, n, outward, light, lo=6, hi=16, normal_push=(0, 0)):
    for _ in range(n):
      x, y = push(lerp(p, q, random.random()), normal_push)
      ang = math.atan2(outward[1], outward[0]) + random.uniform(-0.55, 0.55) * (1 + (1 - S['h']) * 1.5)
      L = random.uniform(lo, hi); bend = random.uniform(-4, 4) * (1 + (1 - S['h']) * 3)
      ex, ey = math.cos(ang) * L, math.sin(ang) * L
      d = 'M%.1f %.1fq%.1f %.1f %.1f %.1f' % (x, y, ex / 2 + bend, ey / 2 - bend * 0.3, ex, ey)
      add('<path d="%s" stroke="%s" stroke-width="2.8" fill="none" stroke-linecap="round"/>' % (d, S['outline']))
      add('<path d="%s" stroke="%s" stroke-width="1.4" fill="none" stroke-linecap="round"/>' % (d, light))
  k = S['h']
  wisps(A2, B2, int(40 * k), (0, -1), S['wisp_top'], 8, 20, (0, -BULGE * 0.9 + SAG * 0.6))
  wisps(A, B, int(30 * k), (0, -1), S['wisp_top'], 5, 13, (0, -BULGE * 0.3 + SAG * 0.5))
  wisps(A, A2, 14, (-1, -0.5), S['wisp_top'], 6, 14, (-BULGE * 0.4, -BULGE * 0.3))
  wisps(B2, C2, 13, (1, 0.15), S['wisp_s'], 6, 14, (BULGE * 0.9, 0))
  wisps(A, D, 14, (-1, 0), S['wisp_f'], 6, 14, (-BULGE * 0.9, 0))
  wisps(D, C, 14, (0, 1), S['wisp_f'], 4, 10, (0, BULGE * 0.7))

  if S['crumbs'] > 100:
    heap()

  # Mushrooms near the base, on the front and side. None now (S12-U18): fungus is an observation, drawn by the page where it's seen.
  def mushroom(x, y, s, dried=False):
    cap, under, stem = (('#b9a58a', '#8c775c', '#d8ccb5') if dried else ('#f1e3c8', '#c9ad86', '#fbf4e6'))
    add('<path d="M%.1f %.1fq%.1f %.1f %.1f %.1f" stroke="%s" stroke-width="%.1f" stroke-linecap="round" fill="none"/>' % (x, y, -s * 0.15, -s * 0.6, 0, -s * 1.1, S['outline'], s * 0.55))
    add('<path d="M%.1f %.1fq%.1f %.1f %.1f %.1f" stroke="%s" stroke-width="%.1f" stroke-linecap="round" fill="none"/>' % (x, y, -s * 0.15, -s * 0.6, 0, -s * 1.1, stem, s * 0.35))
    cx, cy = x, y - s * 1.1
    add('<path d="M%.1f %.1f Q%.1f %.1f %.1f %.1f Z" fill="%s" stroke="%s" stroke-width="1.6"/>' % (cx - s, cy + s * 0.1, cx, cy - s * 1.1, cx + s, cy + s * 0.1, cap, S['outline']))
    add('<path d="M%.1f %.1f Q%.1f %.1f %.1f %.1f" fill="none" stroke="%s" stroke-width="1.6"/>' % (cx - s * 0.9, cy + s * 0.08, cx, cy + s * 0.35, cx + s * 0.9, cy + s * 0.08, under))
  spots = [(0.78, 0.86, 13)] if STAGE != 'spent' else [(0.74, 0.62, 10), (0.86, 0.66, 7), (0.3, 0.6, 8)]
  spots = spots if STAGE == 'spent' else [(0.78, 0.86, 13), (0.88, 0.9, 9), (0.7, 0.94, 8), (0.2, 0.9, 10), (0.94, 0.76, 7)]
  for i in range(S['mush']):
    u, v, s = spots[i]
    x, y = lerp(lerp(A, B, u), lerp(D, C, u), v)
    mushroom(x, y, s, dried=(STAGE == 'spent'))

  # Steam rising from the top (cooking): the heat inside
  for i in range(S['steam']):
    u = [0.3, 0.55, 0.78][i]
    x, y = lerp(lerp(A, B, u), lerp(A2, B2, u), 0.45)
    d = 'M%.1f %.1f c -12 -14 12 -24 0 -40 c -10 -12 8 -20 2 -32' % (x, y - 4)
    add('<path d="%s" stroke="#6b6b6b" stroke-width="13" fill="none" stroke-linecap="round" opacity="0.22"/>' % d)
    add('<path d="%s" stroke="#eeeeee" stroke-width="9" fill="none" stroke-linecap="round" opacity="0.7"/>' % d)

  # Crumbs at the base, in front
  compost(S['crumbs'] if S['crumbs'] < 100 else S['crumbs'] // 2, 'front')

  add('</svg>')
  svg = '\n'.join(out)
  for k in ('cf', 'cs', 'ct', 'gf', 'gs'):
    svg = svg.replace('id="%s"' % k, 'id="%s-%s"' % (k, STAGE)).replace('url(#%s)' % k, 'url(#%s-%s)' % (k, STAGE))
  return svg


def symbol(stage):
  svg = draw(stage)
  svg = re.sub(r'^<svg [^>]*>', '<symbol id="bale-%s" viewBox="0 0 %d %d">' % (stage, W, H), svg)
  assert svg.endswith('</svg>')
  return svg[:-len('</svg>')] + '</symbol>'


if __name__ == '__main__':
  if len(sys.argv) == 3:
    open(sys.argv[2], 'w').write(draw(sys.argv[1]))
  else:
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
    art = ''.join(symbol(s) for s in ('fresh', 'cooking', 'spent'))
    with open(os.path.join(root, 'bale', 'art.js'), 'w', encoding='utf-8') as f:
      f.write('// Generated by tools/bale_art.py: the bale art (S12-U1), a <symbol> for each stage. Edit that, then rerun it.\n')
      f.write('window.BALE_ART = ' + json.dumps(art) + ';\n')
    print('bale/art.js', len(art), 'characters')
