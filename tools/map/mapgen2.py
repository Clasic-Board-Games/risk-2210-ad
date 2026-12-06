"""Real-geography Earth board (classic 42 territories) + 13 ocean colony circles + Voronoi Moon.
Writes map.json in the same schema the engine/game use."""
import json, math
from shapely.geometry import shape, Polygon, MultiPolygon, Point, LineString, box
from shapely.ops import unary_union, voronoi_diagram, nearest_points, polylabel
from shapely.geometry import MultiPoint

W = 919.0
LON0, LAT0, LAT1 = -169.0, 83.0, -56.0
H = round(W * (LAT0 - LAT1) / 360.0, 1)
# board-style magnifier over Europe (like the printed board, which enlarges it)
MAGC, MAGR, MAGM = None, 120.0, 1.75
def mag(x, y):
    cx, cy = MAGC
    dx, dy = x - cx, y - cy; r = math.hypot(dx, dy)
    if r >= MAGR or r == 0: return x, y
    f = MAGM - (MAGM - 1) * r / MAGR
    return cx + dx * f, cy + dy * f
def X(lon):
    if lon < LON0: lon += 360
    return (lon - LON0) / 360.0 * W
def Y(lat): return (LAT0 - lat) / (LAT0 - LAT1) * H
MAGC = (X(14), Y(52))

# ---- territory ids (unchanged from the mockup) -> classic regions
LAND = {
 'n1': ('Frostgate', 'N'), 'n2': ('Tundra Reach', 'N'), 'n3': ('Glacier Crown', 'N'), 'n4': ('Cedar March', 'N'),
 'n5': ('Hollow Lakes', 'N'), 'n6': ('Port Aurora', 'N'), 'n7': ('Sierra Domes', 'N'), 'n8': ('Liberty Coast', 'N'), 'n9': ('Sunfire Isthmus', 'N'),
 's1': ('Emerald Spires', 'S'), 's2': ('Condor Ridge', 'S'), 's3': ('Rainglass Basin', 'S'), 's4': ('Silver Plains', 'S'),
 'e1': ('Ashfall Isle', 'E'), 'e2': ('Nordheim', 'E'), 'e3': ('Highmoor', 'E'), 'e4': ('Iron Pact', 'E'), 'e5': ('Steppe Bastion', 'E'), 'e6': ('Vale Concord', 'E'), 'e7': ('Marble Coast', 'E'),
 'f1': ('Dune Throne', 'F'), 'f2': ('Nile Spire', 'F'), 'f3': ('Jungle Citadel', 'F'), 'f4': ('Horn Ministry', 'F'), 'f5': ('Cape Sanctum', 'F'), 'f6': ('Vanilla Atoll', 'F'),
 'a1': ('Ural Bastion', 'A'), 'a2': ('Taiga Wastes', 'A'), 'a3': ('Permafrost Hold', 'A'), 'a4': ('Amber Reach', 'A'), 'a5': ('Kamchat Spur', 'A'), 'a6': ('Khanate Forge', 'A'),
 'a7': ('Pass of Kings', 'A'), 'a8': ('Jade Megacity', 'A'), 'a9': ('Neo Kyoto', 'A'), 'a10': ('Oasis Accord', 'A'), 'a11': ('Monsoon Union', 'A'), 'a12': ('Temple Delta', 'A'),
 'u1': ('Spice Cartel', 'U'), 'u2': ('Fern Isles', 'U'), 'u3': ('Red Frontier', 'U'), 'u4': ('Proving Grounds', 'U'),
}
CONT = {'N': ('Borealis', 5), 'S': ('Verdania', 2), 'E': ('Old Crown', 5), 'F': ('Sahel Reach', 3), 'A': ('Greater Khanate', 7), 'U': ('Coral Expanse', 2)}

C = {}
def put(t, names):
    for n in names: C[n] = t
