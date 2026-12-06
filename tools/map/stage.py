# Board stage (exec'd from build.py): one tilted table; Earth board on the left, the Moon board lying beside it on the right.
def names_html(k, ox, oy, moon, C):
    # territory names printed flat on the board, like the real one. Drawn at 2x and scaled down so they stay sharp.
    out = []
    for tid, t in T.items():
        if (t['type'] == 'moon') != moon: continue
        name = t['name'].upper()
        if t['type'] == 'water':
            size, y = 8.2, t['cy'] + t['r'] + 1.5
            col, halo = '#ffffff', '#04102e'
            lines = [name]
        else:
            lw = t.get('lw') or 28
            words = name.split()
            one = lw * 0.92 / (len(name) * 0.66)
            two = (lw * 0.92 / (max(len(w) for w in words) * 0.66)) * 0.92 if len(words) > 1 else 0
            if two > one * 1.2: lines, size = [' '.join(words[:len(words) // 2 or 1]), ' '.join(words[len(words) // 2 or 1:])], two
            else: lines, size = [name], one
            size = max(8.6, min(12 if not moon else 10.5, size * 1.25))
            y = t['cy'] + 4.6
            col, halo = '#ffffff', '#05070d'
        px = size * k * 2
        out.append(f'<div style="position:absolute;left:{(ox + t["cx"] * k):.1f}px;top:{(oy + y * k):.1f}px;width:0;height:0">'
                   f'<div style="position:absolute;left:0;top:0;transform:translateX(-50%) scale(.5);transform-origin:0 0;width:max-content;text-align:center;'
                   f'font:900 {px:.1f}px/1.08 Inter,Arial Black,sans-serif;letter-spacing:.06em;color:{col};-webkit-text-stroke:{px*0.2:.1f}px {halo};paint-order:stroke fill;text-shadow:0 {px*0.06:.1f}px {px*0.12:.1f}px #000c;white-space:nowrap">{"<br>".join(lines)}</div></div>')
    return f'<div style="pointer-events:none;{{{{namesStyle}}}}">{"".join(out)}</div>'

def stage(K, MK, tilt, C, persp, top):
    W, Hh = M['W'] * K, M['H'] * K
    GAP = 26 * K
    mw, mh = 270 * MK, 250 * MK
    TW = W
    mx, my = W * 0.6 - mw / 2, Hh + GAP   # the Moon board lies on the table just in front of the Earth board
    PH = Hh + GAP + mh
    zb = f'width:{30 if C else 38}px;height:{30 if C else 38}px;border-radius:9px;border:1px solid #5fe1ff55;background:#070d19e6;color:#e6f1ff;font:700 {15 if C else 19}px Chakra Petch,sans-serif;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0'
    zoom_ui = f'''<div style="position:absolute;left:{6 if C else 14}px;bottom:{6 if C else 14}px;z-index:30;display:flex;align-items:flex-end;gap:{4 if C else 8}px">
  <div style="display:flex;flex-direction:column;gap:{3 if C else 5}px"><button onClick="{{{{zoomIn}}}}" aria-label="Zoom in" style="{zb}">+</button><div style="{zb};font-size:{9 if C else 11}px;cursor:default">{{{{zoomPct}}}}</div><button onClick="{{{{zoomOut}}}}" aria-label="Zoom out" style="{zb}">−</button></div>
  <div style="display:grid;grid-template-columns:repeat(3,{30 if C else 38}px);gap:{3 if C else 4}px"><span></span><button onClick="{{{{panU}}}}" aria-label="Pan up" style="{zb}">▲</button><span></span><button onClick="{{{{panL}}}}" aria-label="Pan left" style="{zb}">◀</button><button onClick="{{{{zoomFit}}}}" aria-label="Show the whole table" title="Show the whole table" style="{zb};font-size:{9 if C else 11}px">FIT</button><button onClick="{{{{panR}}}}" aria-label="Pan right" style="{zb}">▶</button><span></span><button onClick="{{{{panD}}}}" aria-label="Pan down" style="{zb}">▼</button><span></span></div>
  <button onClick="{{{{toggleNames}}}}" aria-label="Show or hide territory names" style="{zb};width:auto;padding:0 10px;font-size:{9 if C else 12}px;letter-spacing:1px">{{{{namesLabel}}}}</button>
  <button onClick="{{{{toggleWide}}}}" aria-label="Bigger board" style="{zb};width:auto;padding:0 12px;font-size:12px;letter-spacing:1px;{'display:none' if C else ''}">{{{{wideLabel}}}}</button>
</div>'''
    return f'''<div style="position:absolute;inset:0;perspective:{persp}px;perspective-origin:50% 30%;overflow:hidden;touch-action:none;cursor:{{{{grabCursor}}}}" onPointerDown="{{{{panDown}}}}" onPointerMove="{{{{panMove}}}}" onPointerUp="{{{{panUp}}}}" onPointerLeave="{{{{panUp}}}}" onPointerCancel="{{{{panUp}}}}" onWheel="{{{{wheel}}}}">
 <div style="{{{{viewStyle}}}}">
  <div style="position:absolute;left:50%;top:{top}px;width:{TW:.0f}px;height:{PH:.0f}px;margin-left:{-TW/2:.0f}px;transform:rotateX({tilt}deg);transform-style:preserve-3d;pointer-events:none">
    <div style="position:absolute;left:{-30*K:.0f}px;top:{-30*K:.0f}px;right:{-30*K:.0f}px;bottom:{-30*K:.0f}px;border-radius:22px;background:linear-gradient(135deg,#132036,#070c17);box-shadow:0 0 0 1px #5fe1ff33,0 40px 80px #000;transform:translateZ(-6px)"></div>
    {earth_svg(K)}
    {names_html(K, 0, 0, False, C)}
    <div style="position:absolute;left:{mx:.0f}px;top:{my:.0f}px;width:{mw:.0f}px;height:{mh:.0f}px">
      <div style="position:absolute;left:{-14*MK:.0f}px;top:{-14*MK:.0f}px;right:{-14*MK:.0f}px;bottom:{-14*MK:.0f}px;border-radius:14px;background:linear-gradient(135deg,#0b0f1a,#030509);box-shadow:inset 0 0 0 {max(3, 6*MK):.0f}px #9aa1ab,0 12px 24px #000a"></div>
      {moon_svg(MK)}
      {names_html(MK, 0, 0, True, C)}
    </div>
    <div style="position:absolute;inset:0;transform-style:preserve-3d;pointer-events:none">{piece_loop('pieces')}{piece_loop('mpieces')}</div>
  </div>
 </div>
</div>
<sc-if value="{{{{noBattle}}}}" hint-placeholder-val="{{{{true}}}}">{zoom_ui}
{colony_key(C)}</sc-if>'''
