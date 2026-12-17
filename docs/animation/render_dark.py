#!/usr/bin/env python3
"""Everywidth dark 'what is' animation: one browser morphs 1920->390,
splits into the calm default (Desktop Full HD + iPhone 16 Pro), scroll
together, unblock, capture. Minimal captions, dark plum workspace."""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFilter
import render as R
from render import (W, H, S, clamp, seg, lerp, eoc, eio, eob, mix, alpha,
                    rr, rect, ell, line, text, tw, pill, logo_mark, wordmark,
                    draw_site, masked, shadow, cursor, cursor_path, click_pulse,
                    browser_chrome, toggle)
R.BG = R.make_bg()

INK = (242, 240, 248); MUT = (167, 163, 184); VIO = (139, 92, 246)
LAV = (167, 139, 250); GREEN = (74, 222, 158); GREEN2 = (34, 197, 94)
WHITE = (255, 255, 255); LINE = (58, 47, 92); PANEL = (27, 24, 36)
DUR, FPS = 14.0, 18

def make_bg():
    img = Image.new("RGBA", (W*S, H*S))
    px = img.load()
    c1, c2, c3 = (18, 14, 31), (23, 18, 37), (11, 9, 18)
    for yy in range(0, H*S, 4):
        for xx in range(0, W*S, 4):
            p = xx/(W*S)*.6 + yy/(H*S)*.4
            c = mix(c1, c2, clamp(p*1.7)) if p < .6 else mix(c2, c3, clamp((p-.6)*2.2))
            for dy in range(4):
                for dx in range(4):
                    px[xx+dx, yy+dy] = c + (255,)
    blobs = Image.new("RGBA", img.size, (0, 0, 0, 0))
    bd = ImageDraw.Draw(blobs)
    ell(bd, (250, -260, 760, 180), fill=(109, 40, 217, 92))
    ell(bd, (-220, 320, 260, 700), fill=(76, 29, 149, 70))
    ell(bd, (720, 380, 1120, 700), fill=(6, 118, 71, 44))
    img.alpha_composite(blobs.filter(ImageFilter.GaussianBlur(70*S)))
    d = ImageDraw.Draw(img)
    for i, x in enumerate(range(36, W-30, 18)):
        tall = 13 if i % 5 == 0 else 7
        line(d, [(x, H-14), (x, H-14-tall)], (139, 92, 246, 110), 1.6)
    return img
BG = None

def caption(d, s, a=1.0, y=46):
    text(d, (W/2, y), s, "xbold", 34, alpha(INK, a), "ma")

def subcap(d, s, a=1.0, y=92):
    text(d, (W/2, y), s, "med", 15.5, alpha(MUT, a), "ma")

def dots(d, idx, a=1.0):
    n, gap = 6, 17
    x0 = W/2 - (n-1)*gap/2
    for i in range(n):
        r = 4.6 if i == idx else 3.2
        ell(d, (x0+i*gap-r, 518-r, x0+i*gap+r, 518+r),
            fill=alpha(VIO if i == idx else (90, 82, 116), a))

def dark_device(img, x, y, w, h, label, name, cols, scroll=0.0, a=1.0,
                nav=True, refused=0.0, notch=False, stand=False):
    d = ImageDraw.Draw(img)
    shadow(img, (x, y, x+w, y+h), r=20, blur=16, a=int(90*a), dy=10)
    d = ImageDraw.Draw(img)
    rr(d, (x, y, x+w, y+h), 19, fill=alpha((8, 7, 13), a), outline=alpha(LINE, a), width=1.2)
    ix, iy, iw, ih = x+6, y+6, w-12, h-12
    def inner(ld):
        if refused < 1:
            draw_site(ld, iw, ih, cols, scroll, nav, True, a*(1-refused) if refused else a)
        if refused > 0:
            rect(ld, (0, 0, iw, ih), fill=alpha((248, 247, 251), a*refused))
            lx, ly = iw/2, ih*.3
            rr(ld, (lx-16, ly, lx+16, ly+26), 5, outline=alpha((181, 71, 8), a*refused), width=3.6)
            ld.arc([(lx-11)*S, (ly-18)*S, (lx+11)*S, (ly+8)*S], 180, 360,
                   fill=alpha((181, 71, 8), a*refused), width=int(3.6*S))
            text(ld, (iw/2, ly+46), "This site refused to connect", "bold", 16,
                 alpha((23, 18, 37), a*refused), "ma")
            text(ld, (iw/2, ly+74), "X-Frame-Options: SAMEORIGIN", "mono", 11,
                 alpha((93, 90, 107), a*refused), "ma")
    masked(img, ix, iy, iw, ih, 14, inner)
    d = ImageDraw.Draw(img)
    if notch:
        rr(d, (x+w/2-26, y+11, x+w/2+26, y+23), 6, fill=alpha((8, 7, 13), a))
    if stand:
        line(d, [(x+w/2-36, y+h+10), (x+w/2+36, y+h+10)], alpha((90, 82, 116), a), 5)
        line(d, [(x+w/2, y+h), (x+w/2, y+h+9)], alpha((90, 82, 116), a), 5)
    pill(d, x+w/2, y-38, label, alpha((33, 26, 51), a), alpha(LAV, a),
         "monob", 13, 13, 28, outline=alpha(LINE, a))
    if name:
        text(d, (x+w/2, y+h+17), name, "semi", 14, alpha(MUT, a), "ma")