put('n3', ['Greenland']); put('e1', ['Iceland'])
put('n9', ['Mexico', 'Guatemala', 'Belize', 'Honduras', 'El Salvador', 'Nicaragua', 'Costa Rica', 'Panama', 'Cuba', 'Jamaica', 'Haiti', 'Dominican Rep.', 'Bahamas', 'Puerto Rico'])
put('s1', ['Venezuela', 'Colombia', 'Guyana', 'Suriname', 'Trinidad and Tobago'])
put('s2', ['Peru', 'Ecuador', 'Bolivia'])
put('s3', ['Brazil'])
put('s4', ['Argentina', 'Chile', 'Uruguay', 'Paraguay', 'Falkland Is.'])
put('e3', ['United Kingdom', 'Ireland', 'Isle of Man'])
put('e2', ['Norway', 'Sweden', 'Finland', 'Åland'])
put('e6', ['Spain', 'Portugal', 'Andorra', 'Monaco'])
put('e4', ['Germany', 'Netherlands', 'Belgium', 'Luxembourg', 'Denmark', 'Poland', 'Czechia', 'Slovakia', 'Austria', 'Switzerland', 'Liechtenstein'])
put('e7', ['Italy', 'San Marino', 'Vatican', 'Malta', 'Slovenia', 'Croatia', 'Bosnia and Herz.', 'Serbia', 'Montenegro', 'Kosovo', 'Albania', 'Macedonia', 'Greece', 'Bulgaria', 'Romania', 'Hungary'])
put('e5', ['Ukraine', 'Belarus', 'Moldova', 'Lithuania', 'Latvia', 'Estonia'])
put('a10', ['Iran', 'Iraq', 'Syria', 'Jordan', 'Israel', 'Palestine', 'Lebanon', 'Saudi Arabia', 'Yemen', 'Oman', 'United Arab Emirates', 'Qatar', 'Bahrain', 'Kuwait', 'Turkey', 'Cyprus', 'N. Cyprus', 'Georgia', 'Armenia', 'Azerbaijan'])
put('a7', ['Afghanistan', 'Kazakhstan', 'Turkmenistan', 'Uzbekistan', 'Kyrgyzstan', 'Tajikistan'])
put('a11', ['India', 'Pakistan', 'Nepal', 'Bhutan', 'Bangladesh', 'Sri Lanka', 'Siachen Glacier'])
put('a8', ['Taiwan', 'Hong Kong', 'Macao'])
put('a6', ['Mongolia', 'North Korea', 'South Korea']); put('a9', ['Japan'])
put('a12', ['Myanmar', 'Thailand', 'Laos', 'Cambodia', 'Vietnam', 'Singapore'])
put('u1', ['Brunei', 'Timor-Leste', 'Philippines'])
put('u2', ['Papua New Guinea'])
put('f1', ['Morocco', 'W. Sahara', 'Algeria', 'Tunisia', 'Mauritania', 'Mali', 'Niger', 'Senegal', 'Gambia', 'Guinea-Bissau', 'Guinea', 'Sierra Leone', 'Liberia', "Côte d'Ivoire", 'Burkina Faso', 'Ghana', 'Togo', 'Benin', 'Nigeria'])
put('f2', ['Egypt', 'Libya'])
put('f4', ['Sudan', 'S. Sudan', 'Ethiopia', 'Eritrea', 'Djibouti', 'Somalia', 'Somaliland', 'Kenya', 'Uganda', 'Tanzania', 'Rwanda', 'Burundi'])
put('f1', ['Chad']); put('f3', ['Cameroon', 'Central African Rep.', 'Congo', 'Dem. Rep. Congo', 'Gabon', 'Eq. Guinea'])
put('f5', ['Angola', 'Zambia', 'Malawi', 'Mozambique', 'Zimbabwe', 'Botswana', 'Namibia', 'South Africa', 'Lesotho', 'eSwatini'])
put('f6', ['Madagascar'])

