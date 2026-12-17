#!/usr/bin/env python3
"""Everywidth 'what is' explainer animation renderer.

Renders 960x540 frames (supersampled 2x) for the README GIF / MP4 / WebM.
Scenes: intro -> paste URL -> every screen side by side -> breakpoint sweep
-> scroll together -> unblock -> full-page capture -> end card.
Requires Pillow; fonts: Noto Sans (falls back to DejaVu Sans).
Usage: render.py [frames_dir] [fps]
"""
import math, os, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H, S = 960, 540, 2
FPS = int(sys.argv[2]) if len(sys.argv) > 2 else 18
DUR = 16.0

INK = (23, 18, 37); MUTED = (93, 90, 107); VIOLET = (109, 40, 217)
VIOLET2 = (139, 92, 246); LAV = (167, 139, 250); LAVSOFT = (239, 233, 253)
GREEN = (6, 118, 71); GREEN2 = (34, 197, 94); GREENSOFT = (230, 244, 236)
WHITE = (255, 255, 255); LINE = (221, 219, 230); SURF2 = (236, 236, 241)
AMBER = (181, 71, 8); AMBERSOFT = (253, 240, 226); RED = (220, 38, 38)
MINT = (209, 250, 229); PLUM = (23, 18, 37)

FONT_DIRS = ["/usr/share/fonts/truetype/noto", "/usr/share/fonts/truetype/dejavu",
             "/usr/share/fonts/truetype/liberation"]
FONT_FILES = {
    "xbold": ["NotoSans-ExtraBold.ttf", "DejaVuSans-Bold.ttf"],
    "bold": ["NotoSans-Bold.ttf", "DejaVuSans-Bold.ttf"],
    "semi": ["NotoSans-SemiBold.ttf", "NotoSans-Bold.ttf", "DejaVuSans-Bold.ttf"],
    "med": ["NotoSans-Medium.ttf", "NotoSans-Regular.ttf", "DejaVuSans.ttf"],
    "reg": ["NotoSans-Regular.ttf", "DejaVuSans.ttf"],
    "mono": ["NotoSansMono-Medium.ttf", "DejaVuSansMono.ttf"],
    "monob": ["NotoSansMono-Bold.ttf", "DejaVuSansMono-Bold.ttf"],
}
_cache = {}
def font(kind, size):
    key = (kind, size)
    if key not in _cache:
        path = None
        for name in FONT_FILES[kind]:
            for d in FONT_DIRS:
                p = os.path.join(d, name)
                if os.path.exists(p):
                    path = p; break
            if path: break
        _cache[key] = ImageFont.truetype(path, int(size * S))
    return _cache[key]

# ---------- easing / math ----------
def clamp(v, a=0.0, b=1.0): return max(a, min(b, v))
def seg(t, a, b): return clamp((t - a) / (b - a)) if b > a else (1.0 if t >= b else 0.0)
def lerp(a, b, p): return a + (b - a) * p
def eoc(p): return 1 - (1 - p) ** 3                      # easeOutCubic
def eio(p): return 2*p*p if p < .5 else 1 - (-2*p + 2) ** 2 / 2
def eob(p, s=1.70158):                                   # easeOutBack
    p = clamp(p); return 1 + (s + 1) * (p - 1) ** 3 + s * (p - 1) ** 2
def mix(c1, c2, p): return tuple(int(lerp(a, b, p)) for a, b in zip(c1, c2))
def alpha(c, a): return c + (int(255 * clamp(a)),)

# ---------- drawing helpers (design coords, scaled by S) ----------
def rr(d, box, r, fill=None, outline=None, width=1):
    r = max(0.0, min(r, (box[2]-box[0])/2 - .02, (box[3]-box[1])/2 - .02))
    d.rounded_rectangle([round(box[0]*S), round(box[1]*S), round(box[2]*S), round(box[3]*S)],
                        radius=max(0, round(r*S)), fill=fill, outline=outline,
                        width=max(1, int(width*S)))
def rect(d, box, fill=None, outline=None, width=1):
    d.rectangle([box[0]*S, box[1]*S, box[2]*S, box[3]*S], fill=fill,
                outline=outline, width=max(1, int(width*S)))
def ell(d, box, fill=None, outline=None, width=1):
    d.ellipse([box[0]*S, box[1]*S, box[2]*S, box[3]*S], fill=fill,
              outline=outline, width=max(1, int(width*S)))
def line(d, pts, fill, width=1):
    d.line([(x*S, y*S) for x, y in pts], fill=fill, width=max(1, int(width*S)), joint="curve")
def text(d, xy, s, kind="reg", size=16, fill=INK, anchor="la"):
    d.text((xy[0]*S, xy[1]*S), s, font=font(kind, size), fill=fill, anchor=anchor)
def tw(d, s, kind, size):
    return d.textlength(s, font=font(kind, size)) / S

_shadow_cache = {}
def shadow(img, box, r=16, blur=14, a=52, dy=8):
    w, h = int(box[2]-box[0]), int(box[3]-box[1])
    key = (w, h, r, blur, a)
    if key not in _shadow_cache:
        pad = blur * 2
        sp = Image.new("RGBA", ((w + pad*2)*S, (h + pad*2)*S), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sp)
        rr(sd, (pad, pad, pad + w, pad + h), r, fill=(23, 18, 37, a))
        _shadow_cache[key] = sp.filter(ImageFilter.GaussianBlur(blur * S / 2))
    pad = blur * 2
    img.alpha_composite(_shadow_cache[key], (int((box[0]-pad)*S), int((box[1]-pad+dy)*S)))