DESK = (96, 168, 560, 268)    # x y w h
PHONE = (706, 150, 158, 316)
def default_pair(img, t, scroll=0.0, a=1.0, refused=0.0, split_p=1.0, names=True):
    # split_p: frames slide apart / scale in from centre
    for (x, y, w, h), label, name, cols, nav, notch, stand, dirn in [
            (DESK, "1920 × 1080", "Desktop · Full HD", 4, True, False, True, -1),
            (PHONE, "402 × 874", "iPhone 16 Pro", 1, False, True, False, 1)]:
        p = eob(clamp(split_p))
        xx = x + dirn * (1-eoc(clamp(split_p))) * 90
        yy = y + (1-eoc(clamp(split_p))) * 26
        dark_device(img, xx, yy, w, h, label, name if names else "", cols, scroll=scroll,
                    a=a*clamp(p*1.7), nav=nav, notch=notch, stand=stand,
                    refused=refused if dirn < 0 else 0.0)

def scene_intro(t):
    img = BG.copy(); d = ImageDraw.Draw(img)
    p = eob(seg(t, .05, .7)); a = clamp(seg(t, .05, .45)*1.7)
    size = 82 * (.84 + .16*p)
    wmw = tw(d, "Every", "xbold", 60) + tw(d, "width", "xbold", 60)
    x0 = W/2 - (82 + 20 + wmw)/2
    logo_mark(d, x0 + (82-size)/2, 176 - (size-82)/2, size, a)
    rr(d, (x0 + (82-size)/2, 176 - (size-82)/2, x0 + (82-size)/2 + size, 176 - (size-82)/2 + size),
       size*.24, outline=alpha(LINE, a), width=1.4)
    # wordmark in white + violet: draw manually (wordmark() uses ink)
    wx = x0 + 102 + (1-eoc(seg(t, .22, .9)))*40
    wa = clamp(seg(t, .22, .75)*1.7)
    text(d, (wx, 184), "Every", "xbold", 60, alpha(WHITE, wa), "la")
    text(d, (wx + tw(d, "Every", "xbold", 60) - 1, 184), "width", "xbold", 60,
         alpha(VIO, wa), "la")
    text(d, (W/2, 282), "See your site at every width.", "semi", 22,
         alpha(MUT, clamp(seg(t, .65, 1.1)*1.7)), "ma")
    dots(d, 0, a)
    return img

STOPS = [(1920, 4, True), (1440, 4, True), (1280, 3, True), (1024, 3, True),
         (768, 2, False), (480, 1, False), (390, 1, False)]
def scene_morph(t):
    img = BG.copy(); d = ImageDraw.Draw(img)
    caption(d, "One page. Every width.")
    p = eio(seg(t, .45, 2.85))
    vw = int(lerp(1920, 390, p))
    cols, nav = 4, True
    for stop, c, nv in STOPS:
        if vw <= stop + 60: cols, nav = c, nv
    fw = lerp(748, 252, p); fh = lerp(322, 372, p)
    x, y = W/2 - fw/2, 132 + (372-fh)/2
    # browser window
    shadow(img, (x, y, x+fw, y+fh), r=18, blur=18, a=95, dy=10)
    d = ImageDraw.Draw(img)
    rr(d, (x, y, x+fw, y+fh), 18, fill=(13, 11, 20), outline=LINE, width=1.2)
    for i, c in enumerate([(248, 113, 113), (251, 191, 36), (52, 211, 153)]):
        ell(d, (x+16+i*20, y+13, x+28+i*20, y+25), fill=c)
    if fw > 330:
        rr(d, (x+86, y+8, x+fw-58, y+31), 11.5, fill=(33, 26, 51))
        text(d, (x+100, y+19.5), "your-site.com", "mono", 12.5, MUT, "lm")
    logo_mark(d, x+fw-42, y+8, 23, 1)
    line(d, [(x, y+40), (x+fw, y+40)], LINE, 1.1)
    def inner(ld):
        draw_site(ld, fw-24, fh-64, cols, .05, nav, True, 1)
    masked(img, x+12, y+52, fw-24, fh-64, 10, inner)
    d = ImageDraw.Draw(img)
    # width readout
    pill(d, W/2, 96, f"{vw}px", (33, 26, 51), LAV, "monob", 15, 16, 32, outline=LINE)
    # ruler, marker travels right -> left
    rx0, rx1, ry = 130, 830, 486
    line(d, [(rx0, ry), (rx1, ry)], (58, 47, 92), 5)
    mx = rx0 + (vw-390)/1530 * (rx1-rx0)
    line(d, [(mx, ry), (rx1, ry)], VIO, 5)
    for stop, *_ in STOPS:
        sx = rx0 + (stop-390)/1530 * (rx1-rx0)
        on = vw <= stop + 60
        ell(d, (sx-4.5, ry-4.5, sx+4.5, ry+4.5), fill=VIO if on else (90, 82, 116))
        text(d, (sx, ry+11), str(stop), "mono", 10.5, LAV if on else MUT, "ma")
    ell(d, (mx-9, ry-9, mx+9, ry+9), fill=WHITE, outline=VIO, width=3)
    dots(d, 1)
    return img

