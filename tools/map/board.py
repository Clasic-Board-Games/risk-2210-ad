# Board renderers (exec'd from build.py): real-geography Earth styled after the printed board, ocean colony medallions, cratered Moon.
CONTCOL = {'N': '#e9cf4c', 'S': '#cf7a3a', 'E': '#b65ad9', 'F': '#a6dde6', 'A': '#6fd04a', 'U': '#ee7a68'}
SEACOL = {'P': '#38d6ff', 'NA': '#ff3b4a', 'SA': '#3fe05a', 'I': '#ff8a1f', 'AP': '#ffe23b'}
MOONCOL = {'MS': '#8be04e', 'MC': '#ff8a3d', 'MD': '#b47cff'}

def defs():
    return '''<defs>
<pattern id="ofHex" width="17.32" height="30" patternUnits="userSpaceOnUse"><path d="M8.66 0L17.32 5v10L8.66 20 0 15V5zM8.66 20v10" fill="none" stroke="#9fe8ff" stroke-width=".35" opacity=".45"></path></pattern>
<pattern id="ofDev" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#2a0d0b"></rect><rect width="3" height="8" fill="#7a1f12"></rect></pattern>
<pattern id="ofGrid" width="25.5" height="25.5" patternUnits="userSpaceOnUse"><path d="M25.5 0V25.5H0" fill="none" stroke="#7fb6ff" stroke-width=".3" opacity=".35"></path></pattern>
<radialGradient id="ofSea" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#1a4fb8"></stop><stop offset=".55" stop-color="#0d2f86"></stop><stop offset="1" stop-color="#061a52"></stop></radialGradient>
<linearGradient id="ofSteel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c9ced6"></stop><stop offset=".35" stop-color="#7d8592"></stop><stop offset=".6" stop-color="#b3b9c3"></stop><stop offset="1" stop-color="#5d6470"></stop></linearGradient>
<radialGradient id="ofDome" cx="45%" cy="35%" r="70%"><stop offset="0" stop-color="#3f7dff"></stop><stop offset=".7" stop-color="#0d2a78"></stop><stop offset="1" stop-color="#06143d"></stop></radialGradient>
<radialGradient id="ofMoonG" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#e7e9ee"></stop><stop offset=".55" stop-color="#a3a8b3"></stop><stop offset="1" stop-color="#4a505c"></stop></radialGradient>
<filter id="ofGlow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2" result="b"></feGaussianBlur><feMerge><feMergeNode in="b"></feMergeNode><feMergeNode in="SourceGraphic"></feMergeNode></feMerge></filter>
<filter id="ofRelief" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="5" seed="7" result="n"></feTurbulence><feDiffuseLighting in="n" surfaceScale="3.2" lighting-color="#ffffff"><feDistantLight azimuth="225" elevation="38"></feDistantLight></feDiffuseLighting></filter>
<filter id="ofWaves" x="0" y="0" width="100%" height="100%"><feTurbulence type="turbulence" baseFrequency=".012 .05" numOctaves="3" seed="3" result="n"></feTurbulence><feColorMatrix in="n" type="matrix" values="0 0 0 0 .6  0 0 0 0 .8  0 0 0 0 1  0 0 0 .55 0"></feColorMatrix></filter>
<filter id="ofCrater" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="4" seed="11" result="n"></feTurbulence><feDiffuseLighting in="n" surfaceScale="2.4" lighting-color="#ffffff"><feDistantLight azimuth="235" elevation="45"></feDistantLight></feDiffuseLighting></filter>
</defs>'''