def masked(img, x, y, w, h, r, draw_fn):
    layer = Image.new("RGBA", (int(w*S), int(h*S)), (0, 0, 0, 0))
    draw_fn(ImageDraw.Draw(layer))
    mask = Image.new("L", layer.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, w*S-1, h*S-1], radius=r*S, fill=255)
    layer.putalpha(mask)
    img.alpha_composite(layer, (int(x*S), int(y*S)))

# ---------- background ----------
def make_bg():
    img = Image.new("RGBA", (W*S, H*S))
    px = img.load()
    c1, c2, c3 = (237, 233, 254), (245, 243, 251), (220, 252, 231)
    for yy in range(0, H*S, 4):
        for xx in range(0, W*S, 4):
            p = (xx / (W*S) * .65 + yy / (H*S) * .35)
            c = mix(c1, c2, clamp(p*1.6)) if p < .62 else mix(c2, c3, clamp((p-.62)*2.4))
            for dy in range(4):
                for dx in range(4):
                    px[xx+dx, yy+dy] = c + (255,)
    blobs = Image.new("RGBA", img.size, (0, 0, 0, 0))
    bd = ImageDraw.Draw(blobs)
    ell(bd, (-140, -180, 340, 220), fill=(167, 139, 250, 70))
    ell(bd, (680, 300, 1120, 640), fill=(110, 231, 183, 64))
    ell(bd, (700, -220, 1080, 120), fill=(196, 181, 253, 56))
    img.alpha_composite(blobs.filter(ImageFilter.GaussianBlur(60*S)))
    d = ImageDraw.Draw(img)
    # breakpoint ruler along the bottom
    for i, x in enumerate(range(36, W-30, 18)):
        tall = 13 if i % 5 == 0 else 7
        line(d, [(x, H-14), (x, H-14-tall)], (139, 92, 246, 120), 1.6)
    return img
BG = None

# ---------- brand ----------
def logo_mark(d, x, y, size, a=1.0):
    rr(d, (x, y, x+size, y+size), size*.24, fill=alpha(PLUM, a))
    u = size / 64
    rr(d, (x+11*u, y+15*u, x+28*u, y+49*u), 4*u, outline=alpha(LAV, a), width=5*u)
    rr(d, (x+25*u, y+22*u, x+53*u, y+43*u), 4*u, outline=alpha(WHITE, a), width=5*u)

def wordmark(d, cx, y, size, a=1.0, align_center=True):
    w1 = tw(d, "Every", "xbold", size); w2 = tw(d, "width", "xbold", size)
    x = cx - (w1 + w2) / 2 if align_center else cx
    text(d, (x, y), "Every", "xbold", size, alpha(INK, a), "la")
    text(d, (x + w1 - size*.015, y), "width", "xbold", size, alpha(VIOLET, a), "la")
    return w1 + w2

def pill(d, cx, y, label, fill, fg, kind="bold", size=13, pad=13, h=28, outline=None):
    w = tw(d, label, kind, size) + pad*2
    rr(d, (cx-w/2, y, cx+w/2, y+h), h/2, fill=fill, outline=outline, width=1.2)
    text(d, (cx, y+h/2), label, kind, size, fg, "mm")
    return w

def headline(d, title, sub, a=1.0, y=44):
    # title may contain *word* to colour violet
    parts = title.split("*")
    widths = [tw(d, p, "xbold", 37) for p in parts]
    x = W/2 - sum(widths)/2
    for i, p in enumerate(parts):
        text(d, (x, y), p, "xbold", 37, alpha(VIOLET if i % 2 else INK, a), "la")
        x += widths[i]
    if sub:
        text(d, (W/2, y+52), sub, "med", 16.5, alpha(MUTED, a), "ma")

def scene_dots(d, idx, a=1.0):
    n = 7; gap = 17; x0 = W/2 - (n-1)*gap/2
    for i in range(n):
        r = 4.6 if i == idx else 3.2
        ell(d, (x0+i*gap-r, 518-r, x0+i*gap+r, 518+r),
            fill=alpha(VIOLET if i == idx else (180, 176, 196), a))

def cursor(img, x, y, click=0.0, a=1.0):
    d = ImageDraw.Draw(img)
    if click > 0:
        r = 8 + 22 * eoc(click)
        ell(d, (x-r, y-r, x+r, y+r), outline=(109, 40, 217, int(190*(1-click))), width=2.4)
    pts = [(x, y), (x, y+24), (x+6.5, y+18.5), (x+10.5, y+27), (x+14.5, y+25),
           (x+10.5, y+16.8), (x+17.5, y+16.8)]
    d.polygon([(px*S, py*S) for px, py in pts], fill=alpha(WHITE, a),
              outline=alpha(INK, a), width=int(1.8*S))

def cursor_path(t, keys):
    """keys: [(time, x, y), ...] eased between keyframes."""
    if t <= keys[0][0]: return keys[0][1], keys[0][2]
    for (t0, x0, y0), (t1, x1, y1) in zip(keys, keys[1:]):
        if t <= t1:
            p = eio(seg(t, t0, t1))
            return lerp(x0, x1, p), lerp(y0, y1, p)
    return keys[-1][1], keys[-1][2]

def click_pulse(t, at, dur=.45):
    p = seg(t, at, at+dur)
    return p if 0 < p < 1 else 0.0

