// Renders revised slides: original image + text patches -> PNG (1920x1080).
// Usage: node tools/render_slides.js <spec.json> <outDir> [day:n ...]
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const [specFile, outDir, ...only] = process.argv.slice(2);
const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'));
const FONTS = '<link href="https://fonts.googleapis.com/css2?family=League+Spartan:wght@400;500;600;700;800;900&family=Inter:wght@400;500;600;700;800&family=EB+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500&family=Gloock&family=Coustard:wght@400;900&family=Open+Sans:ital,wght@0,400;0,600;0,700;0,800;1,400&family=Montserrat:wght@400;500;600;700;800&family=Poppins:wght@400;500;600;700&family=Lato:wght@400;700;900&family=Playfair+Display:wght@400;700;900&family=Abril+Fatface&family=DM+Serif+Display&family=Bebas+Neue&display=block" rel="stylesheet">';
const BASE = `*{box-sizing:border-box;margin:0}body{width:1920px;height:1080px;position:relative;overflow:hidden}
.bg{position:absolute;inset:0;width:1920px;height:1080px}
.p{position:absolute;display:flex;flex-direction:column;justify-content:center;font-family:'EB Garamond',serif;color:#2b2d3e;line-height:1.15}
.title{font-family:Gloock,serif;color:#2b2d3e;-webkit-text-stroke:5px #d4762c;paint-order:stroke fill;line-height:1}
.heavy{font-family:Coustard,serif;font-weight:900;color:#2b2d3e;-webkit-text-stroke:4px #d4762c;paint-order:stroke fill;line-height:.95}
.p ul{padding-left:1.1em}.p li{margin:.15em 0}
u{text-underline-offset:.12em;text-decoration-thickness:2px}`;
(async () => {
  fs.mkdirSync(outDir, {recursive: true});
  const b = await chromium.launch();
  const pg = await b.newPage({viewport: {width: 1920, height: 1080}});
  for (const s of spec.slides) {
    const id = `${s.day}:${s.n}`;
    if (only.length && !only.includes(id)) continue;
    const src = path.join(root, `assets/slides/original/day${s.day}/${s.n}.webp`);
    const img = 'data:image/webp;base64,' + fs.readFileSync(src).toString('base64');
    const patches = s.patches.map(p => `<div class="p ${p.cls || ''}" style="left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px;${p.bg ? 'background:' + p.bg + ';' : ''}${p.style || ''}">${p.html}</div>`).join('');
    await pg.setContent(`${FONTS}<style>${BASE}${spec.css || ''}</style><img class="bg" src="${img}">${patches}`);
    await pg.evaluate(() => document.fonts.ready);
    await pg.waitForTimeout(150);
    await pg.screenshot({path: path.join(outDir, `day${s.day}-${s.n}.png`)});
    console.log('rendered', id);
  }
  await b.close();
})();