# countries split between several territories: seeds (lon,lat) per territory
SPLIT = {
 'United States of America': {'n1': [(-152, 64), (-136, 59)], 'n7': [(-113, 42), (-118, 36)], 'n8': [(-84, 37), (-78, 41)]},
 'Canada': {'n2': [(-118, 64), (-100, 70), (-95, 76), (-72, 68)], 'n4': [(-116, 54)], 'n5': [(-90, 51), (-96, 56)], 'n6': [(-71, 52), (-66, 56)]},
 'Russia': {'e5': [(40, 56), (38, 64), (45, 50)], 'a1': [(64, 58), (62, 66), (76, 53)], 'a2': [(88, 66), (90, 74), (92, 57)], 'a3': [(122, 66), (125, 72)],
            'a4': [(106, 56), (122, 54)], 'a5': [(158, 60), (170, 66), (136, 50)]},
 'China': {'a8': [(105, 33), (88, 38), (115, 28)], 'a6': [(124, 46)]},
 'France': {'e6': [(2, 46)], 's1': [(-53, 4)]},
 'Malaysia': {'a12': [(102, 4)], 'u1': [(115, 3)]},
 'Indonesia': {'u1': [(105, -2), (115, -2), (122, -3)], 'u2': [(138, -4)]},
 'Australia': {'u3': [(122, -25), (132, -18)], 'u4': [(145, -27), (146, -42)]},
}
# drop far-flung bits
def keep(name, lon, lat, area):
    if lat < -57: return False
    if name == 'United States of America' and lat < 25 and lon < -150: return False  # Hawaii
    if name == 'Spain' and lat < 30: return False
    if name in ('France',) and not ((-6 < lon < 10 and 41 < lat < 52) or (-55 < lon < -51 and 2 < lat < 6)): return False
    if name == 'Norway' and lat > 74: return False
    if name == 'Portugal' and lon < -12: return False
    if name == 'Chile' and lon < -80: return False
    if name == 'Ecuador' and lon < -85: return False
    if name == 'Australia' and (lon > 155 or lon < 110): return False
    if area < 0.25 and name not in ('Singapore', 'Bahrain', 'Malta', 'Hong Kong', 'Macao'): return False
    return True

g = json.load(open('/tmp/geo/c50.json'))
def tx(geom):
    def ring(coords):
        pts = []
        for lon, lat in coords:
            lat = max(min(lat, LAT0), LAT1)
            pts.append((X(lon), Y(lat)))
        return pts
    out = []
    polys = [geom] if geom.geom_type == 'Polygon' else list(geom.geoms)
    for p in polys:
        lon, lat = p.representative_point().x, p.representative_point().y
        out.append((p, lon, lat))
    return out

def proj(p):
    # shift a whole polygon east when it lies west of the board's left edge (Chukotka, St Lawrence Is.)
    whole = p.representative_point().x < LON0
    def P(a, b):
        if whole or a < LON0: a += 360
        return mag((a - LON0) / 360.0 * W, Y(max(min(b, LAT0), LAT1)))
    ext = [P(a, b) for a, b in p.exterior.coords]
    holes = [[P(a, b) for a, b in r.coords] for r in p.interiors]
    q = Polygon(ext, holes)
    return q if q.is_valid else q.buffer(0)

parts = {t: [] for t in LAND}
miss = set()
for f in g['features']:
    name = f['properties']['name']
    if name not in C and name not in SPLIT: miss.add(name); continue
    geom = shape(f['geometry'])
    polys = [geom] if geom.geom_type == 'Polygon' else list(geom.geoms)
    for p in polys:
        rp = p.representative_point(); lon, lat = rp.x, rp.y
        if not keep(name, lon, lat, p.area): continue
        # Russia/Fiji polygons straddling the antimeridian are already split in the data
        q = proj(p)
        if q.is_empty: continue
        if name in C:
            parts[C[name]].append(q); continue
        seeds = [(t,) + mag(X(a), Y(b)) for t, lst in SPLIT[name].items() for (a, b) in lst]
        if len(SPLIT[name]) == 1:
            parts[seeds[0][0]].append(q); continue
        vor = voronoi_diagram(MultiPoint([(x, y) for _, x, y in seeds]), envelope=box(-50, -50, W + 50, H + 50))
        for cell in vor.geoms:
            hit = [s for s in seeds if cell.contains(Point(s[1], s[2]))]
            if not hit: continue
            piece = cell.intersection(q)
            if not piece.is_empty: parts[hit[0][0]].append(piece)

terrgeo = {}
for t, lst in parts.items():
    u = unary_union(lst).buffer(0.35).buffer(-0.35)
    terrgeo[t] = u.simplify(0.28, preserve_topology=True)

# carve a hairline gap where two non-adjacent territories would touch (4-corner spots)
for a, b in [('n6', 'n2'), ('a2', 'a7')]:
    terrgeo[a] = terrgeo[a].difference(terrgeo[b].buffer(0.9))