# ---------- the mini website inside frames ----------
CARD_TINTS = [(239, 233, 253), (220, 252, 231), (254, 243, 199), (219, 234, 254)]
def draw_site(d, w, h, cols, scroll=0.0, nav_links=True, hero_text=True, a=1.0):
    """Draw a responsive mini site in local coords (0,0,w,h). scroll: 0..1"""
    rect(d, (0, 0, w, h), fill=alpha(WHITE, a))
    nav_h = max(26, min(40, h * .14))
    pad = max(9, w * .055)
    content_h = h * 2.35
    off = -scroll * (content_h - (h - nav_h)) + nav_h
    # scrolling content
    y = off + pad * .8
    hero_h = max(64, h * .42)
    rr(d, (pad, y, w-pad, y+hero_h), 10, fill=alpha(VIOLET, a))
    if hero_text and w > 150:
        bw = min(w*.34, 92)
        if hero_h < 96 and w >= 210:
            fs = max(15, min(23, w * .078))
            while fs > 11 and tw(d, "Your site, every width.", "xbold", fs) > w - pad*2 - 24:
                fs -= .5
            text(d, (pad+13, y+12), "Your site, every width.", "xbold", fs, alpha(WHITE, a), "la")
        else:
            fs = max(13, min(25, w * .085, hero_h * .24))
            text(d, (pad+13, y+11), "Your site,", "xbold", fs, alpha(WHITE, a), "la")
            text(d, (pad+13, y+11+fs*1.14), "every width.", "xbold", fs, alpha(WHITE, a), "la")
        rr(d, (pad+13, y+hero_h-28, pad+13+bw, y+hero_h-10), 9, fill=alpha(GREEN2, a))
        if bw > 56:
            text(d, (pad+13+bw/2, y+hero_h-19), "Get started", "bold", 10.5, alpha(WHITE, a), "mm")
    else:
        rr(d, (pad+11, y+13, pad+11+w*.52, y+27), 7, fill=alpha(WHITE, a))
        rr(d, (pad+11, y+33, pad+11+w*.36, y+44), 5, fill=alpha(LAV, a))
        rr(d, (pad+11, y+hero_h-27, pad+11+w*.4, y+hero_h-11), 8, fill=alpha(GREEN2, a))
    y += hero_h + pad
    # section heading bars
    rr(d, (pad, y, pad+w*.42, y+11), 5, fill=alpha((209, 205, 224), a))
    rr(d, (pad, y+16, pad+w*.62, y+24), 4, fill=alpha(SURF2, a))
    y += 36
    # cards grid
    gap = max(7, w * .035)
    cw = (w - pad*2 - gap*(cols-1)) / cols
    ch = max(74, h * .4)
    for row in range(3):
        for c in range(cols):
            cx = pad + c * (cw + gap); cy = y + row * (ch + gap)
            if cy > h + 4 or cy + ch < nav_h: continue
            rr(d, (cx, cy, cx+cw, cy+ch), 9, fill=alpha(WHITE, a),
               outline=alpha(LINE, a), width=1.1)
            rr(d, (cx+7, cy+7, cx+cw-7, cy+ch*.42), 6,
               fill=alpha(CARD_TINTS[(row*cols+c) % 4], a))
            rr(d, (cx+9, cy+ch*.52, cx+cw*.72, cy+ch*.52+8), 4, fill=alpha((209, 205, 224), a))
            rr(d, (cx+9, cy+ch*.52+13, cx+cw*.55, cy+ch*.52+20), 3.5, fill=alpha(SURF2, a))
            ell(d, (cx+9, cy+ch-17, cx+21, cy+ch-5), fill=alpha(GREEN2, a))
            rr(d, (cx+26, cy+ch-14, cx+min(cw-10, 62), cy+ch-6), 4, fill=alpha(LAVSOFT, a))
    fy = y + 3*(ch+gap) + 6
    if fy < h + 30:
        rr(d, (pad, fy, w-pad, fy+34), 9, fill=alpha(PLUM, a))
        rr(d, (pad+12, fy+12, pad+12+w*.3, fy+22), 5, fill=alpha(LAV, a))
    # sticky nav on top
    rect(d, (0, 0, w, nav_h), fill=alpha(WHITE, a))
    line(d, [(0, nav_h), (w, nav_h)], alpha(LINE, a), 1.1)
    logo_mark(d, pad, nav_h/2-9, 18, a)
    if nav_links and w > 210:
        lx = pad + 27
        for label in ("Home", "Pricing", "Docs"):
            text(d, (lx, nav_h/2), label, "semi", 11.5, alpha(MUTED, a), "lm")
            lx += tw(d, label, "semi", 11.5) + 15
        bw = 58
        rr(d, (w-pad-bw, nav_h/2-11, w-pad, nav_h/2+11), 11, fill=alpha(VIOLET, a))
        text(d, (w-pad-bw/2, nav_h/2), "Sign up", "bold", 10.5, alpha(WHITE, a), "mm")
    else:
        for i in range(3):
            ly = nav_h/2 - 7 + i*7
            line(d, [(w-pad-17, ly), (w-pad, ly)], alpha(INK, a), 2.2)
    # scrollbar
    if scroll is not None:
        track_h = h - nav_h - 10
        thumb_h = max(26, track_h * .42)
        ty = nav_h + 5 + scroll * (track_h - thumb_h)
        rr(d, (w-6.5, ty, w-2.5, ty+thumb_h), 2, fill=(109, 40, 217, int(150*a)))