def _dome(cx, cy, r, col):
    return (f'<circle cx="{cx}" cy="{cy}" r="{r+2.2}" fill="#03091f"></circle>'
            f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#ofDome)" stroke="{col}" stroke-width="2.6"></circle>'
            f'<circle cx="{cx}" cy="{cy}" r="{r+1.6}" fill="none" stroke="{col}" stroke-width=".8" opacity=".55" filter="url(#ofGlow)"></circle>'
            f'<path d="M{cx-r*.62:.1f} {cy+r*.42:.1f}a{r*.62:.1f} {r*.62:.1f} 0 0 1 {r*1.24:.1f} 0z" fill="#9fd2ff33" stroke="#cfe8ff" stroke-width=".7"></path>'
            f'<path d="M{cx-r*.62:.1f} {cy+r*.42:.1f}h{r*1.24:.1f}M{cx-r*.3:.1f} {cy+r*.42:.1f}v{-r*.35:.1f}M{cx:.1f} {cy+r*.42:.1f}v{-r*.6:.1f}M{cx+r*.3:.1f} {cy+r*.42:.1f}v{-r*.35:.1f}" stroke="#cfe8ff" stroke-width=".6" opacity=".9"></path>')

def legend_rows():
    G = M['groups']
    return ([('LAND COLONIES', None)] + [(G[k]['name'], (CONTCOL[k], G[k]['bonus'])) for k in 'NSEFAU']
            + [('WATER COLONIES', None)] + [(G[k]['name'], (SEACOL[k], G[k]['bonus'])) for k in ['P', 'NA', 'SA', 'I', 'AP']])

def _bbox(d):
    nums = list(map(float, re.findall(r'-?\d+\.?\d*', d)))
    xs, ys = nums[0::2], nums[1::2]
    return min(xs), min(ys), max(xs), max(ys)