def path(geom):
    polys = [geom] if geom.geom_type == 'Polygon' else [x for x in getattr(geom, 'geoms', []) if x.geom_type == 'Polygon']
    out = []
    for p in polys:
        if p.area < 1.2: continue
        for r in [p.exterior] + list(p.interiors):
            cs = list(r.coords)[:-1]
            out.append('M' + 'L'.join('%.1f %.1f' % c for c in cs) + 'Z')
    return ''.join(out)

def label_pt(geom):
    polys = [geom] if geom.geom_type == 'Polygon' else list(geom.geoms)
    big = max(polys, key=lambda p: p.area)
    pt = polylabel(big, tolerance=0.5)
    return pt.x, pt.y

ADJ = {
 'n1': ['n2', 'n4', 'a5'], 'n2': ['n1', 'n4', 'n5', 'n3'], 'n3': ['n2', 'n5', 'n6', 'e1'], 'n4': ['n1', 'n2', 'n5', 'n7'],
 'n5': ['n2', 'n4', 'n7', 'n8', 'n6', 'n3'], 'n6': ['n5', 'n8', 'n3'], 'n7': ['n4', 'n5', 'n8', 'n9'], 'n8': ['n7', 'n5', 'n6', 'n9'],
 'n9': ['n7', 'n8', 's1'], 's1': ['n9', 's2', 's3'], 's2': ['s1', 's3', 's4'], 's3': ['s1', 's2', 's4', 'f1'], 's4': ['s2', 's3'],
 'e1': ['n3', 'e3', 'e2'], 'e2': ['e1', 'e3', 'e4', 'e5'], 'e3': ['e1', 'e2', 'e4', 'e6'], 'e4': ['e3', 'e2', 'e5', 'e7', 'e6'],
 'e6': ['e3', 'e4', 'e7', 'f1'], 'e7': ['e6', 'e4', 'e5', 'a10', 'f2', 'f1'], 'e5': ['e2', 'e4', 'e7', 'a10', 'a7', 'a1'],
 'f1': ['s3', 'e6', 'e7', 'f2', 'f4', 'f3'], 'f2': ['f1', 'e7', 'a10', 'f4'], 'f4': ['f2', 'f1', 'f3', 'f5', 'f6', 'a10'],
 'f3': ['f1', 'f4', 'f5'], 'f5': ['f3', 'f4', 'f6'], 'f6': ['f5', 'f4'],
 'a1': ['e5', 'a2', 'a8', 'a7'], 'a2': ['a1', 'a3', 'a4', 'a6', 'a8'], 'a3': ['a2', 'a5', 'a4'], 'a5': ['a3', 'a4', 'a6', 'a9', 'n1'],
 'a4': ['a2', 'a3', 'a5', 'a6'], 'a6': ['a4', 'a2', 'a5', 'a9', 'a8'], 'a9': ['a5', 'a6'], 'a7': ['e5', 'a1', 'a8', 'a11', 'a10'],
 'a8': ['a7', 'a1', 'a2', 'a6', 'a12', 'a11'], 'a10': ['e5', 'a7', 'a11', 'f2', 'f4', 'e7'], 'a11': ['a10', 'a7', 'a8', 'a12'],
 'a12': ['a11', 'a8', 'u1'], 'u1': ['a12', 'u2', 'u3'], 'u2': ['u1', 'u4', 'u3'], 'u3': ['u1', 'u2', 'u4'], 'u4': ['u2', 'u3'],
}
# ---- ocean colonies (positions read off the real board photo; links = the lines printed on it)
WATER = [
 ('w1', 'Kelp Haven', 'P', -146, 51, ['n4', 'n1']), ('w2', 'Tidewell Trench', 'P', -141, 33, ['n7']), ('w3', 'Sunken Arcology', 'P', -118, 13, ['n9']),
 ('w4', 'Salt Hollow', 'NA', -58, 34, ['n8']), ('w5', 'Harbor Deep', 'NA', -37, 13, ['s3']), ('w6', 'Lantern Shoals', 'NA', -27, 45, ['e6', 'e3']),
 ('w7', 'Ivory Shelf', 'SA', -38, -34, ['s4']), ('w8', 'Brine Fields', 'SA', -11, -19, ['f3']),
 ('w9', 'Pearl Gulf', 'I', 66, 4, ['a11']), ('w10', 'Coral Forge', 'I', 61, -22, ['f6']), ('w11', 'Ember Reef', 'I', 92, -30, ['u3']),
 ('w12', 'Kuro Current', 'AP', 160, 30, ['a9']), ('w13', 'Typhoon Gate', 'AP', 164, 6, ['u2']),
]
WCHAIN = [('w1', 'w2'), ('w2', 'w3'), ('w4', 'w6'), ('w4', 'w5'), ('w7', 'w8'), ('w9', 'w10'), ('w10', 'w11'), ('w12', 'w13'), ('w3', 'w12')]
SEAS = {'P': ('Tidewell Pacific', 2), 'NA': ('North Gyre', 2), 'SA': ('South Gyre', 1), 'I': ('Monsoon Basin', 2), 'AP': ('Kuro Shelf', 1)}
WR = 14.0