def device(img, x, y, w, h, label, name, cols, scroll=0.0, a=1.0, scale=1.0,
           nav_links=True, hero_text=True, refused=0.0, stand=False, notch=False):
    """Device frame with top at y. refused: 0..1 crossfade to refused state."""
    cx, cy = x + w/2, y + h/2
    w2, h2 = w*scale, h*scale
    x, y = cx - w2/2, cy - h2/2
    w, h = w2, h2
    d = ImageDraw.Draw(img)
    shadow(img, (x, y, x+w, y+h), r=20, blur=13, a=int(46*a), dy=7)
    d = ImageDraw.Draw(img)
    rr(d, (x, y, x+w, y+h), 19, fill=alpha((20, 18, 28), a))
    ix, iy, iw, ih = x+6, y+6, w-12, h-12
    def inner(ld):
        if refused < 1:
            draw_site(ld, iw, ih, cols, scroll, nav_links, hero_text, a*(1-refused) if refused else a)
        if refused > 0:
            rect(ld, (0, 0, iw, ih), fill=alpha((248, 247, 251), a*refused))
            # lock
            lx, ly = iw/2, ih*.34
            rr(ld, (lx-15, ly, lx+15, ly+24), 5, outline=alpha(AMBER, a*refused), width=3.4)
            ld.arc([(lx-10)*S, (ly-17)*S, (lx+10)*S, (ly+7)*S], 180, 360,
                   fill=alpha(AMBER, a*refused), width=int(3.4*S))
            ell(ld, (lx-3.5, ly+8, lx+3.5, ly+15), fill=alpha(AMBER, a*refused))
            fs = 13.5 if iw > 190 else 11
            text(ld, (iw/2, ly+42), "This site refused", "bold", fs, alpha(INK, a*refused), "ma")
            text(ld, (iw/2, ly+42+fs+4), "to connect", "bold", fs, alpha(INK, a*refused), "ma")
            text(ld, (iw/2, ly+42+2*fs+14), "X-Frame-Options: SAMEORIGIN",
                 "mono", 9.5 if iw > 230 else 8, alpha(MUTED, a*refused), "ma")
    masked(img, ix, iy, iw, ih, 14, inner)
    d = ImageDraw.Draw(img)
    if notch:
        rr(d, (cx-26, y+11, cx+26, y+23), 6, fill=alpha((20, 18, 28), a))
    if stand:
        line(d, [(cx-34, y+h+9), (cx+34, y+h+9)], alpha((20, 18, 28), a), 5)
        line(d, [(cx, y+h), (cx, y+h+8)], alpha((20, 18, 28), a), 5)
    # label pill above
    pill(d, cx, y-36, label, alpha(WHITE, a), alpha(VIOLET, a), "monob", 13, 12, 27,
         outline=alpha(LINE, a))
    if name:
        text(d, (cx, y+h+16), name, "semi", 13, alpha(MUTED, a), "ma")

FRAMES = [  # x, w, h, label, name, cols, nav_links, stand, notch
    (34,  118, 252, "390px",  "Phone",   1, False, False, True),
    (170, 168, 252, "768px",  "Tablet",  2, False, False, False),
    (356, 252, 196, "1280px", "Laptop",  3, True,  True,  False),
    (626, 300, 196, "1920px", "Desktop", 4, True,  True,  False),
]
FRAME_BOTTOM = 448
def four_frames(img, t, scroll_fn, a=1.0, stagger=0.0, refused_idx=-1, refused_p=0.0):
    for i, (x, w, h, label, name, cols, nav, stand, notch) in enumerate(FRAMES):
        p = eob(seg(t, i*stagger, i*stagger+.55)) if stagger else 1.0
        y = FRAME_BOTTOM - h + (1-eoc(clamp(p))) * 34
        device(img, x, y, w, h, label, name, cols, scroll=scroll_fn(i),
               a=a*clamp(p*1.6), scale=.92+.08*clamp(p), nav_links=nav,
               refused=refused_p if i == refused_idx else 0.0,
               stand=stand, notch=notch)

# ---------- scenes ----------
def scene_intro(t):
    img = BG.copy(); d = ImageDraw.Draw(img)
    p = eob(seg(t, .05, .75)); a = clamp(seg(t, .05, .5)*1.6)
    size = 86 * (.82 + .18*p)
    wmw = tw(d, "Every", "xbold", 63) + tw(d, "width", "xbold", 63)
    x0 = W/2 - (86 + 22 + wmw) / 2
    logo_mark(d, x0 + (86-size)/2, 168 - (size-86)/2, size, a)
    wx = x0 + 108 + (1-eoc(seg(t, .25, .95))) * 46
    wordmark(d, wx, 176, 63, clamp(seg(t, .25, .8)*1.7), align_center=False)
    text(d, (W/2, 272), "See your site at every width.", "semi", 24,
         alpha(MUTED, clamp(seg(t, .7, 1.25)*1.6)), "ma")
    pa = clamp(seg(t, 1.0, 1.45)*1.6)
    if pa > 0:
        pill(d, W/2-86, 322, "FREE FOREVER", alpha(GREEN2, pa), alpha(WHITE, pa), "bold", 13, 15, 30)
        pill(d, W/2+74, 322, "NO SIGN-UP", alpha(WHITE, pa), alpha(VIOLET, pa), "bold", 13, 15, 30,
             outline=alpha(LAV, pa))
    scene_dots(d, 0, a)
    return img

def browser_chrome(d, x, y, w, addr, ext_glow=0.0, a=1.0):
    for i, c in enumerate([(248, 113, 113), (251, 191, 36), (52, 211, 153)]):
        ell(d, (x+16+i*20, y+13, x+28+i*20, y+25), fill=alpha(c, a))
    rr(d, (x+86, y+8, x+w-58, y+31), 11.5, fill=alpha(SURF2, a))
    text(d, (x+100, y+19.5), addr, "mono", 12.5, alpha(MUTED, a), "lm")
    # extension icon
    ex = x + w - 42
    if ext_glow > 0:
        r = 17 + 4*math.sin(ext_glow*math.pi)
        ell(d, (ex+11-r, y+19.5-r, ex+11+r, y+19.5+r),
            outline=(109, 40, 217, int(200*ext_glow)), width=2.6)
    logo_mark(d, ex, y+8, 23, a)

