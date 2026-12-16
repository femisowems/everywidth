/**
 * The built-in demo page, rendered into frames via `srcdoc`.
 *
 * It is a genuinely responsive page (nav collapses, grid reflows,
 * columns stack) with a live viewport readout, so the first-run
 * experience shows real reflow at every width with no network request
 * and no URL required. Because it is same-origin (srcdoc), it also
 * demonstrates synchronized scrolling, which browsers only allow
 * same-origin.
 */
export const DEMO_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Acme Store — Everywidth demo</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;font:16px/1.55 system-ui,sans-serif;color:#191423;background:#fff}
  header{display:flex;align-items:center;gap:14px;padding:14px 20px;border-bottom:1px solid #e7e4f0;position:sticky;top:0;background:#fff;z-index:2}
  .logo{width:26px;height:26px;border-radius:50%;background:#6d28d9;flex:none}
  .brand{font-weight:800}
  nav{margin-left:auto;display:flex;gap:18px;color:#5d5a6b;font-weight:600;font-size:14px}
  .burger{margin-left:auto;display:none;font-size:22px;background:none;border:0;cursor:pointer}
  .vp{font:12px ui-monospace,monospace;background:#efe9fd;color:#6d28d9;border-radius:999px;padding:3px 10px;font-weight:700;white-space:nowrap}
  .hero{padding:44px 20px 26px;max-width:1100px;margin:0 auto}
  .k{color:#6d28d9;font-weight:800;letter-spacing:.1em;font-size:12px;text-transform:uppercase}
  h1{font-size:clamp(30px,6vw,54px);line-height:1.08;margin:10px 0 12px;letter-spacing:-.02em}
  .hero p{color:#5d5a6b;max-width:52ch;margin:0 0 20px}
  .cta{display:inline-block;background:#6d28d9;color:#fff;font-weight:700;border-radius:10px;padding:13px 22px;text-decoration:none}
  .cta2{display:inline-block;margin-left:10px;color:#6d28d9;font-weight:700}
  .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;padding:10px 20px 30px;max-width:1100px;margin:0 auto}
  .card{border:1px solid #e7e4f0;border-radius:14px;padding:16px}
  .sw{height:84px;border-radius:10px;margin-bottom:12px}
  .card b{display:block;margin-bottom:3px}
  .card span{color:#5d5a6b;font-size:14px}
  .band{background:#191423;color:#cfc9e6;border-radius:14px;padding:20px;margin:0 20px 30px;max-width:1060px}
  @media(min-width:1140px){.band{margin:0 auto 30px}}
  .cols{display:grid;grid-template-columns:1fr 1fr;gap:26px;padding:0 20px 34px;max-width:1100px;margin:0 auto}
  h2{margin:0 0 12px;letter-spacing:-.01em}
  .row{display:flex;justify-content:space-between;gap:16px;padding:11px 0;border-top:1px solid #e7e4f0;color:#5d5a6b;font-size:15px}
  .row b{color:#191423}
  form{display:grid;gap:10px}
  label{font-size:13px;font-weight:700;color:#5d5a6b}
  input,select{width:100%;padding:12px;border:1px solid #d8d4e6;border-radius:10px;font:inherit}
  button.go{background:#191423;color:#fff;border:0;border-radius:10px;padding:13px;font-weight:700;min-height:48px;cursor:pointer}
  footer{border-top:1px solid #e7e4f0;padding:20px;color:#5d5a6b;font-size:14px;display:flex;flex-wrap:wrap;gap:8px 26px;max-width:1100px;margin:0 auto}
  @media(max-width:900px){.grid{grid-template-columns:1fr 1fr}.cols{grid-template-columns:1fr}}
  @media(max-width:640px){nav{display:none}.burger{display:block}.grid{grid-template-columns:1fr}.hero{padding-top:30px}}
</style>
</head>
<body>
<header>
  <span class="logo"></span><span class="brand">Acme Store</span>
  <span class="vp" id="vp">— px</span>
  <nav><span>Shop</span><span>Stories</span><span>Support</span><span>Cart (2)</span></nav>
  <button class="burger" aria-label="Menu">☰</button>
</header>
<section class="hero">
  <div class="k">New season</div>
  <h1>Trail gear that keeps up.</h1>
  <p>Free shipping over $75 and 60-day trail-tested returns, on every order. This demo page is genuinely responsive — watch the nav, grid and columns reflow as the frame width changes.</p>
  <a class="cta" href="#">Shop the drop</a><a class="cta2" href="#">Our story →</a>
</section>
<section class="grid">
  <div class="card"><div class="sw" style="background:#6d28d9"></div><b>Summit Pack 25L</b><span>$129 · 3-layer shell, hip-belt pockets</span></div>
  <div class="card"><div class="sw" style="background:#1d4ed8"></div><b>Trail Shoes</b><span>$149 · 5mm lugs, rock plate</span></div>
  <div class="card"><div class="sw" style="background:#067647"></div><b>Rain Shell</b><span>$189 · 20k/20k membrane</span></div>
</section>
<div class="band">★ 4.8 from 12,400 reviews · Carbon-neutral delivery · Lifetime repairs</div>
<section class="cols">
  <div>
    <h2>Built for the long way round</h2>
    <div class="row"><b>Waterproofing</b><span>20k/20k membrane</span></div>
    <div class="row"><b>Warranty</b><span>Lifetime repairs</span></div>
    <div class="row"><b>Returns</b><span>60 days, trail-tested</span></div>
    <div class="row"><b>Delivery</b><span>Carbon-neutral, 2–4 days</span></div>
    <div class="row"><b>Sizing</b><span>True to size, wide options</span></div>
  </div>
  <div>
    <h2>Get 10% off your first order</h2>
    <form onsubmit="return false">
      <label>Email address<input type="email" placeholder="you@example.com"></label>
      <label>Trail type
        <select><option>Forest singletrack</option><option>Alpine</option><option>Desert</option></select>
      </label>
      <button class="go">Join the list</button>
    </form>
  </div>
</section>
<section class="cols">
  <div>
    <h2>Field notes</h2>
    <div class="row"><b>Alpine start</b><span>4:30 AM</span></div>
    <div class="row"><b>Ridge traverse</b><span>2,400 m</span></div>
    <div class="row"><b>River crossing</b><span>Knee-deep</span></div>
    <div class="row"><b>Camp</b><span>Lake shore</span></div>
    <div class="row"><b>Summit window</b><span>Clear by 9</span></div>
    <div class="row"><b>Descent</b><span>Scree, then pine</span></div>
  </div>
  <div>
    <h2>Why it matters</h2>
    <p style="color:#5d5a6b;margin:0 0 12px">This demo page is deliberately long, with a sticky header, so full-page capture can auto-scroll, stitch every section into one tall image, and show the header only once — hero through footer, no repeats.</p>
    <div class="row"><b>Sections</b><span>Hero to footer</span></div>
    <div class="row"><b>Header</b><span>Sticky</span></div>
    <div class="row"><b>Capture</b><span>Full page, Alt+P</span></div>
  </div>
</section>
<footer><span>© Acme Store (demo)</span><span>Shipping</span><span>Returns</span><span>Privacy</span><span>Everywidth demo page</span></footer>
<script>
  function vp(){document.getElementById('vp').textContent=window.innerWidth+' × '+window.innerHeight+' CSS px'}
  window.addEventListener('resize',vp);vp();
</script>
</body>
</html>`;