def _label(x, y, name, size, fill, halo, hw, lw=None, smax=None):
    # fit to the room available; wrap two-word names onto two lines when that reads bigger
    lines = [name.upper()]
    if lw is not None and not lw and smax: size = 5.2
    if lw:
        one = min(smax, lw * 0.92 / (len(name) * 0.66))
        words = name.upper().split(' ')
        two = min(smax, lw * 0.92 / (max(len(w) for w in words) * 0.66)) * 0.9 if len(words) > 1 else 0
        if two > one * 1.25: lines = [' '.join(words[:len(words)//2 or 1]), ' '.join(words[len(words)//2 or 1:])]; size = max(4.6, two)
        else: size = max(4.6, one)
    out = ''
    for i, ln in enumerate(lines):
        out += (f'<text x="{x:.1f}" y="{y + size + i * size * 1.05:.1f}" text-anchor="middle" font-family="Inter,sans-serif" font-weight="800" font-size="{size:.1f}" letter-spacing=".2" '
                f'fill="{fill}" stroke="{halo}" stroke-width="{size*.32 if hw is None else hw}" stroke-linejoin="round" paint-order="stroke">{ln}</text>')
    return out

def labels_earth():
    out = ''
    for tid, t in T.items():
        if t['type'] == 'land':
            out += _label(t['cx'], t['cy'] + 2, t['name'], 0, '#11141b', '#ffffffb0', None, t['lw'], 7.2)
        elif t['type'] == 'water':
            out += _label(t['cx'], t['cy'] + t['r'] + 1.2, t['name'], 5.2, '#ffffff', '#04102e', 1.8)
    return out

RES = 2  # draw the board at 2x and scale down, so zooming stays sharp

def earth_svg(K):
    W, Hh = M['W'], M['H']
    base, over, clip = [], [], []
    for tid, t in T.items():
        if t['type'] != 'land': continue
        base.append(f'<path d="{t["d"]}" fill="{CONTCOL[t["group"]]}"></path>')
        clip.append(f'<path d="{t["d"]}"></path>')
        over.append(f'<path d="{t["d"]}" fill="{{{{tf.{tid}}}}}" stroke="{{{{ts.{tid}}}}}" stroke-width="{{{{tw.{tid}}}}}" stroke-linejoin="round" style="pointer-events:all;cursor:pointer" onClick="{{{{tt.{tid}}}}}"></path>')
    borders = ''.join(f'<path d="{T[t]["d"]}"></path>' for t in T if T[t]['type'] == 'land')
    coast = ''.join(f'<path d="{d}" fill="none" stroke="{CONTCOL[k]}" stroke-width="2.4" opacity=".6"></path>' for k, d in M['coast'].items())
    lines, tethers, domes = '', '', ''
    for l in M['links']:
        a, b, x1, y1, x2, y2, kind = l
        if kind == 0:
            lines += f'<path d="M{x1} {y1}L{x2} {y2}" stroke="#ffffff" stroke-width="1" stroke-dasharray="2.5 2.5" fill="none" opacity=".85"></path>'
        elif kind == 1:
            A, B = T[a], T[b]
            lines += f'<path d="M{A["cx"]-30} {A["cy"]}L-9 {A["cy"]}M{B["cx"]+40} {B["cy"]-6}L{W+9} {B["cy"]-6}" stroke="#ffffff" stroke-width="1" stroke-dasharray="2.5 2.5" fill="none" opacity=".85"></path>'
        elif kind == 2:
            col = SEACOL[T[a]['group']]
            tethers += f'<path d="M{x1} {y1}L{x2} {y2}" stroke="{col}" stroke-width="1.3" fill="none" opacity=".9"></path><circle cx="{x2}" cy="{y2}" r="1.3" fill="{col}"></circle>'
        elif kind == 3:
            A, B = T[a], T[b]
            tethers += f'<path d="M{A["cx"]-A["r"]} {A["cy"]}L-9 {A["cy"]}M{B["cx"]+B["r"]} {B["cy"]}L{W+9} {B["cy"]}" stroke="{SEACOL["P"]}" stroke-width="1.3" fill="none" opacity=".9"></path>'
    for tid, t in T.items():
        if t['type'] != 'water': continue
        domes += _dome(t['cx'], t['cy'], t['r'], SEACOL[t['group']])
        over.append(f'<circle cx="{t["cx"]}" cy="{t["cy"]}" r="{t["r"]}" fill="{{{{tf.{tid}}}}}" stroke="{{{{ts.{tid}}}}}" stroke-width="{{{{tw.{tid}}}}}" style="pointer-events:all;cursor:pointer" onClick="{{{{tt.{tid}}}}}"></circle>')
    lx, ly = 4, Hh - 126
    leg = f'<rect x="{lx}" y="{ly}" width="94" height="124" rx="4" fill="url(#ofSteel)" stroke="#3a404a" stroke-width="1"></rect><rect x="{lx+3}" y="{ly+3}" width="88" height="118" rx="3" fill="#20262f" opacity=".92"></rect>'
    yy = ly + 12
    for name, v in legend_rows():
        if v is None:
            leg += f'<text x="{lx+47}" y="{yy}" text-anchor="middle" font-family="Chakra Petch,sans-serif" font-weight="700" font-size="6.6" letter-spacing="1.2" fill="#ffffff">{name}</text>'; yy += 9
        else:
            col, bonus = v
            leg += (f'<rect x="{lx+7}" y="{yy-6}" width="9" height="7.5" rx="1.5" fill="#0b0f16" stroke="#9aa3b0" stroke-width=".5"></rect>'
                    f'<text x="{lx+11.5}" y="{yy-.4}" text-anchor="middle" font-family="Chakra Petch,sans-serif" font-weight="700" font-size="6" fill="#fff">{bonus}</text>'
                    f'<rect x="{lx+19}" y="{yy-6}" width="69" height="7.5" rx="1.5" fill="{col}"></rect>'
                    f'<text x="{lx+53.5}" y="{yy-.6}" text-anchor="middle" font-family="Inter,sans-serif" font-weight="700" font-size="4.8" fill="#0b0f16">{name.upper()}</text>'); yy += 8.6
    plate = f'<g transform="translate({W/2+112} {Hh-33})"><rect x="0" y="0" width="150" height="30" rx="3" fill="url(#ofSteel)" stroke="#3a404a"></rect><rect x="3" y="3" width="144" height="24" rx="2" fill="#0b1a4a"></rect><text x="75" y="19" text-anchor="middle" font-family="Chakra Petch,sans-serif" font-weight="700" font-size="15" letter-spacing="3" fill="#ff4d5e" stroke="#fff" stroke-width=".5">ORBITFALL</text><text x="75" y="26" text-anchor="middle" font-family="Inter,sans-serif" font-weight="700" font-size="4.6" letter-spacing="3" fill="#fff">THE FIVE YEAR WAR</text></g>'
    frame = f'<rect x="-10" y="-10" width="{W+20}" height="{Hh+20}" rx="10" fill="none" stroke="url(#ofSteel)" stroke-width="9"></rect><rect x="-5.5" y="-5.5" width="{W+11}" height="{Hh+11}" rx="6" fill="none" stroke="#2b313b" stroke-width="1.2"></rect>'
    rivets = ''.join(f'<circle cx="{x:.1f}" cy="{y}" r="1.6" fill="#e1e5ea" stroke="#4b525e" stroke-width=".6"></circle>' for x in [-10 + i * (W + 20) / 12 for i in range(1, 12)] for y in (-10, Hh + 10))
    return (f'<svg viewBox="-14 -14 {W+28} {Hh+28}" width="{(W+28)*K*RES:.0f}" height="{(Hh+28)*K*RES:.0f}" style="position:absolute;left:{-14*K:.0f}px;top:{-14*K:.0f}px;transform:scale({1/RES});transform-origin:0 0;pointer-events:none" aria-hidden="true">{defs()}'
            f'<clipPath id="ofLand">{"".join(clip)}</clipPath>'
            f'<rect x="-10" y="-10" width="{W+20}" height="{Hh+20}" rx="10" fill="url(#ofSea)"></rect>'
            f'<rect x="-10" y="-10" width="{W+20}" height="{Hh+20}" filter="url(#ofWaves)" opacity=".28"></rect>'
            f'<rect x="-10" y="-10" width="{W+20}" height="{Hh+20}" fill="url(#ofGrid)"></rect>'
            f'{lines}{tethers}<g filter="url(#ofGlow)">{coast}</g>{"".join(base)}'
            f'<rect x="0" y="0" width="{W}" height="{Hh}" filter="url(#ofRelief)" clip-path="url(#ofLand)" style="mix-blend-mode:multiply" opacity=".7"></rect>'
            f'<g fill="none" stroke="#1b1606" stroke-width=".55" opacity=".85">{borders}</g>'
            f'{domes}{"".join(over)}{plate}{frame}{rivets}</svg>')

def moon_svg(MK):
    import random
    paths, base = [], []
    for k, d in M['mcoast'].items():
        base.append(f'<path d="{d}" fill="{MOONCOL[k]}" opacity=".4"></path>')
    edges = ''.join(f'<path d="{d}" fill="none" stroke="{MOONCOL[k]}" stroke-width="2" opacity=".95" filter="url(#ofGlow)"></path>' for k, d in M['mcoast'].items())
    inner = ''
    for tid, t in T.items():
        if t['type'] != 'moon': continue
        inner += f'<path d="{t["d"]}" fill="none" stroke="#eef6ff" stroke-width=".7" opacity=".7"></path>'
        paths.append(f'<path d="{t["d"]}" fill="{{{{tf.{tid}}}}}" stroke="{{{{ts.{tid}}}}}" stroke-width="{{{{tw.{tid}}}}}" stroke-linejoin="round" style="pointer-events:all;cursor:pointer" onClick="{{{{tt.{tid}}}}}"></path>')
        if t.get('landing'):
            paths.append(f'<circle cx="{t["cx"]}" cy="{t["cy"]+24}" r="3.2" fill="#ffffff" stroke="#05080f" stroke-width=".8"></circle><circle cx="{t["cx"]}" cy="{t["cy"]+24}" r="6" fill="none" stroke="#ffb547" stroke-width="1.4" stroke-dasharray="2 2"></circle>')
    rnd = random.Random(4)
    craters = ''
    for _ in range(46):
        a = rnd.random() * 6.283; rr = 112 * rnd.random() ** .6
        x, y, r = 135 + rr * math.cos(a), 125 + rr * math.sin(a), rnd.choice([2, 2.5, 3, 4, 5, 7])
        craters += f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="#00000026" stroke="#ffffff30" stroke-width=".6"></circle>'
    return (f'<svg viewBox="0 0 270 250" width="{270*MK*RES:.0f}" height="{250*MK*RES:.0f}" style="position:absolute;left:0;top:0;transform:scale({1/RES});transform-origin:0 0;pointer-events:none" aria-hidden="true">'
            f'<clipPath id="ofDisc"><circle cx="135" cy="125" r="122"></circle></clipPath>'
            f'<circle cx="135" cy="125" r="124" fill="#9aa1ad"></circle><circle cx="135" cy="125" r="122" fill="url(#ofMoonG)"></circle>'
            f'<rect x="13" y="3" width="244" height="244" filter="url(#ofCrater)" clip-path="url(#ofDisc)" style="mix-blend-mode:multiply" opacity=".55"></rect>'
            f'<g clip-path="url(#ofDisc)">{craters}</g>{"".join(base)}{inner}{edges}{"".join(paths)}'
            f'<circle cx="135" cy="125" r="123" fill="none" stroke="#e8f1ff" stroke-width="1.6" opacity=".8"></circle>'
            f'<circle cx="135" cy="125" r="118" fill="none" stroke="#000" stroke-width="8" opacity=".14"></circle></svg>')

def colony_key(C):
    fs = 10 if C else 13
    rows = ''
    for name, v in legend_rows():
        if v is None:
            rows += f'<div style="font:700 {fs-1}px Chakra Petch,sans-serif;letter-spacing:2px;color:#fff;margin:{4 if C else 6}px 0 {2 if C else 4}px">{name}</div>'
        else:
            col, bonus = v
            rows += (f'<div style="display:flex;align-items:center;gap:6px;margin-top:3px">'
                     f'<div style="width:{18 if C else 24}px;height:{16 if C else 22}px;flex:none;border-radius:4px;background:#0b0f16;border:1px solid #9aa3b0;color:#fff;font:700 {fs}px Chakra Petch,sans-serif;display:flex;align-items:center;justify-content:center">+{bonus}</div>'
                     f'<div style="flex:1;height:{16 if C else 22}px;border-radius:4px;background:{col};color:#0b0f16;font:700 {fs-1}px Inter,sans-serif;letter-spacing:.5px;display:flex;align-items:center;padding:0 8px;white-space:nowrap">{name}</div></div>')
    return (f'<div style="position:absolute;right:{6 if C else 14}px;bottom:{6 if C else 14}px;z-index:30;display:flex;flex-direction:column;align-items:flex-end;gap:6px">'
            f'<sc-if value="{{{{keyOpen}}}}" hint-placeholder-val="{{{{true}}}}"><div style="width:{170 if C else 230}px;padding:{6 if C else 10}px {8 if C else 12}px;border-radius:10px;background:linear-gradient(#2a3038f2,#1b2028f2);border:2px solid #9aa1ab;box-shadow:0 10px 30px #000a">{rows}</div></sc-if>'
            f'<button onClick="{{{{toggleKey}}}}" aria-label="Show or hide the colony key" style="height:{28 if C else 34}px;padding:0 12px;border-radius:9px;border:1px solid #5fe1ff55;background:#070d19e6;color:#e6f1ff;font:700 {fs-2}px Chakra Petch,sans-serif;letter-spacing:1px;cursor:pointer">{{{{keyLabel}}}}</button></div>')