def scene_paste(t):
    img = BG.copy(); d = ImageDraw.Draw(img)
    headline(d, "Paste *any URL*.", "No install. No account. Just paste.")
    x, y, w, h = 120, 142, 720, 318
    p = eoc(seg(t, 0, .55)); y += (1-p)*30; a = clamp(p*1.7)
    shadow(img, (x, y, x+w, y+h), r=18, blur=16, a=int(50*a), dy=9)
    d = ImageDraw.Draw(img)
    rr(d, (x, y, x+w, y+h), 18, fill=alpha(WHITE, a), outline=alpha(LINE, a), width=1.2)
    browser_chrome(d, x, y, w, "everywidth.starterdev.com", a=a)
    line(d, [(x, y+40), (x+w, y+40)], alpha(LINE, a), 1.1)
    logo_mark(d, x+26, y+58, 30, a)
    wordmark(d, x+66, y+60, 25, a, align_center=False)
    pill(d, x+w-74, y+60, "FREE", alpha(GREENSOFT, a), alpha(GREEN, a), "bold", 12, 13, 27,
         outline=alpha(GREEN, a))
    text(d, (x+26, y+112), "WEBSITE URL", "bold", 11.5, alpha(MUTED, a), "la")
    # input
    ix, iy, iw = x+26, y+132, w-52-128
    focus = seg(t, .55, .8)
    rr(d, (ix, iy, ix+iw, iy+52), 12, fill=alpha(WHITE, a),
       outline=alpha(mix(LINE, VIOLET, focus), a), width=1.4+1.2*focus)
    url = "https://your-site.com"
    n = int(seg(t, .85, 2.0) * len(url))
    typed = url[:n]
    text(d, (ix+17, iy+26), typed, "mono", 17, alpha(INK, a), "lm")
    if t < 2.25 and int(t*2.4) % 2 == 0:
        cxp = ix + 17 + tw(d, typed, "mono", 17) + 3
        line(d, [(cxp, iy+13), (cxp, iy+39)], alpha(VIOLET, a), 2.2)
    if n == 0:
        text(d, (ix+17, iy+26), "your-site.com", "mono", 17, alpha((180, 176, 196), a), "lm")
    # preview button
    bx = ix + iw + 12
    press = seg(t, 2.32, 2.45) - seg(t, 2.5, 2.68)
    rr(d, (bx, iy+press*2, bx+116, iy+52+press*2), 12,
       fill=alpha(mix(VIOLET, (76, 29, 149), press), a))
    text(d, (bx+58, iy+26+press*2), "Preview", "bold", 16.5, alpha(WHITE, a), "mm")
    # preset chips
    chips = ["Core trio", "Launch check", "Mobile only", "Breakpoint edges", "Custom width"]
    cxp = x + 26
    for i, label in enumerate(chips):
        ca = a * clamp(seg(t, 1.15+i*.13, 1.5+i*.13)*1.8)
        if ca <= 0: 
            cxp += tw(d, label, "semi", 13) + 34; continue
        on = i == 0
        cw_ = pill(d, cxp + (tw(d, label, "semi", 13)+28)/2, y+212, label,
                   alpha(VIOLET if on else WHITE, ca), alpha(WHITE if on else MUTED, ca),
                   "semi", 13, 14, 32, outline=None if on else alpha(LINE, ca))
        cxp += cw_ + 9
    text(d, (x+26, y+266), "Phones · tablets · laptops · desktops",
         "med", 14.5, alpha(MUTED, a), "la")
    text(d, (x+26, y+288), "Exact CSS viewport sizes, side by side.",
         "med", 14.5, alpha(MUTED, a), "la")
    # mini frame previews, bottom right of the window
    mx = x + w - 268
    for mw, mh, lab in [(44, 62, "390"), (62, 62, "768"), (104, 48, "1920")]:
        my = y + 302 - mh
        rr(d, (mx, my, mx+mw, my+mh), 7, fill=alpha(WHITE, a),
           outline=alpha((20, 18, 28), a), width=2.2)
        rr(d, (mx+5, my+5, mx+mw-5, my+mh*.48), 4, fill=alpha(VIOLET, a*.92))
        rr(d, (mx+5, my+mh*.58, mx+mw*.6, my+mh*.58+6), 3, fill=alpha(SURF2, a))
        mx += mw + 14
    # cursor: to input, then to Preview, click
    cxp, cyp = cursor_path(t, [(0, 820, 470), (.55, ix+120, iy+30), (1.05, ix+120, iy+30),
                               (2.05, bx+52, iy+30), (2.6, bx+52, iy+30)])
    cursor(img, cxp, cyp, click_pulse(t, 2.34), a)
    scene_dots(d, 1)
    return img

def scene_frames(t):
    img = BG.copy(); d = ImageDraw.Draw(img)
    headline(d, "Every screen, *side by side*.",
             "The same live page at 390, 768, 1280 and 1920px — not screenshots.")
    four_frames(img, t, lambda i: .06, stagger=.16)
    scene_dots(ImageDraw.Draw(img), 2)
    return img

SWEEP_STOPS = [(320, "Phone", 1, False), (480, "Large phone", 1, False),
               (768, "Tablet", 2, False), (1024, "Small laptop", 3, True),
               (1280, "Laptop", 3, True), (1440, "Desktop", 4, True),
               (1920, "Large desktop", 4, True)]