terr = {}
for t, (n, k) in LAND.items():
    cx, cy = label_pt(terrgeo[t])
    terr[t] = {'id': t, 'name': n, 'type': 'land', 'group': k, 'cx': round(cx, 1), 'cy': round(cy, 1), 'd': path(terrgeo[t]), 'adj': list(ADJ[t]), 'hexes': round(terrgeo[t].area / 30)}
for (i, n, s, lon, lat, land) in WATER:
    cx, cy = mag(X(lon), Y(lat))
    d = 'M%.1f %.1fa%g %g 0 1 0 %g 0a%g %g 0 1 0 %g 0Z' % (cx - WR, cy, WR, WR, 2 * WR, WR, WR, -2 * WR)
    terr[i] = {'id': i, 'name': n, 'type': 'water', 'group': s, 'cx': round(cx, 1), 'cy': round(cy, 1), 'd': d, 'adj': list(land), 'hexes': 6, 'r': WR}
    for l in land: terr[l]['adj'].append(i)
for a, b in WCHAIN:
    terr[a]['adj'].append(b); terr[b]['adj'].append(a)

# sanity: symmetric, land borders that touch must be adjacent
for a in terr:
    for b in terr[a]['adj']:
        assert a in terr[b]['adj'], (a, b)
for a in LAND:
    for b in LAND:
        if a < b and terrgeo[a].distance(terrgeo[b]) < 0.3 and b not in ADJ[a]: print('touching but not adjacent', a, b, terrgeo[a].intersection(terrgeo[b].buffer(0.3)).centroid)

# ---- link lines to draw (sea lanes + colony tethers): [a, b, x1, y1, x2, y2, wrap]
links = []
def lane(a, b):
    A, B = terrgeo[a], terrgeo[b]
    p, q = nearest_points(A, B)
    return [a, b, round(p.x, 1), round(p.y, 1), round(q.x, 1), round(q.y, 1), 0]
for a in LAND:
    for b in ADJ[a]:
        if a < b and terrgeo[a].distance(terrgeo[b]) > 1.0:
            if {a, b} == {'n1', 'a5'}: continue
            links.append(lane(a, b))
links.append(['n1', 'a5', 0, 0, 0, 0, 1])
for (i, n, s, lon, lat, land) in WATER:
    c = Point(terr[i]['cx'], terr[i]['cy'])
    for l in land:
        q = nearest_points(c, terrgeo[l])[1]
        dx, dy = q.x - c.x, q.y - c.y; L = math.hypot(dx, dy) or 1
        links.append([i, l, round(c.x + dx / L * WR, 1), round(c.y + dy / L * WR, 1), round(q.x, 1), round(q.y, 1), 2])
for a, b in WCHAIN:
    A, B = terr[a], terr[b]
    if (a, b) == ('w3', 'w12'):
        links.append([a, b, 0, 0, 0, 0, 3]); continue
    dx, dy = B['cx'] - A['cx'], B['cy'] - A['cy']; L = math.hypot(dx, dy)
    links.append([a, b, round(A['cx'] + dx / L * WR, 1), round(A['cy'] + dy / L * WR, 1), round(B['cx'] - dx / L * WR, 1), round(B['cy'] - dy / L * WR, 1), 2])

# continent outlines (for the board-style glow) + whole-land clip
coast = {}
for k in CONT:
    coast[k] = path(unary_union([terrgeo[t] for t in LAND if LAND[t][1] == k]).buffer(0.6).simplify(0.4))