def scene_split(t):
    img = BG.copy(); d = ImageDraw.Draw(img)
    caption(d, "Start simple.")
    subcap(d, "Desktop + phone by default. Add devices when you need them.")
    default_pair(img, t, scroll=.05, split_p=seg(t, .1, .95))
    d = ImageDraw.Draw(img)
    ca = clamp(seg(t, 1.25, 1.6)*1.8)
    if ca > 0:
        pill(d, W/2, 486, "+  Add devices from the library", alpha((33, 26, 51), ca),
             alpha(INK, ca), "semi", 13.5, 16, 34, outline=alpha(LINE, ca))
    dots(d, 2)
    return img

def scene_scroll(t):
    img = BG.copy(); d = ImageDraw.Draw(img)
    caption(d, "Scroll together.")
    on = seg(t, .2, .5)
    toggle(d, W/2 - (tw(d, "Scroll together", "bold", 13.5) + 76)/2, 96, on, "Scroll together")
    sp = eio(seg(t, .65, 1.8))
    scroll = lerp(.04, .72, sp)
    default_pair(img, t, scroll=scroll)
    d = ImageDraw.Draw(img)
    pill(d, 150, 104, f"synced · {int(scroll*100)}%", (18, 53, 39), GREEN,
         "monob", 13, 14, 34, outline=GREEN2)
    if .65 < t < 1.9:
        for k in range(3):
            pp = (t*1.3 + k/3) % 1
            px_ = 662 + pp*40
            ell(d, (px_-3.5, 300, px_+3.5, 307), fill=(74, 222, 158, int(220*(1-pp))))
    cxp, cyp = cursor_path(t, [(0, 560, 490), (.55, 782, 402), (1.8, 782, 262), (2.0, 730, 320)])
    cursor(img, cxp, cyp, click_pulse(t, .57), 1)
    dots(d, 3)
    return img

def scene_unblock(t):
    img = BG.copy(); d = ImageDraw.Draw(img)
    caption(d, "Blocked? Unblock it.")
    live = eio(seg(t, 1.05, 1.55))
    default_pair(img, t, scroll=.05, refused=1-live)
    d = ImageDraw.Draw(img)
    done = seg(t, 1.05, 1.25)
    label = "Unblocked — live in every frame" if done > .5 else "Unblock with extension"
    bw = tw(d, label, "bold", 15) + 46
    press = seg(t, .88, 1.0) - seg(t, 1.08, 1.25)
    rr(d, (W/2-bw/2, 478+press*2, W/2+bw/2, 478+42+press*2), 21,
       fill=mix((109, 40, 217), (6, 118, 71), done))
    text(d, (W/2, 499+press*2), label, "bold", 15, WHITE, "mm")
    if live > .55:
        bp = eob(seg(t, 1.45, 1.8)); r = 17*clamp(bp)
        bx, by = DESK[0]+DESK[2]-4, DESK[1]+4
        ell(d, (bx-r, by-r, bx+r, by+r), fill=GREEN2)
        line(d, [(bx-7, by), (bx-2, by+6), (bx+8, by-6)], WHITE, 3.4)
    cxp, cyp = cursor_path(t, [(0, 810, 500), (.85, W/2+70, 502), (1.35, W/2+70, 502),
                               (1.9, 790, 440)])
    cursor(img, cxp, cyp, click_pulse(t, .9), 1)
    return img