def scene_sweep(t):
    img = BG.copy(); d = ImageDraw.Draw(img)
    headline(d, "Sweep the *breakpoints*.",
             "Drag through every width and find the exact pixel where it breaks.")
    p = eio(seg(t, .35, 1.95))
    vw = int(lerp(320, 1920, p))
    label, cols, nav = SWEEP_STOPS[0][1], 1, False
    for stop, lab, c, nv in SWEEP_STOPS:
        if vw >= stop - 40: label, cols, nav = lab, c, nv
    fw = lerp(238, 640, p); fh = 260
    x, y = W/2 - fw/2, 156
    device(img, x, y, fw, fh, f"{vw}px", "", cols, scroll=.05, nav_links=nav,
           hero_text=True, notch=vw < 500)
    d = ImageDraw.Draw(img)
    pill(d, W/2, y+fh+14, label, alpha(LAVSOFT, 1), alpha(VIOLET, 1), "bold", 13.5, 15, 30)
    # ruler with moving marker
    rx0, rx1, ry = 150, 810, 468
    line(d, [(rx0, ry), (rx1, ry)], (209, 205, 224), 5)
    mx = lerp(rx0, rx1, p)
    line(d, [(rx0, ry), (mx, ry)], VIOLET, 5)
    for stop, *_ in SWEEP_STOPS:
        sx = rx0 + (stop-320)/1600 * (rx1-rx0)
        on = vw >= stop - 40
        ell(d, (sx-4.5, ry-4.5, sx+4.5, ry+4.5), fill=VIOLET if on else (209, 205, 224))
        text(d, (sx, ry+12), str(stop), "mono", 10.5, VIOLET if on else MUTED, "ma")
    ell(d, (mx-9, ry-9, mx+9, ry+9), fill=WHITE, outline=VIOLET, width=3)
    # drag handle on frame right edge + cursor
    hx, hy = x+fw, y+fh/2
    rr(d, (hx-7, hy-26, hx+7, hy+26), 7, fill=WHITE, outline=VIOLET, width=2.4)
    for i in range(3):
        ell(d, (hx-2, hy-11+i*9, hx+2, hy-7+i*9), fill=VIOLET)
    cxp, cyp = cursor_path(t, [(0, 700, 470), (.35, hx, hy), (1.95, hx, hy), (2.2, hx+26, hy+40)])
    # cursor follows handle while dragging
    if .35 <= t <= 1.95: cxp, cyp = hx+4, hy+6
    cursor(img, cxp, cyp, click_pulse(t, .37), 1)
    scene_dots(ImageDraw.Draw(img), 3)
    return img

def toggle(d, x, y, on_p, label):
    w = tw(d, label, "bold", 13.5) + 76
    rr(d, (x, y, x+w, y+34), 17, fill=WHITE, outline=LINE, width=1.2)
    text(d, (x+16, y+17), label, "bold", 13.5, INK, "lm")
    tx = x + w - 52
    rr(d, (tx, y+6, tx+42, y+28), 11, fill=mix((209, 205, 224), GREEN2, on_p))
    kx = lerp(tx+11, tx+31, eio(on_p))
    ell(d, (kx-8.5, y+8.5, kx+8.5, y+25.5), fill=WHITE)
    return w

def scene_scroll(t):
    img = BG.copy(); d = ImageDraw.Draw(img)
    headline(d, "Scroll once. *They all move*.",
             "Scroll together keeps every frame in sync.")
    on = seg(t, .25, .55)
    toggle(d, 716, 114, on, "Scroll together")
    sp = eio(seg(t, .7, 1.85))
    scroll = lerp(.04, .72, sp)
    four_frames(img, t, lambda i: scroll)
    d = ImageDraw.Draw(img)
    pct = int(scroll * 100)
    pill(d, 120, 114, f"synced · {pct}%", alpha(GREENSOFT, 1), alpha(GREEN, 1),
         "monob", 13, 14, 34, outline=alpha(GREEN, 1))
    # sync pulses between frames
    if .7 < t < 1.95:
        for fx in (152, 338, 608):
            for k in range(3):
                pp = (t*1.4 + k/3) % 1
                px_ = fx + pp*18
                ell(d, (px_-3, 318, px_+3, 324), fill=(34, 197, 94, int(210*(1-pp))))
    # cursor scrolls inside phone frame
    cxp, cyp = cursor_path(t, [(0, 300, 480), (.6, 92, 392), (1.85, 92, 252), (2.05, 150, 300)])
    cursor(img, cxp, cyp, click_pulse(t, .62), 1)
    scene_dots(d, 4)
    return img