# ---- MOON: disc with 14 Voronoi regions in 3 colonies (Selene Prime 6 / Harrowfield 4 / Vesper Reach 4)
MC0, MRAD = (135.0, 125.0), 116.0
MOON_T = [
 ('m1', 'Kepler Gate', 'MS', 40, 150, True), ('m2', 'Basalt Sea', 'MS', 98, 160, False), ('m3', 'Ridge of Ash', 'MS', 160, 160, False),
 ('m4', 'Cinder Field', 'MS', 220, 152, False), ('m5', 'Quiet Crater', 'MS', 100, 212, False), ('m6', 'Gravemarsh', 'MS', 170, 214, False),
 ('m7', 'Dewfall Port', 'MC', 34, 92, True), ('m8', 'Hollow Sea', 'MC', 86, 108, False), ('m9', 'Stormglass', 'MC', 82, 48, False), ('m10', 'Rain Terrace', 'MC', 128, 72, False),
 ('m11', 'Rim Station', 'MD', 238, 96, True), ('m12', 'Aster Plateau', 'MD', 182, 46, False), ('m13', 'Serene Basin', 'MD', 180, 104, False), ('m14', 'Nectar Bay', 'MD', 140, 18, False),
]
COLONY = {'MS': ('Selene Prime', 4), 'MC': ('Harrowfield', 2), 'MD': ('Vesper Reach', 2)}
disc = Point(*MC0).buffer(MRAD, 64)
vor = voronoi_diagram(MultiPoint([(x, y) for _, _, _, x, y, _ in MOON_T]), envelope=box(-100, -100, 400, 400))
mgeo = {}
for cell in vor.geoms:
    for (i, n, g2, x, y, land) in MOON_T:
        if cell.contains(Point(x, y)): mgeo[i] = cell.intersection(disc)
for (i, n, g2, x, y, land) in MOON_T:
    cx, cy = label_pt(mgeo[i])
    adj = [j for j in mgeo if j != i and mgeo[i].intersection(mgeo[j]).length > 2]
    terr[i] = {'id': i, 'name': n, 'type': 'moon', 'group': g2, 'landing': land, 'cx': round(cx, 1), 'cy': round(cy, 1), 'd': path(mgeo[i]), 'adj': adj, 'hexes': 4}
mcoast = {k: path(unary_union([mgeo[i] for i in mgeo if terr[i]['group'] == k])) for k in COLONY}

# label width: horizontal room through the territory just under the piece
def lwidth(geom, cx, y):
    ln = LineString([(cx - 400, y), (cx + 400, y)]).intersection(geom)
    segs = [ln] if ln.geom_type == 'LineString' else list(getattr(ln, 'geoms', []))
    best = 0
    for sg in segs:
        xs = [c[0] for c in sg.coords]
        if xs and min(xs) - 1 <= cx <= max(xs) + 1: best = max(best, min(cx - min(xs), max(xs) - cx) * 2)
    return round(best, 1)
for t in LAND: terr[t]['lw'] = lwidth(terrgeo[t], terr[t]['cx'], terr[t]['cy'] + 5)
for i in mgeo: terr[i]['lw'] = lwidth(mgeo[i], terr[i]['cx'], terr[i]['cy'] + 8)

GROUPS = {}
for k, (n, b) in CONT.items(): GROUPS[k] = {'name': n, 'bonus': b, 'type': 'land'}
for k, (n, b) in SEAS.items(): GROUPS[k] = {'name': n, 'bonus': b, 'type': 'water'}
for k, (n, b) in COLONY.items(): GROUPS[k] = {'name': n, 'bonus': b, 'type': 'moon'}
for k in GROUPS: GROUPS[k]['members'] = [t for t in terr if terr[t]['group'] == k]

out = {'W': W, 'H': H, 'terr': terr, 'groups': GROUPS, 'links': links, 'coast': coast, 'mcoast': mcoast}
json.dump(out, open('/home/user/orbitfall/map.json', 'w'))
if __name__ == '__main__':
    print('missing countries:', sorted(miss))
    print(W, H, len(terr), 'bytes', len(json.dumps(out)))
    for k, v in GROUPS.items(): print(k, v['name'], len(v['members']), v['bonus'])
    for i in sorted(mgeo): print(i, terr[i]['adj'])