def scene_capture(t):
    img = BG.copy(); d = ImageDraw.Draw(img)
    caption(d, "Capture the full page.")
    prog = eio(seg(t, .4, 1.45))
    default_pair(img, t, scroll=lerp(.05, .85, prog), names=False)
    d = ImageDraw.Draw(img)
    # scan line across desktop frame
    if 0 < prog < 1:
        sy = DESK[1] + 10 + (DESK[3]-20) * prog
        line(d, [(DESK[0]+8, sy), (DESK[0]+DESK[2]-8, sy)], GREEN, 3)
    # progress + formats bar
    bx, by, bw = 250, 472, 460
    rr(d, (bx, by, bx+bw, by+40), 20, fill=(27, 24, 36), outline=LINE, width=1.2)
    if prog > 0:
        rr(d, (bx+5, by+5, bx+5+(bw-10)*prog, by+35), 15,
           fill=mix((109, 40, 217), (6, 118, 71), prog))
    label = f"Capturing full page… {int(prog*100)}%" if prog < 1 else "everywidth-full-page.png"
    text(d, (W/2, by+20), label, "monob" if prog >= 1 else "bold", 14.5, WHITE, "mm")
    fp = eob(seg(t, 1.55, 1.85))
    if fp > .01:
        fmts = ["PNG", "JPG", "WebP", "PDF"]
        total = sum(tw(d, f, "bold", 12.5)+30 for f in fmts) + 27
        cxp = W/2 - total/2
        for i, f in enumerate(fmts):
            on = i == 0
            cw_ = pill(d, cxp+(tw(d, f, "bold", 12.5)+24)/2, 430, f,
                       alpha(VIO if on else (33, 26, 51), clamp(fp)),
                       alpha(WHITE if on else MUT, clamp(fp)), "bold", 12.5, 12, 30,
                       outline=None if on else alpha(LINE, clamp(fp)))
            cxp += cw_ + 9
    dots(d, 5)
    return img

def scene_end(t):
    img = BG.copy(); d = ImageDraw.Draw(img)
    p = eob(seg(t, 0, .55)); a = clamp(seg(t, 0, .4)*1.7)
    size = 76 * (.86 + .14*p)
    wmw = tw(d, "Every", "xbold", 57) + tw(d, "width", "xbold", 57)
    x0 = W/2 - (76 + 20 + wmw)/2
    logo_mark(d, x0 + (76-size)/2, 158 - (size-76)/2, size, a)
    rr(d, (x0 + (76-size)/2, 158 - (size-76)/2, x0 + (76-size)/2 + size, 158 - (size-76)/2 + size),
       size*.24, outline=alpha(LINE, a), width=1.4)
    wx = x0 + 96
    text(d, (wx, 166), "Every", "xbold", 57, alpha(WHITE, a), "la")
    text(d, (wx + tw(d, "Every", "xbold", 57) - 1, 166), "width", "xbold", 57,
         alpha(VIO, a), "la")
    text(d, (W/2, 262), "Free forever. No sign-up.", "bold", 24,
         alpha(INK, clamp(seg(t, .3, .7)*1.7)), "ma")
    pa = clamp(seg(t, .55, .95)*1.7)
    pill(d, W/2, 306, "FREE FOREVER", alpha(GREEN2, pa), alpha(WHITE, pa), "bold", 13.5, 16, 32)
    text(d, (W/2, 362), "everywidth.starterdev.com", "monob", 19,
         alpha(LAV, clamp(seg(t, .75, 1.15)*1.7)), "ma")
    dots(d, 5, a)
    return img

SCENES = [(0.0, 1.3, scene_intro), (1.3, 4.7, scene_morph), (4.7, 6.9, scene_split),
          (6.9, 8.9, scene_scroll), (8.9, 10.9, scene_unblock),
          (10.9, 12.9, scene_capture), (12.9, 14.0, scene_end)]
FADE = .34
def render_at(t):
    t = t % DUR
    for i, (a, b, fn) in enumerate(SCENES):
        if a <= t < b or (i == len(SCENES)-1 and t >= a):
            img = fn(t - a)
            if t > b - FADE:
                na, nb, nfn = SCENES[(i+1) % len(SCENES)]
                nxt = nfn(0.1 if i == len(SCENES)-1 else (t - (b - FADE)))
                img = Image.blend(img, nxt, eio(seg(t, b-FADE, b)))
            return img
    return SCENES[0][2](0)

def main():
    global BG
    BG = make_bg()
    out = sys.argv[1] if len(sys.argv) > 1 else "frames-dark"
    os.makedirs(out, exist_ok=True)
    n = int(DUR * FPS)
    for i in range(n):
        render_at(i/FPS).convert("RGB").resize((W, H), Image.LANCZOS).save(
            os.path.join(out, f"f{i:04d}.png"))
        if i % 36 == 0: print(f"{i}/{n}", flush=True)
    print("done", n)

if __name__ == "__main__":
    main()