def scene_unblock(t):
    img = BG.copy(); d = ImageDraw.Draw(img)
    headline(d, "Blocked site? *Unblock it*.",
             "The free extension clears refused frames — locally, only while you preview.")
    x, y, w, h = 205, 140, 550, 300
    shadow(img, (x, y, x+w, y+h), r=18, blur=16, a=50, dy=9)
    d = ImageDraw.Draw(img)
    rr(d, (x, y, x+w, y+h), 18, fill=WHITE, outline=LINE, width=1.2)
    glow = seg(t, .9, 1.15) - seg(t, 1.5, 1.8)
    browser_chrome(d, x, y, w, "your-site.com", ext_glow=max(0, glow))
    line(d, [(x, y+40), (x+w, y+40)], LINE, 1.1)
    # inner frame: refused -> live
    live = eio(seg(t, 1.25, 1.75))
    fx, fy, fw, fh = x+26, y+58, w-52, h-128
    def inner(ld):
        if live < 1:
            rect(ld, (0, 0, fw, fh), fill=(248, 247, 251))
            lx, ly = fw/2, fh*.26
            rr(ld, (lx-16, ly, lx+16, ly+26), 5, outline=AMBER, width=3.6)
            ld.arc([(lx-11)*S, (ly-18)*S, (lx+11)*S, (ly+8)*S], 180, 360,
                   fill=AMBER, width=int(3.6*S))
            ell(ld, (lx-3.5, ly+9, lx+3.5, ly+16), fill=AMBER)
            text(ld, (fw/2, ly+44), "This site refused to connect", "bold", 16.5, INK, "ma")
            text(ld, (fw/2, ly+72), "X-Frame-Options: SAMEORIGIN", "mono", 11.5, MUTED, "ma")
        if live > 0:
            draw_site(ld, fw, fh, 3, .04, True, True, live)
    masked(img, fx, fy, fw, fh, 12, inner)
    d = ImageDraw.Draw(img)
    rr(d, (fx, fy, fx+fw, fy+fh), 12, outline=mix(LINE, GREEN2, live), width=1.6)
    if live > .55:
        bp = eob(seg(t, 1.6, 1.95))
        bx, by = fx+fw-6, fy+2
        r = 17 * clamp(bp)
        ell(d, (bx-r, by-r, bx+r, by+r), fill=GREEN2)
        line(d, [(bx-7, by), (bx-2, by+6), (bx+8, by-6)], WHITE, 3.4)
    # unblock pill button
    done = seg(t, 1.25, 1.45)
    label = "Unblocked — now it loads in every frame" if done > .5 else "Unblock with extension"
    bw = tw(d, label, "bold", 15) + 44
    press = seg(t, 1.08, 1.2) - seg(t, 1.28, 1.45)
    rr(d, (W/2-bw/2, y+h-56+press*2, W/2+bw/2, y+h-14+press*2), 21,
       fill=mix(VIOLET, GREEN, done))
    text(d, (W/2, y+h-35+press*2), label,
         "bold", 15, WHITE, "mm")
    # other preview tools chips
    tools = ["Screenfly", "responsivetesttool", "Am I Responsive", "MobileViewer"]
    total = sum(tw(d, s, "semi", 12) + 40 for s in tools)
    cxp = W/2 - total/2
    text(d, (cxp-8, 470), "", "semi", 12, MUTED, "rm")
    for i, s in enumerate(tools):
        ca = clamp(seg(t, 1.42+i*.1, 1.72+i*.1)*1.8)
        cw_ = tw(d, s, "semi", 12) + 30
        if ca > 0:
            pill(d, cxp+cw_/2, 456, s, alpha(WHITE, ca), alpha(MUTED, ca), "semi", 12, 15, 29,
                 outline=alpha(LINE, ca))
        cxp += cw_ + 10
    if t > 1.5:
        text(d, (W/2, 492), "Also works inside other preview tools — opt-in, off by default.",
             "med", 13, alpha(MUTED, clamp(seg(t, 1.7, 2.0)*1.7)), "ma")
    cxp, cyp = cursor_path(t, [(0, 800, 480), (.95, W/2+60, y+h-32), (1.5, W/2+60, y+h-32),
                               (1.95, 760, 420)])
    cursor(img, cxp, cyp, click_pulse(t, 1.1), 1)
    scene_dots(ImageDraw.Draw(img), 5)
    return img

def scene_capture(t):
    img = BG.copy(); d = ImageDraw.Draw(img)
    headline(d, "Capture the *full page*.",
             "Visible, frame, contact sheet or one tall full-page shot — labelled.")
    # left: tall page being stitched
    x, y, w, h = 150, 140, 300, 322
    shadow(img, (x, y, x+w, y+h), r=16, blur=15, a=48, dy=8)
    d = ImageDraw.Draw(img)
    rr(d, (x, y, x+w, y+h), 16, fill=WHITE, outline=LINE, width=1.2)
    browser_chrome(d, x, y, w, "your-site.com")
    line(d, [(x, y+40), (x+w, y+40)], LINE, 1.1)
    prog = eio(seg(t, .45, 1.55))
    fx, fy, fw, fh = x+16, y+52, w-32, h-68
    def inner(ld):
        draw_site(ld, fw, fh, 2, lerp(.02, .9, prog), False, True, 1)
    masked(img, fx, fy, fw, fh, 10, inner)
    d = ImageDraw.Draw(img)
    # stitch lines + scan line
    for i in range(1, 4):
        sy = fy + fh*i/4
        if prog > i/4 - .12:
            for sx in range(int(fx+6), int(fx+fw-10), 14):
                line(d, [(sx, sy), (sx+7, sy)], (139, 92, 246, 170), 1.8)
    if 0 < prog < 1:
        sy = fy + fh * prog
        line(d, [(fx, sy), (fx+fw, sy)], GREEN2, 3)
    # right panel
    px, py, pw = 510, 150, 330
    shadow(img, (px, py, px+pw, py+302), r=16, blur=15, a=44, dy=8)
    d = ImageDraw.Draw(img)
    rr(d, (px, py, px+pw, py+302), 16, fill=WHITE, outline=LINE, width=1.2)
    text(d, (px+24, py+22), "Full-page capture", "bold", 18, INK, "la")
    text(d, (px+24, py+52), "Auto-scroll + stitch, exact viewport.", "med", 13.5, MUTED, "la")
    # progress bar
    rr(d, (px+24, py+88, px+pw-24, py+104), 8, fill=SURF2)
    if prog > 0:
        rr(d, (px+24, py+88, px+24+(pw-48)*prog, py+104), 8, fill=mix(VIOLET, GREEN2, prog))
    text(d, (px+24, py+116), f"{int(prog*100)}%", "monob", 15, VIOLET, "la")
    text(d, (px+pw-24, py+116),
         "Stitching…" if prog < 1 else "Done", "semi", 13.5,
         MUTED if prog < 1 else GREEN, "ra")
    # format chips
    fmts = ["PNG", "JPG", "WebP", "PDF"]
    cxp = px + 24
    for i, f in enumerate(fmts):
        ca = clamp(seg(t, 1.45+i*.1, 1.75+i*.1)*1.8)
        on = i == 0 and t > 1.62
        cw_ = tw(d, f, "bold", 13) + 24
        if ca > 0:
            pill(d, cxp+cw_/2, py+152, f, alpha(VIOLET if on else WHITE, ca),
                 alpha(WHITE if on else MUTED, ca), "bold", 13, 12, 36,
                 outline=None if on else alpha(LINE, ca))
        cxp += cw_ + 9
    # downloaded file chip
    fp = eob(seg(t, 1.78, 2.05))
    if fp > 0.01:
        fy2 = py + 216 + (1-clamp(fp))*16
        rr(d, (px+24, fy2, px+pw-24, fy2+52), 12, fill=alpha(GREENSOFT, clamp(fp)),
           outline=alpha(GREEN, clamp(fp)), width=1.2)
        # download arrow
        ax, ay = px+48, fy2+26
        line(d, [(ax, ay-11), (ax, ay+6)], GREEN, 3.2)
        line(d, [(ax-7, ay-1), (ax, ay+7), (ax+7, ay-1)], GREEN, 3.2)
        line(d, [(ax-10, ay+13), (ax+10, ay+13)], GREEN, 3.2)
        text(d, (px+72, fy2+15), "everywidth-full-page.png", "monob", 13.5, INK, "la")
        text(d, (px+72, fy2+35), "390 × 2840 · labelled with URL", "med", 12, MUTED, "la")
    cxp, cyp = cursor_path(t, [(0, 850, 480), (1.58, px+52, py+172), (1.95, px+52, py+172),
                               (2.15, 800, 430)])
    cursor(img, cxp, cyp, click_pulse(t, 1.64), 1)
    scene_dots(d, 6)
    return img

def scene_end(t):
    img = BG.copy(); d = ImageDraw.Draw(img)
    p = eob(seg(t, 0, .6)); a = clamp(seg(t, 0, .45)*1.7)
    size = 78 * (.86 + .14*p)
    wmw = tw(d, "Every", "xbold", 58) + tw(d, "width", "xbold", 58)
    x0 = W/2 - (78 + 20 + wmw) / 2
    logo_mark(d, x0 + (78-size)/2, 150 - (size-78)/2, size, a)
    wordmark(d, x0 + 98, 158, 58, a, align_center=False)
    text(d, (W/2, 252), "Free forever. No sign-up.", "bold", 25,
         alpha(INK, clamp(seg(t, .35, .8)*1.7)), "ma")
    pa = clamp(seg(t, .6, 1.0)*1.7)
    pill(d, W/2, 296, "FREE FOREVER", alpha(GREEN2, pa), alpha(WHITE, pa), "bold", 13.5, 16, 32)
    text(d, (W/2, 352), "everywidth.starterdev.com", "monob", 19,
         alpha(VIOLET, clamp(seg(t, .8, 1.2)*1.7)), "ma")
    # mini frame row
    specs = [(118, 66), (150, 66), (196, 52), (238, 52)]
    total = sum(s[0] for s in specs) + 3*16
    mx = W/2 - total/2
    for i, (mw, mh) in enumerate(specs):
        ma = clamp(seg(t, .75+i*.12, 1.15+i*.12)*1.7)
        my = 448 - mh + (1-eoc(ma))*18
        rr(d, (mx, my, mx+mw, my+mh), 9, fill=alpha(WHITE, ma),
           outline=alpha((20, 18, 28), ma), width=2.4)
        rr(d, (mx+8, my+7, mx+mw-8, my+mh*.46), 5, fill=alpha(VIOLET, ma*.9))
        rr(d, (mx+13, my+mh*.46-13, mx+13+mw*.3, my+mh*.46-5), 4, fill=alpha(GREEN2, ma))
        cw2 = (mw - 22) / 2
        rr(d, (mx+8, my+mh*.56, mx+8+cw2, my+mh-7), 4, fill=alpha(LAVSOFT, ma))
        rr(d, (mx+14+cw2, my+mh*.56, mx+mw-8, my+mh-7), 4, fill=alpha((220, 252, 231), ma))
        mx += mw + 16
    scene_dots(d, 6, a)
    return img

SCENES = [(0.0, 1.7, scene_intro), (1.7, 4.3, scene_paste), (4.3, 6.3, scene_frames),
          (6.3, 8.5, scene_sweep), (8.5, 10.5, scene_scroll),
          (10.5, 12.5, scene_unblock), (12.5, 14.5, scene_capture),
          (14.5, 16.0, scene_end)]
FADE = .38
def render_at(t):
    t = t % DUR
    for i, (a, b, fn) in enumerate(SCENES):
        if a <= t < b or (i == len(SCENES)-1 and t >= a):
            img = fn(t - a)
            # crossfade into next scene at the tail
            if t > b - FADE:
                na, nb, nfn = SCENES[(i+1) % len(SCENES)]
                nxt = nfn(0.12 if i == len(SCENES)-1 else (t - (b - FADE)))
                img = Image.blend(img, nxt, eio(seg(t, b-FADE, b)))
            return img
    return SCENES[0][2](0)

def main():
    global BG
    BG = make_bg()
    out = sys.argv[1] if len(sys.argv) > 1 else "frames"
    os.makedirs(out, exist_ok=True)
    n = int(DUR * FPS)
    for i in range(n):
        frame = render_at(i / FPS).convert("RGB").resize((W, H), Image.LANCZOS)
        frame.save(os.path.join(out, f"f{i:04d}.png"))
        if i % 36 == 0: print(f"{i}/{n}", flush=True)
    print("done", n)

if __name__ == "__main__":
    main()
