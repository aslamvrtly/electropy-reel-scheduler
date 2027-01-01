// Electropy component library: realistic drawings + schematic symbols, all as SVG strings.
// big(c)        -> {w, h, svg, anchors:{name:[x,y]}}           upright/standalone view, origin top-left
// inline(c, L)  -> {svg, anchors, span:[x0,x1]}                 for circuits: terminals at (0,0) and (L,0)
// sym(c, L)     -> {svg}                                        schematic symbol, terminals at (0,0) and (L,0)
// Values shown on parts (bands, readings) are computed in Python (prepare.py), never typed by hand.
(function () {
  const BAND = { black: '#1b1b1b', brown: '#7b4a1f', red: '#d42a2a', orange: '#f0801b', yellow: '#f2d21b',
    green: '#2f9e49', blue: '#2b60d8', violet: '#8b3fd2', grey: '#8d8d8d', white: '#f1f1f1',
    gold: 'url(#gGold)', silver: 'url(#gSilver)' };
  const LEDC = { red: ['#ff3b30', '#b3161b'], green: ['#3ddc68', '#14803a'], blue: ['#4c8dff', '#1d4fc2'],
    yellow: ['#ffd84a', '#c29b00'], white: ['#f4f7ff', '#b9c3d6'], orange: ['#ff9a2e', '#c25f00'] };
  const LEAD = '#b9bec6', LEAD_D = '#8a9099', W = '#ffffff';
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let uid = 0; const id = p => `${p}${++uid}`;

  // shared gradients, injected once into the page
  const DEFS = `<svg width="0" height="0" style="position:absolute"><defs>
    <linearGradient id="gGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3dc8a"/><stop offset=".5" stop-color="#c79a2e"/><stop offset="1" stop-color="#8a6516"/></linearGradient>
    <linearGradient id="gSilver" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f6f8"/><stop offset=".5" stop-color="#aeb4bb"/><stop offset="1" stop-color="#6d737a"/></linearGradient>
    <linearGradient id="gBody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1deb8"/><stop offset=".45" stop-color="#d7bf92"/><stop offset="1" stop-color="#9f8155"/></linearGradient>
    <linearGradient id="gShine" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient>
    <linearGradient id="gLead" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e6e9ee"/><stop offset="1" stop-color="#8a9099"/></linearGradient>
    <linearGradient id="gLeadV" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#e6e9ee"/><stop offset="1" stop-color="#8a9099"/></linearGradient>
    <linearGradient id="gCase" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2c323b"/><stop offset=".5" stop-color="#3a414c"/><stop offset="1" stop-color="#242930"/></linearGradient>
    <linearGradient id="gCyl" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset=".3" stop-color="#fff" stop-opacity=".18"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></linearGradient>
    <radialGradient id="gGlow"><stop offset="0" stop-color="#ffb347" stop-opacity=".85"/><stop offset=".4" stop-color="#ff9a1f" stop-opacity=".35"/><stop offset="1" stop-color="#ff9a1f" stop-opacity="0"/></radialGradient>
    <radialGradient id="gGlass" cx=".4" cy=".35"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".6" stop-color="#cfe3ff" stop-opacity=".10"/><stop offset="1" stop-color="#cfe3ff" stop-opacity=".22"/></radialGradient>
  </defs></svg>`;

  // ------------------------------------------------------------------ resistor
  const RBODY = 'M-170,0 C-170,-56 -150,-56 -120,-53 L-104,-42 L104,-42 L120,-53 C150,-56 170,-56 170,0 C170,56 150,56 120,53 L104,42 L-104,42 L-120,53 C-150,56 -170,56 -170,0 Z';
  function resistorBody(c) {
    const bands = c._bands || [];
    const cp = id('rc');
    const xs = bands.length === 5 ? [-140, -92, -52, -12, 128] : [-140, -84, -40, 128];
    const bw = 22;
    const b = bands.map((col, i) => `<rect x="${xs[i] - bw / 2}" y="-60" width="${bw}" height="120" fill="${BAND[col] || '#000'}" data-anchor="band${i + 1}"/>`).join('');
    return `<clipPath id="${cp}"><path d="${RBODY}"/></clipPath>
      <path d="${RBODY}" fill="${c.smd ? '#222' : 'url(#gBody)'}"/>
      <g clip-path="url(#${cp})">${b}<rect x="-180" y="-60" width="360" height="120" fill="url(#gShine)"/></g>
      <path d="${RBODY}" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="2"/>`;
  }
  function resistorBandAnchors(c, tx, ty, s) {
    const xs = (c._bands || []).length === 5 ? [-140, -92, -52, -12, 128] : [-140, -84, -40, 128];
    const a = {}; xs.forEach((x, i) => a['band' + (i + 1)] = [tx + x * s, ty - 50 * s]);
    a.tolerance = a['band' + xs.length];
    return a;
  }

  // ------------------------------------------------------------------ LED
  function ledShape(c, x0, base) {
    // dome + flange centred at x0; flange bottom at y=base. Returns svg and key points.
    const [hi, lo] = LEDC[c.color || 'red'] || LEDC.red;
    const on = c._on;
    // c._level (0..1, from the solved current vs rating) dims the glow of a lit LED; unset = full brightness
    const lv = on && c._level != null ? Math.max(0.12, Math.min(1, c._level)) : 1;
    const r = 75, top = base - 22 - 150 - r; // dome top
    const g = id('ld');
    return {
      svg: `<defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${lo}" stop-opacity="${on ? .78 + .17 * lv : .78}"/><stop offset=".35" stop-color="${hi}" stop-opacity="${on ? .62 + .38 * lv : .62}"/><stop offset="1" stop-color="${lo}" stop-opacity="${on ? .95 : .82}"/></linearGradient></defs>
      ${on ? `<circle cx="${x0}" cy="${top + r + 40}" r="260" fill="url(#gGlow)" class="glow" opacity="${lv}"/>` : ''}
      <path d="M${x0 - 75},${base - 22} L${x0 - 75},${top + r} A${r},${r} 0 0 1 ${x0 + 75},${top + r} L${x0 + 75},${base - 22} Z" fill="url(#${g})"/>
      <!-- internal post (anode, left) and anvil (cathode, right) -->
      <path d="M${x0 - 30},${base - 22} L${x0 - 30},${top + 155} L${x0 - 12},${top + 150}" stroke="#d9dde3" stroke-opacity=".75" stroke-width="7" fill="none"/>
      <path d="M${x0 + 30},${base - 22} L${x0 + 30},${top + 175} L${x0 + 5},${top + 160} L${x0 + 5},${top + 148} L${x0 + 52},${top + 148} L${x0 + 52},${top + 160} L${x0 + 34},${top + 175}" stroke="#d9dde3" stroke-opacity=".75" stroke-width="6" fill="#c8ccd2" fill-opacity=".35"/>
      <rect x="${x0 + 22}" y="${top + 141}" width="16" height="8" fill="#222" opacity=".8"/>
      <path d="M${x0 - 12},${top + 150} Q${x0 + 8},${top + 118} ${x0 + 30},${top + 142}" stroke="#e8e8e8" stroke-width="2" fill="none" opacity=".8"/>
      <!-- flange with flat edge on the cathode (right) side -->
      <path d="M${x0 - 88},${base - 22} L${x0 + 76},${base - 22} L${x0 + 76},${base} L${x0 - 88},${base} Q${x0 - 92},${base - 11} ${x0 - 88},${base - 22} Z" fill="${lo}" fill-opacity="${on ? .95 : .85}"/>
      <path d="M${x0 - 60},${top + r - 40} Q${x0 - 58},${top + 20} ${x0 - 20},${top + 8}" stroke="#fff" stroke-opacity=".55" stroke-width="10" fill="none" stroke-linecap="round"/>
      <rect x="${x0 - 75}" y="${top + r}" width="150" height="${base - 22 - top - r}" fill="url(#gCyl)" opacity=".7"/>`,
      top, flat: [x0 + 76, base - 11]
    };
  }

  // ------------------------------------------------------------------ parts
  const P = {};

  P.resistor = {
    name: 'Resistor',
    big(c) {
      const svg = `<g>
        <line x1="14" y1="100" x2="626" y2="100" stroke="#b9bec6" stroke-width="9" stroke-linecap="round"/>
        <g transform="translate(320,100)">${resistorBody(c)}</g></g>`;
      return { w: 640, h: 200, svg, anchors: { body: [320, 60], lead_left: [40, 100], lead_right: [600, 100], ...resistorBandAnchors(c, 320, 100, 1) } };
    },
    inline(c, L) {
      const s = 0.62;
      return { svg: `<line x1="0" y1="0" x2="${L}" y2="0" stroke="#b9bec6" stroke-width="6"/>
        <g transform="translate(${L / 2},0) scale(${s})">${resistorBody(c)}</g>`,
        anchors: { body: [L / 2, -36], ...resistorBandAnchors(c, L / 2, 0, s) }, span: [L / 2 - 108, L / 2 + 108], thick: 36 };
    },
    sym(c, L) {
      const m = L / 2, w = 120, n = 6, st = w / n;
      let d = `M0,0 L${m - w / 2},0`;
      for (let i = 0; i < n; i++) d += ` L${m - w / 2 + st * (i + .5)},${i % 2 ? 22 : -22}`;
      d += ` L${m + w / 2},0 L${L},0`;
      return { svg: `<path d="${d}" stroke="${W}" stroke-width="5" fill="none" stroke-linejoin="round"/>` };
    }
  };

  P.led = {
    name: 'LED',
    big(c) {
      const s = ledShape(c, 180, 322);
      const svg = `<g>
        <line x1="150" y1="322" x2="150" y2="620" stroke="#b9bec6" stroke-width="10" stroke-linecap="round"/>
        <line x1="210" y1="322" x2="210" y2="550" stroke="#b9bec6" stroke-width="10" stroke-linecap="round"/>
        ${s.svg}</g>`;
      return { w: 360, h: 640, svg, anchors: { dome: [180, 110], anode_leg: [150, 590], cathode_leg: [210, 525],
        anode: [150, 450], cathode: [210, 450], flat_edge: s.flat, flange: [100, 311] } };
    },
    inline(c, L) {
      // LED standing on its legs: anode leg to the left terminal, cathode leg to the right
      const k = 0.56, m = L / 2, base = -40;
      const s = ledShape(c, 0, 322);
      const a = c.reversed ? 1 : -1;
      return { svg: `<path d="M0,0 L${m - 13},0 L${m - 13},${base}" stroke="#b9bec6" stroke-width="6" fill="none" transform="${c.reversed ? `translate(${L},0) scale(-1,1)` : ''}"/>
        <path d="M${L},0 L${m + 13},0 L${m + 13},${base}" stroke="#b9bec6" stroke-width="6" fill="none" transform="${c.reversed ? `translate(${L},0) scale(-1,1)` : ''}"/>
        <g transform="translate(${m},${base}) scale(${c.reversed ? -k : k},${k}) translate(0,-322)">${s.svg}</g>`,
        anchors: { dome: [m, base - 150], body: [m, base - 110] }, span: [m - 50, m + 50], thick: 200, perp: 1 };
    },
    sym(c, L) {
      const m = L / 2;
      return { svg: `<g stroke="${W}" stroke-width="5" fill="none" stroke-linejoin="round">
        <path d="M0,0 L${m - 30},0 M${m + 30},0 L${L},0"/>
        <path d="M${m - 30},-32 L${m - 30},32 L${m + 26},0 Z" fill="${W}" fill-opacity=".0"/>
        <path d="M${m + 30},-32 L${m + 30},32"/>
        <path d="M${m + 2},-38 L${m + 26},-62 M${m + 26},-62 l-14,2 M${m + 26},-62 l-2,14"/>
        <path d="M${m + 22},-30 L${m + 46},-54 M${m + 46},-54 l-14,2 M${m + 46},-54 l-2,14"/></g>` };
    }
  };

  P.diode = {
    name: 'Diode',
    body(c) {
      return `<rect x="-110" y="-38" width="220" height="76" rx="20" fill="#16181c"/>
        <rect x="70" y="-38" width="22" height="76" fill="url(#gSilver)"/>
        <rect x="-110" y="-38" width="220" height="76" rx="20" fill="url(#gShine)" opacity=".6"/>
        ${c.part ? `<text x="-30" y="12" font-size="28" fill="#9aa0a8" text-anchor="middle" font-family="Nunito" font-weight="700">${esc(c.part)}</text>` : ''}`;
    },
    big(c) {
      return { w: 640, h: 200, svg: `<line x1="14" y1="100" x2="626" y2="100" stroke="#b9bec6" stroke-width="9" stroke-linecap="round"/><g transform="translate(320,100)">${this.body(c)}</g>`,
        anchors: { body: [300, 62], band: [401, 62], anode: [80, 100], cathode: [560, 100] } };
    },
    inline(c, L) {
      const t = c.reversed ? `translate(${L / 2},0) scale(-0.55,0.55)` : `translate(${L / 2},0) scale(0.55)`;
      return { svg: `<line x1="0" y1="0" x2="${L}" y2="0" stroke="#b9bec6" stroke-width="6"/><g transform="${t}">${this.body({ ...c, part: '' })}</g>`,
        anchors: { body: [L / 2, -21] }, span: [L / 2 - 61, L / 2 + 61], thick: 22 };
    },
    sym(c, L) {
      const m = L / 2;
      return { svg: `<g stroke="${W}" stroke-width="5" fill="none"><path d="M0,0 L${m - 30},0 M${m + 30},0 L${L},0"/><path d="M${m - 30},-32 L${m - 30},32 L${m + 26},0 Z"/><path d="M${m + 30},-32 L${m + 30},32"/></g>` };
    }
  };

  function cell(c) {
    // cylindrical cell standing upright, + at top. Returns svg in a 200x520 box
    const v = Number(c.volts);
    const label = c.label || (v === 3.7 ? '3.7V Li-ion' : `${v}V`);
    const sleeve = v === 3.7 ? '#2c5aa0' : '#1d2026';
    return `<rect x="70" y="16" width="60" height="30" rx="6" fill="#c0c4c8"/>
      <rect x="20" y="40" width="160" height="440" rx="18" fill="${sleeve}"/>
      <rect x="20" y="40" width="160" height="120" rx="18" fill="${v === 3.7 ? '#3d72c4' : '#c9a43a'}" opacity="${v === 3.7 ? .0 : 1}"/>
      <rect x="20" y="480" width="160" height="18" rx="6" fill="url(#gSilver)"/>
      <rect x="20" y="40" width="160" height="440" rx="18" fill="url(#gCyl)"/>
      <text x="100" y="${v === 3.7 ? 280 : 330}" font-size="44" fill="#fff" text-anchor="middle" font-family="Nunito" font-weight="900" transform="rotate(-90 100 ${v === 3.7 ? 280 : 330})">${esc(label)}</text>
      <text x="100" y="118" font-size="56" fill="${v === 3.7 ? '#fff' : '#1b1b1b'}" text-anchor="middle" font-family="Nunito" font-weight="900">+</text>`;
  }
  function block9(c) {
    // rectangular 9 V battery standing upright, snaps on top: small round = +, hexagonal = −
    const v = Number(c.volts);
    return `<rect x="10" y="70" width="240" height="420" rx="16" fill="#1d2026"/>
      <rect x="10" y="70" width="240" height="150" rx="16" fill="#c9a43a"/>
      <rect x="10" y="200" width="240" height="20" fill="#c9a43a"/>
      <rect x="10" y="70" width="240" height="420" rx="16" fill="url(#gCyl)"/>
      <rect x="20" y="52" width="220" height="24" rx="6" fill="#2a2e35"/>
      <circle cx="75" cy="38" r="22" fill="url(#gSilver)"/><circle cx="75" cy="38" r="10" fill="#7a8087"/>
      <path d="M155,14 l24,0 l14,24 l-14,24 l-24,0 l-14,-24 Z" fill="url(#gSilver)"/><circle cx="167" cy="38" r="12" fill="#7a8087"/>
      <text x="75" y="160" font-size="50" fill="#1b1b1b" text-anchor="middle" font-family="Nunito" font-weight="900">+</text>
      <text x="170" y="160" font-size="50" fill="#1b1b1b" text-anchor="middle" font-family="Nunito" font-weight="900">−</text>
      <text x="130" y="380" font-size="72" fill="#fff" text-anchor="middle" font-family="Nunito" font-weight="900">${esc(c.label || `${v}V`)}</text>`;
  }

  function holder(c) {
    // battery holder with c.cells round 1.5 V cells side by side in series (alternating direction), red (+) and
    // black (−) leads coming out of the top
    const n = c.cells, cw = 200 / n, v = Number(c.volts);
    let s = `<rect x="14" y="70" width="232" height="420" rx="14" fill="#202328"/><rect x="14" y="70" width="232" height="420" rx="14" fill="none" stroke="#3a414c" stroke-width="4"/>`;
    for (let i = 0; i < n; i++) {
      const x = 30 + i * cw, up = i % 2 === 0, w = cw - 10;
      s += `<rect x="${x}" y="105" width="${w}" height="350" rx="10" fill="#2c5aa0"/><rect x="${x}" y="${up ? 105 : 365}" width="${w}" height="90" rx="10" fill="#1b1b1b"/>
        <rect x="${x}" y="105" width="${w}" height="350" rx="10" fill="url(#gCyl)"/>
        <rect x="${x + w / 2 - 12}" y="${up ? 92 : 455}" width="24" height="13" rx="3" fill="url(#gSilver)"/>
        <text x="${x + w / 2}" y="${up ? 238 : 352}" font-size="40" fill="#fff" text-anchor="middle" font-family="Nunito" font-weight="900">+</text>`;
    }
    // series links: cell 1 − (bottom) to cell 2 + (bottom), cell 2 − (top) to cell 3 + (top), ... ; the first cell's + and
    // the last cell's − are the pack terminals (the − lead runs up the side of the holder)
    const cx = i => 30 + i * cw + (cw - 10) / 2;
    for (let i = 0; i < n - 1; i++) { const y = i % 2 === 0 ? 466 : 86; s += `<rect x="${cx(i) - 10}" y="${y - 6}" width="${cx(i + 1) - cx(i) + 20}" height="12" rx="4" fill="url(#gSilver)"/>`; }
    const last = cx(n - 1), lastY = (n - 1) % 2 === 0 ? 466 : 86;
    s += `<path d="M75,92 L75,30" stroke="#d32f2f" stroke-width="12" stroke-linecap="round"/>
      ${lastY > 200 ? `<path d="M${last},${lastY} L250,${lastY} L250,30" stroke="#2a2a2a" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
        <path d="M${last},${lastY} L250,${lastY} L250,30" stroke="#6a7078" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" fill="none" opacity=".25"/>`
        : `<path d="M${last},${lastY} L${last},30" stroke="#2a2a2a" stroke-width="12" stroke-linecap="round"/>`}
      <circle cx="75" cy="30" r="9" fill="url(#gSilver)"/><circle cx="${lastY > 200 ? 250 : last}" cy="30" r="9" fill="url(#gSilver)"/>`;
    return s;
  }

  P.battery = {
    name: 'Battery',
    isBlock(c) { const v = Number(c.volts); return !(v <= 1.6 || v === 3.7); },
    big(c) {
      if (c.cells > 1) return { w: 270, h: 500, svg: holder(c), anchors: { plus: [75, 30], minus: [c.cells % 2 ? 250 : 30 + (c.cells - 1) * 200 / c.cells + (200 / c.cells - 10) / 2, 30], body: [130, 300] } };
      if (this.isBlock(c)) return { w: 260, h: 500, svg: block9(c), anchors: { plus: [75, 30], minus: [167, 30], body: [130, 360] } };
      return { w: 200, h: 520, svg: cell(c), anchors: { plus: [100, 22], minus: [100, 495], body: [100, 300] } };
    },
    sym(c, L) {
      const m = L / 2;
      return { svg: `<g stroke="${W}" stroke-width="5" fill="none"><path d="M0,0 L${m - 14},0 M${m + 14},0 L${L},0"/>
        <path d="M${m - 14},-46 L${m - 14},46" stroke-width="6"/><path d="M${m + 14},-22 L${m + 14},22" stroke-width="11"/></g>
        <text x="${m - 40}" y="-30" font-size="34" fill="${W}" font-family="Nunito" font-weight="900" text-anchor="middle">+</text>
        <text x="${m + 42}" y="-30" font-size="34" fill="${W}" font-family="Nunito" font-weight="900" text-anchor="middle">−</text>` };
    }
  };

  P.capacitor = {
    name: 'Capacitor',
    big(c) {
      if (c.type === 'ceramic') {
        return { w: 300, h: 520, svg: `<line x1="115" y1="250" x2="115" y2="500" stroke="#b9bec6" stroke-width="8"/><line x1="185" y1="250" x2="185" y2="500" stroke="#b9bec6" stroke-width="8"/>
          <ellipse cx="150" cy="170" rx="120" ry="115" fill="#c8742a"/><ellipse cx="150" cy="170" rx="120" ry="115" fill="url(#gCyl)"/>
          <text x="150" y="188" font-size="54" fill="#3a1d05" text-anchor="middle" font-family="Nunito" font-weight="900">${esc(c.code || '')}</text>`,
          anchors: { body: [150, 80], leg_left: [115, 470], leg_right: [185, 470] } };
      }
      return { w: 300, h: 640, svg: `<line x1="120" y1="380" x2="120" y2="620" stroke="#b9bec6" stroke-width="9"/><line x1="180" y1="380" x2="180" y2="560" stroke="#b9bec6" stroke-width="9"/>
        <rect x="60" y="40" width="180" height="345" rx="18" fill="#1f3f80"/>
        <rect x="190" y="40" width="50" height="345" fill="#c7ccd4"/>
        ${[90, 160, 230, 300].map(y => `<rect x="203" y="${y}" width="24" height="7" fill="#1f3f80"/>`).join('')}
        <rect x="60" y="40" width="180" height="345" rx="18" fill="url(#gCyl)"/>
        <ellipse cx="150" cy="44" rx="88" ry="10" fill="#aeb4bb"/><path d="M120,44 L180,44 M150,36 L150,52" stroke="#6d737a" stroke-width="4"/>
        <text x="120" y="215" font-size="36" fill="#fff" text-anchor="middle" font-family="Nunito" font-weight="800" transform="rotate(-90 120 215)">${esc(c.label || '')}</text>`,
        anchors: { body: [120, 120], stripe: [215, 120], plus_leg: [120, 600], minus_leg: [180, 540] } };
    },
    sym(c, L) {
      const m = L / 2;
      if (c.type === 'ceramic') return { svg: `<g stroke="${W}" stroke-width="5" fill="none"><path d="M0,0 L${m - 12},0 M${m + 12},0 L${L},0 M${m - 12},-40 L${m - 12},40 M${m + 12},-40 L${m + 12},40"/></g>` };
      return { svg: `<g stroke="${W}" stroke-width="5" fill="none"><path d="M0,0 L${m - 12},0 M${m + 20},0 L${L},0 M${m - 12},-40 L${m - 12},40 M${m + 28},-40 Q${m + 8},0 ${m + 28},40"/></g>
        <text x="${m - 36}" y="-32" font-size="32" fill="${W}" font-family="Nunito" font-weight="900" text-anchor="middle">+</text>` };
    }
  };

  P.bulb = {
    name: 'Bulb',
    glass(c, cx, cy) {
      return `${c._on ? `<circle cx="${cx}" cy="${cy}" r="300" fill="url(#gGlow)" class="glow"/>` : ''}
        <path d="M${cx - 55},${cy + 110} C${cx - 60},${cy + 70} ${cx - 120},${cy + 40} ${cx - 120},${cy - 30} A120,120 0 1 1 ${cx + 120},${cy - 30} C${cx + 120},${cy + 40} ${cx + 60},${cy + 70} ${cx + 55},${cy + 110} Z" fill="url(#gGlass)" stroke="#dfe8f5" stroke-opacity=".6" stroke-width="3"/>
        <path d="M${cx - 18},${cy + 110} L${cx - 22},${cy - 10} M${cx + 18},${cy + 110} L${cx + 22},${cy - 10}" stroke="#9aa0a8" stroke-width="4"/>
        <path d="M${cx - 22},${cy - 10} l8,-14 l8,14 l8,-14 l8,14 l8,-14 l8,14" stroke="${c._on ? '#ffd27a' : '#7c6a55'}" stroke-width="5" fill="none"/>
        <rect x="${cx - 56}" y="${cy + 108}" width="112" height="78" rx="6" fill="url(#gSilver)"/>
        ${[120, 140, 160].map(y => `<path d="M${cx - 56},${cy + y} L${cx + 56},${cy + y + 8}" stroke="#6d737a" stroke-width="5"/>`).join('')}
        <path d="M${cx - 30},${cy + 186} L${cx + 30},${cy + 186} L${cx + 12},${cy + 206} L${cx - 12},${cy + 206} Z" fill="#2a2e35"/>
        <circle cx="${cx}" cy="${cy + 210}" r="9" fill="url(#gSilver)"/>`;
    },
    big(c) { return { w: 300, h: 560, svg: this.glass(c, 150, 200), anchors: { glass: [150, 120], filament: [150, 185], base: [150, 340] } }; },
    inline(c, L) {
      const m = L / 2, k = 0.5;
      return { svg: `<path d="M0,0 L${m - 30},0 L${m - 30},-24 M${L},0 L${m + 30},0 L${m + 30},-24" stroke="#b9bec6" stroke-width="6" fill="none"/>
        <rect x="${m - 46}" y="-30" width="92" height="22" rx="5" fill="#3a414c"/>
        <g transform="translate(${m},-28) scale(${k}) translate(0,-215)">${this.glass(c, 0, 0)}</g>`,
        anchors: { glass: [m, -170], body: [m, -150] }, span: [m - 46, m + 46], thick: 230, perp: 1 };
    },
    sym(c, L) {
      const m = L / 2;
      return { svg: `<g stroke="${W}" stroke-width="5" fill="none"><path d="M0,0 L${m - 38},0 M${m + 38},0 L${L},0"/><circle cx="${m}" cy="0" r="38"/><path d="M${m - 27},-27 L${m + 27},27 M${m + 27},-27 L${m - 27},27"/></g>` };
    }
  };

  P.switch = {
    name: 'Switch',
    big(c) {
      const ang = c.closed ? 25 : -25;
      return { w: 360, h: 400, svg: `<rect x="40" y="170" width="280" height="150" rx="20" fill="url(#gCase)"/>
        <rect x="60" y="150" width="240" height="30" rx="10" fill="#4a515c"/>
        <g transform="rotate(${ang} 180 165)"><rect x="166" y="20" width="28" height="150" rx="14" fill="url(#gSilver)"/></g>
        <text x="90" y="268" font-size="30" fill="#9aa0a8" font-family="Nunito" font-weight="800" text-anchor="middle">OFF</text>
        <text x="270" y="268" font-size="30" fill="#9aa0a8" font-family="Nunito" font-weight="800" text-anchor="middle">ON</text>
        <rect x="110" y="320" width="24" height="60" fill="#b9bec6"/><rect x="226" y="320" width="24" height="60" fill="#b9bec6"/>`,
        anchors: { lever: [180, 60], body: [180, 240], terminals: [180, 370] } };
    },
    inline(c, L) { return Object.assign(this.sym(c, L), { anchors: { body: [L / 2, -40] }, span: [L / 2 - 50, L / 2 + 50], thick: 40, schematic: 1 }); },
    sym(c, L) {
      const m = L / 2;
      const lever = c.closed ? `L${m + 50},0` : `L${m + 44},-44`;
      return { svg: `<g stroke="${W}" stroke-width="5" fill="none" stroke-linecap="round"><path d="M0,0 L${m - 50},0 ${lever} M${m + 50},0 L${L},0"/></g>
        <circle cx="${m - 50}" cy="0" r="9" fill="${W}"/><circle cx="${m + 50}" cy="0" r="9" fill="${W}"/>` };
    }
  };


  // ------------------------------------------------------------------ push button (6 mm tactile, 4 legs, normally open)
  // c.pressed: true draws the cap pushed down and the symbol's bar touching both contacts.
  // Side view: the far pair of legs sits behind the near pair. The drawing does not show which legs are paired inside.
  P.button = {
    name: 'Push button',
    big(c) {
      const d = c.pressed ? 16 : 0;
      const leg = (x, back) => `<path d="M${x},330 L${x},360 L${x + (x < 200 ? -14 : 14)},380 L${x + (x < 200 ? -14 : 14)},470" stroke="${back ? '#7c828a' : 'url(#gLeadV)'}" stroke-width="${back ? 12 : 14}" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`;
      const svg = `${leg(118, 1)}${leg(282, 1)}
        <g transform="translate(-14,0)">${leg(118, 0)}</g><g transform="translate(14,0)">${leg(282, 0)}</g>
        <rect x="70" y="250" width="260" height="90" rx="10" fill="#1d2026"/>
        <rect x="70" y="250" width="260" height="90" rx="10" fill="url(#gCyl)"/>
        <rect x="58" y="226" width="284" height="34" rx="6" fill="url(#gSilver)" stroke="#6d737a" stroke-width="2"/>
        <rect x="90" y="236" width="18" height="14" rx="3" fill="#8a9099"/><rect x="292" y="236" width="18" height="14" rx="3" fill="#8a9099"/>
        <rect x="130" y="${150 + d}" width="140" height="${80 - d}" rx="12" fill="#2a2e35"/>
        <rect x="130" y="${150 + d}" width="140" height="${80 - d}" rx="12" fill="url(#gCyl)"/>
        <ellipse cx="200" cy="${152 + d}" rx="70" ry="14" fill="#3e4550"/>
        ${c.pressed ? '' : `<path d="M200,40 L200,118 M178,96 L200,120 L222,96" stroke="#FFD400" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="0"/>`}`;
      return { w: 400, h: 490, svg, anchors: { cap: [200, 160 + d], body: [200, 300], legs: [104, 440], leg_left: [104, 440], leg_right: [296, 440] } };
    },
    inline(c, L) { return Object.assign(this.sym(c, L), { anchors: { body: [L / 2, -60] }, span: [L / 2 - 50, L / 2 + 50], thick: 60, schematic: 1 }); },
    sym(c, L) {
      const m = L / 2, y = c.pressed ? -9 : -36;
      return { svg: `<g stroke="${W}" stroke-width="5" fill="none" stroke-linecap="round"><path d="M0,0 L${m - 50},0 M${m + 50},0 L${L},0"/>
        <path d="M${m - 56},${y} L${m + 56},${y}" stroke-width="6"/><path d="M${m},${y} L${m},${y - 40} M${m - 22},${y - 40} L${m + 22},${y - 40}"/></g>
        <circle cx="${m - 50}" cy="0" r="9" fill="${W}"/><circle cx="${m + 50}" cy="0" r="9" fill="${W}"/>` };
    }
  };

  // ------------------------------------------------------------------ potentiometer (rotary, 3 pins)
  // Pin 1 and pin 3 are the two ends of the resistive track, pin 2 (middle) is the wiper.
  // c.ohms: end-to-end value. c.pos (0..1): wiper position along the track, 0 = at the pin 1 end.
  // c.view: 'inside' draws the cut-away top view (C-shaped track + wiper arm); otherwise the front view with
  // the knob. c.mark: true tints the part of the track between pin 1 and the wiper yellow.
  // In a circuit (inline) it is wired as a variable resistor: pin 1 = left terminal, wiper tied to pin 3 =
  // right terminal, so the solver uses ohms * pos.
  const POT_SWEEP = 135;  // track runs from -135° (pin 1 end) through the top to +135° (pin 3 end)
  const potAng = c => -POT_SWEEP + 2 * POT_SWEEP * Math.max(0, Math.min(1, c.pos ?? 0.5));
  const polar = (cx, cy, r, a) => [cx + r * Math.sin(a * Math.PI / 180), cy - r * Math.cos(a * Math.PI / 180)];
  function arc(cx, cy, r, a0, a1) {
    const [x0, y0] = polar(cx, cy, r, a0), [x1, y1] = polar(cx, cy, r, a1);
    return `M${x0},${y0} A${r},${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1},${y1}`;
  }
  P.potentiometer = {
    name: 'Potentiometer',
    big(c) {
      const pinX = [130, 220, 310], pin = (x, y0) => `<rect x="${x - 8}" y="${y0}" width="16" height="${600 - y0}" rx="6" fill="url(#gLeadV)"/>
        <rect x="${x - 14}" y="${y0}" width="28" height="36" rx="4" fill="url(#gSilver)"/>`;
      if (c.view === 'inside') {
        const cx = 220, cy = 250, r = 140, a = potAng(c);
        const [wx, wy] = polar(cx, cy, r, a), [ex0, ey0] = polar(cx, cy, r, -POT_SWEEP), [ex1, ey1] = polar(cx, cy, r, POT_SWEEP);
        const svg = `${pinX.map(x => pin(x, 440)).join('')}
          <circle cx="${cx}" cy="${cy}" r="205" fill="#1d2026"/><circle cx="${cx}" cy="${cy}" r="205" fill="none" stroke="#4a515c" stroke-width="6"/>
          <circle cx="${cx}" cy="${cy}" r="182" fill="#c8a165"/>
          <path d="${arc(cx, cy, r, -POT_SWEEP, POT_SWEEP)}" stroke="#2a2420" stroke-width="40" fill="none"/>
          ${c.mark ? `<path d="${arc(cx, cy, r, -POT_SWEEP, a)}" stroke="#FFD400" stroke-opacity=".8" stroke-width="40" fill="none"/>` : ''}
          <path d="M${ex0},${ey0} L${ex0 - 6},${ey0 + 30} L${pinX[0]},${440}" stroke="url(#gSilver)" stroke-width="22" fill="none" stroke-linejoin="round"/>
          <path d="M${ex1},${ey1} L${ex1 + 6},${ey1 + 30} L${pinX[2]},${440}" stroke="url(#gSilver)" stroke-width="22" fill="none" stroke-linejoin="round"/>
          <rect x="${cx - 11}" y="${cy}" width="22" height="${440 - cy}" fill="#c3c8cf" stroke="#5d636b" stroke-width="2"/>
          <path d="M${cx},${cy} L${wx},${wy}" stroke="#5d636b" stroke-width="30" stroke-linecap="round"/>
          <path d="M${cx},${cy} L${wx},${wy}" stroke="url(#gSilver)" stroke-width="22" stroke-linecap="round"/>
          <circle cx="${wx}" cy="${wy}" r="16" fill="#e6e9ee" stroke="#5d636b" stroke-width="4"/>
          <circle cx="${cx}" cy="${cy}" r="40" fill="url(#gSilver)" stroke="#5d636b" stroke-width="4"/><circle cx="${cx}" cy="${cy}" r="14" fill="#6d737a"/>`;
        const [tx, ty] = polar(cx, cy, r, a > 0 ? -60 : 60);
        return { w: 440, h: 620, svg, anchors: { track: [tx, ty], wiper: polar(cx, cy, r, a), wiper_arm: polar(cx, cy, r * 0.55, a),
          end_a: [ex0, ey0], end_b: [ex1, ey1], pin1: [pinX[0], 580], pin2: [pinX[1], 580], pin3: [pinX[2], 580], body: [cx, cy] } };
      }
      // front view: square body, round knob with a pointer line, 3 pins in a row at the bottom
      const cx = 220, cy = 250, a = potAng(c);
      const [px, py] = polar(cx, cy, 92, a);
      const ridges = Array.from({ length: 36 }, (_, i) => { const [x0, y0] = polar(cx, cy, 120, i * 10), [x1, y1] = polar(cx, cy, 134, i * 10);
        return `M${x0},${y0} L${x1},${y1}`; }).join(' ');
      const svg = `${pinX.map(x => pin(x, 420)).join('')}
        <rect x="40" y="70" width="360" height="360" rx="34" fill="url(#gCase)"/>
        <rect x="40" y="70" width="360" height="360" rx="34" fill="none" stroke="#4a515c" stroke-width="4"/>
        <circle cx="${cx}" cy="${cy}" r="150" fill="url(#gSilver)" opacity=".85"/>
        <circle cx="${cx}" cy="${cy}" r="136" fill="#1b1e23"/>
        <path d="${ridges}" stroke="#4a515c" stroke-width="5"/>
        <circle cx="${cx}" cy="${cy}" r="116" fill="#2a2e35"/>
        <circle cx="${cx}" cy="${cy}" r="116" fill="url(#gShine)" opacity=".5"/>
        <path d="M${cx},${cy} L${px},${py}" stroke="#f1f1f1" stroke-width="14" stroke-linecap="round"/>
        <circle cx="${cx}" cy="${cy}" r="12" fill="#f1f1f1"/>`;
      // side padding (70 each side) keeps the part a little smaller, so labels under the pins stay above the subtitles
      const pad = 70, sh = ([x, y]) => [x + pad, y];
      return { w: 440 + 2 * pad, h: 620, svg: `<g transform="translate(${pad},0)">${svg}</g>`, anchors: { knob: sh([cx, cy - 120]), body: sh([cx, cy]),
        pin1: sh([pinX[0], 580]), pin2: sh([pinX[1], 580]), pin3: sh([pinX[2], 580]), legs: sh([pinX[1], 560]) } };
    },
    zig(L, y0 = 0) {
      const m = L / 2, w = 120, n = 6, st = w / n;
      let d = `M0,${y0} L${m - w / 2},${y0}`;
      for (let i = 0; i < n; i++) d += ` L${m - w / 2 + st * (i + .5)},${y0 + (i % 2 ? 22 : -22)}`;
      return d + ` L${m + w / 2},${y0} L${L},${y0}`;
    },
    inline(c, L) {
      // wired as a variable resistor: left terminal = one end, wiper tied to the right terminal
      const m = L / 2, w = 120, x = m - w / 2 + w * Math.max(0, Math.min(1, c.pos ?? 1));
      // the far end of the track is left unconnected (open dot); only one end and the wiper are used
      const z = this.zig(L).replace(/ L[-\d.]+,0$/, ` L${m + w / 2 + 18},0`);
      return { svg: `<g stroke="${W}" stroke-width="5" fill="none" stroke-linejoin="round"><path d="${z}"/>
        <path d="M${x},30 L${x},62 L${L - 4},62 L${L - 4},0 L${L},0"/><path d="M${x - 12},44 L${x},26 L${x + 12},44" fill="${W}"/></g>
        <circle cx="${m + w / 2 + 26}" cy="0" r="8" fill="#0A0E14" stroke="${W}" stroke-width="4"/>`,
        anchors: { body: [m, -30] }, span: [m - 60, m + 60], thick: 40, schematic: 1 };
    },
    sym(c, L) {
      // three-terminal symbol: resistor with the wiper arrow pointing at it from below
      const m = L / 2;
      return { svg: `<g stroke="${W}" stroke-width="5" fill="none" stroke-linejoin="round"><path d="${this.zig(L)}"/>
        <path d="M${m},74 L${m},30"/><path d="M${m - 13},46 L${m},27 L${m + 13},46" fill="${W}"/></g>
        <circle cx="${m}" cy="74" r="9" fill="${W}"/>` };
    }
  };

  // ------------------------------------------------------------------ active buzzer (12 mm, 2 legs, polarized)
  // Side view of the common round buzzer: black cylinder, sound hole in the middle of the top, '+' moulded on the top
  // above the positive leg, which is the LONGER leg. c._on (or c.on) draws sound waves. c.reversed swaps the
  // + marking side in the symbol (as plugged in). In a circuit the solver models it as a polarized load drawing its
  // rated current at its rated voltage (c.volts, c.ma), only for on/off; c.vmin/c.vmax = operating range.
  const waves = (cx, cy, rs, a = 48) => rs.map((r, i) => { const [x0, y0] = polar(cx, cy, r, -a), [x1, y1] = polar(cx, cy, r, a);
    return `<path d="M${x0},${y0} A${r},${r} 0 0 1 ${x1},${y1}" stroke="#ffb347" stroke-width="${10 - i * 2}" stroke-linecap="round" fill="none" opacity="${0.95 - i * 0.22}"/>`; }).join('');
  P.buzzer = {
    name: 'Buzzer',
    big(c) {
      const on = c._on ?? c.on, cx = 260, yt = 250, yb = 450, rx = 170, ry = 42;
      const svg = `${on ? `<circle cx="${cx}" cy="${yt}" r="230" fill="url(#gGlow)" class="glow" opacity=".55"/>${waves(cx, yt - 20, [80, 125, 170])}` : ''}
        <rect x="${cx - 52}" y="${yb}" width="18" height="${610 - yb}" rx="6" fill="url(#gLeadV)"/>
        <rect x="${cx + 34}" y="${yb}" width="18" height="${545 - yb}" rx="6" fill="url(#gLeadV)"/>
        <ellipse cx="${cx}" cy="${yb}" rx="${rx}" ry="${ry}" fill="#15181c"/>
        <rect x="${cx - rx}" y="${yt}" width="${2 * rx}" height="${yb - yt}" fill="#1d2026"/>
        <rect x="${cx - rx}" y="${yt}" width="${2 * rx}" height="${yb - yt}" fill="url(#gCyl)"/>
        <ellipse cx="${cx}" cy="${yt}" rx="${rx}" ry="${ry}" fill="#2a2e35" stroke="#4a515c" stroke-width="4"/>
        <ellipse cx="${cx}" cy="${yt}" rx="${rx - 26}" ry="${ry - 7}" fill="none" stroke="#3a414c" stroke-width="3"/>
        <ellipse cx="${cx}" cy="${yt}" rx="24" ry="8" fill="#07090c"/>
        <text x="${cx - 96}" y="${yt + 16}" font-size="46" fill="#c9ced6" text-anchor="middle" font-family="Nunito" font-weight="900">+</text>`;
      return { w: 520, h: 630, svg, anchors: { top: [cx, yt - 10], hole: [cx, yt], plus_mark: [cx - 122, yt + 2], body: [cx, (yt + yb) / 2],
        plus_leg: [cx - 43, 600], minus_leg: [cx + 43, 540], legs: [cx, 530] } };
    },
    inline(c, L) {
      return Object.assign(this.sym(c, L), { anchors: { body: [L / 2, -60] }, span: [L / 2 - 66, L / 2 + 66], thick: 70, perp: 1, schematic: 1 });
    },
    sym(c, L) {
      // buzzer symbol: a dome (half circle) on a flat base, two leads; '+' next to the positive lead
      const m = L / 2, r = 56, on = c._on ?? c.on, px = c.reversed ? m + 34 : m - 34;
      return { svg: `<g stroke="${W}" stroke-width="5" fill="none" stroke-linejoin="round"><path d="M0,0 L${m - 30},0 L${m - 30},-12 M${m + 30},-12 L${m + 30},0 L${L},0"/>
        <path d="M${m - r},-12 L${m + r},-12 A${r},${r} 0 0 0 ${m - r},-12 Z"/></g>
        <text x="${px - 30}" y="38" font-size="34" fill="${W}" font-family="Nunito" font-weight="900" text-anchor="middle">+</text>
        ${on ? waves(m, -12, [86, 116], 40) : ''}` };
    }
  };

  P.multimeter = {
    name: 'Multimeter',
    big(c) {
      const mode = c.mode || 'V';
      const pos = { OFF: -90, 'V~': -40, V: 0, 'Ω': 45, A: 120, mA: 150 };
      const ang = pos[mode] ?? 0;
      const marks = [['OFF', -90], ['V~', -40], ['V⎓', 0], ['Ω', 45], ['A', 120]];
      // display is blank when the dial is OFF
      const reading = mode === 'OFF' ? '' : esc(c._reading || c.reading || '0.00');
      // test probes: handle + finger guard + metal tip, drawn with the tip at (0,0) pointing down, rotated by a (deg)
      const probe = (tx, ty, a, red) => {
        const body = red ? '#c62828' : '#1c1f24', edge = red ? '#7f1717' : '#555b63';
        return `<g transform="translate(${tx} ${ty}) rotate(${a})">
          <path d="M-3,-62 L-3,-8 L0,0 L3,-8 L3,-62 Z" fill="url(#gSilver)" stroke="#6d737a" stroke-width="1.5"/>
          <rect x="-11" y="-74" width="22" height="14" rx="4" fill="${body}" stroke="${edge}" stroke-width="2"/>
          <ellipse cx="0" cy="-78" rx="24" ry="8" fill="${body}" stroke="${edge}" stroke-width="2.5"/>
          <rect x="-15" y="-196" width="30" height="116" rx="12" fill="${body}" stroke="${edge}" stroke-width="2.5"/>
          ${[0, 1, 2, 3].map(i => `<rect x="-15" y="${-176 + i * 16}" width="30" height="5" rx="2" fill="${edge}" opacity=".7"/>`).join('')}
          <rect x="-8" y="-212" width="16" height="18" rx="4" fill="${body}" stroke="${edge}" stroke-width="2"/></g>`;
      };
      const top = (tx, ty, a) => [tx + 212 * Math.sin(a * Math.PI / 180), ty - 212 * Math.cos(a * Math.PI / 180)];
      const wire = (x0, y0, x1, y1, col) => `<path d="M${x0},${y0} C${x0},${y0 + 110} ${x1},${y1 - 120} ${x1},${y1}" stroke="${col}" stroke-width="12" fill="none" stroke-linecap="round"/>` +
        (col === '#1a1a1a' ? `<path d="M${x0},${y0} C${x0},${y0 + 110} ${x1},${y1 - 120} ${x1},${y1}" stroke="#555" stroke-width="3" fill="none"/>` : '');
      // optional c.test = {volts: 1.5, swapped: false}: a cell held between the probe tips (minus left, plus right)
      // or c.test = {ohms: 1000}: a resistor (out of any circuit) held between the probe tips
      const T = c.test, h = T ? 1090 : 960;
      let leads = '', cell = '', anchors;
      if (T && T.ohms) {
        const cy = 1010, xl = 40, xr = 380, tl = [xl + 6, cy], tr = [xr - 6, cy];
        cell = `<line x1="${xl}" y1="${cy}" x2="${xr}" y2="${cy}" stroke="#b9bec6" stroke-width="6" stroke-linecap="round"/>
          <g transform="translate(210,${cy}) scale(0.62)">${resistorBody({ _bands: T._bands || [] })}</g>`;
        const rt = top(...tr, 24), bt = top(...tl, -24);
        leads = wire(210, 580, bt[0], bt[1], '#1a1a1a') + wire(310, 580, rt[0], rt[1], '#c62828') +
          probe(...tl, -24, false) + probe(...tr, 24, true);
        anchors = { red_tip: tr, black_tip: tl, resistor: [210, cy - 30] };
      } else if (T) {
        const cy = 1010, x0 = 110, x1 = 310, tl = [x0 - 8, cy], tr = [x1 + 14, cy];
        cell = `<rect x="${x0}" y="${cy - 32}" width="${x1 - x0}" height="64" rx="10" fill="#2b2f36"/>
          <rect x="${x1 - 52}" y="${cy - 32}" width="52" height="64" rx="10" fill="url(#gGold)"/>
          <rect x="${x0}" y="${cy - 32}" width="${x1 - x0}" height="64" rx="10" fill="url(#gShine)" opacity=".5"/>
          <rect x="${x1}" y="${cy - 13}" width="12" height="26" rx="3" fill="url(#gSilver)"/>
          <rect x="${x0 - 6}" y="${cy - 26}" width="7" height="52" rx="2" fill="url(#gSilver)"/>
          <text x="${x1 - 26}" y="${cy + 12}" font-size="34" fill="#1b1b1b" text-anchor="middle" font-family="Nunito" font-weight="900">+</text>
          <text x="${(x0 + x1 - 52) / 2}" y="${cy + 11}" font-size="30" fill="#fff" text-anchor="middle" font-family="Nunito" font-weight="900">${esc(String(T.volts ?? 1.5))}V</text>`;
        const L = { tip: tl, a: -24 }, R = { tip: tr, a: 24 };
        const red = T.swapped ? L : R, blk = T.swapped ? R : L;
        const rt = top(...red.tip, red.a), bt = top(...blk.tip, blk.a);
        leads = wire(210, 580, bt[0], bt[1], '#1a1a1a') + wire(310, 580, rt[0], rt[1], '#c62828') +
          probe(...blk.tip, blk.a, false) + probe(...red.tip, red.a, true);
        anchors = { red_tip: red.tip, black_tip: blk.tip, cell_plus: [x1 + 6, cy], cell_minus: [x0 - 3, cy], cell: [(x0 + x1) / 2, cy] };
      } else {
        const tb = [120, 950], tr = [300, 950];
        leads = wire(210, 580, 120, 950 - 212, '#1a1a1a') + wire(310, 580, 300, 950 - 212, '#c62828') + probe(...tb, 0, false) + probe(...tr, 0, true);
        anchors = { red_tip: tr, black_tip: tb };
      }
      return { w: 420, h, svg: `<rect x="10" y="10" width="400" height="660" rx="44" fill="#3b414b"/>
        <rect x="34" y="34" width="352" height="612" rx="28" fill="url(#gCase)"/>
        <rect x="64" y="64" width="292" height="128" rx="12" fill="#c5d0bd"/>
        <rect x="64" y="64" width="292" height="128" rx="12" fill="url(#gShine)" opacity=".4"/>
        <text x="336" y="160" font-size="74" fill="#1b211a" text-anchor="end" font-family="Barlow Condensed" font-weight="700" font-style="italic">${reading}</text>
        <circle cx="210" cy="360" r="118" fill="#22272e" stroke="#4a515c" stroke-width="6"/>
        ${marks.map(([t, a]) => { const r = 148, x = 210 + r * Math.sin(a * Math.PI / 180), y = 360 - r * Math.cos(a * Math.PI / 180);
          return `<text x="${x}" y="${y + 10}" font-size="28" fill="${(t === mode || (t === 'V⎓' && mode === 'V')) ? '#FFD400' : '#c9ced6'}" text-anchor="middle" font-family="Nunito" font-weight="800">${t}</text>`; }).join('')}
        <g transform="rotate(${ang} 210 360)"><rect x="196" y="252" width="28" height="216" rx="14" fill="#3e4550"/><path d="M210,256 L210,300" stroke="#FFD400" stroke-width="8" stroke-linecap="round"/></g>
        ${[[110, '10A', '#c62828'], [210, 'COM', '#111'], [310, 'VΩmA', '#c62828']].map(([x, t, col]) => `<circle cx="${x}" cy="580" r="24" fill="#111" stroke="${col === '#111' ? '#555' : col}" stroke-width="7"/><text x="${x}" y="545" font-size="22" fill="#c9ced6" text-anchor="middle" font-family="Nunito" font-weight="800">${t}</text>`).join('')}
        ${cell}${leads}`,
        anchors: Object.assign({ display: [350, 128], dial: [210, 360], dial_v: [210 + 148 * Math.sin(0), 360 - 148], com: [210, 580], v_jack: [310, 580], probes: [210, h - 160] }, anchors) };
    },
    sym(c, L) {
      const m = L / 2, t = { V: 'V', A: 'A', 'Ω': 'Ω' }[c.mode || 'V'] || 'V';
      return { svg: `<g stroke="${W}" stroke-width="5" fill="none"><path d="M0,0 L${m - 40},0 M${m + 40},0 L${L},0"/><circle cx="${m}" cy="0" r="40"/></g>
        <g ${c._vert ? `transform="matrix(0,1,1,0,${m},${-m})"` : ''}><text x="${m}" y="14" font-size="40" fill="${W}" text-anchor="middle" font-family="Nunito" font-weight="900">${t}</text></g>` };
      // in a vertical branch the part is drawn rotated and mirrored (a swap of x and y), so the letter is swapped back to stay upright
    }
  };


  // ------------------------------------------------------------------ breadboard (half size, 30 columns, top view)
  // c.cols (30), c.highlight: [{kind:'strip', col:8, half:'top'|'bottom'}, {kind:'rail', which:'top_plus'|'top_minus'|'bottom_plus'|'bottom_minus'}]
  // c.chip: {col: 14, pins: 8, label: ''}  (a DIP chip straddling the centre gap)
  P.breadboard = {
    name: 'Breadboard', fitW: 900, fitH: 600,
    // hole position from its name: 'a5'..'j30' (terminal strips) or 'tp5','tm5','bp5','bm5' (power rails)
    hole(c, name) {
      const G = this.geo(c), m = /^([a-j])(\d+)$/.exec(name), r = /^(tp|tm|bp|bm)(\d+)$/.exec(name);
      if (m) return [G.X(+m[2] - 1), G.R[m[1]]];
      if (r) return [G.X(+r[2] - 1) + G.p / 2, G.R[{ tp: 'top_plus', tm: 'top_minus', bp: 'bottom_plus', bm: 'bottom_minus' }[r[1]]]];
      return [0, 0];
    },
    geo(c) {
      const n = c.cols || 30, p = 26, x0 = 66;
      const X = i => x0 + i * p;
      const R = { top_plus: 46, top_minus: 72, a: 128, b: 154, c: 180, d: 206, e: 232, f: 300, g: 326, h: 352, i: 378, j: 404, bottom_plus: 460, bottom_minus: 486 };
      return { n, p, x0, X, R, w: X(n - 1) + 52, h: 530 };
    },
    big(c) {
      const G = this.geo(c), { n, p, X, R } = G;
      const hole = (x, y) => `<rect x="${x - 5.5}" y="${y - 5.5}" width="11" height="11" rx="2.5" fill="#3b4048"/><rect x="${x - 5.5}" y="${y - 5.5}" width="11" height="4" rx="2" fill="#23272d"/>`;
      let s = `<rect x="0" y="0" width="${G.w}" height="${G.h}" rx="18" fill="#efece4"/>
        <rect x="0" y="0" width="${G.w}" height="${G.h}" rx="18" fill="none" stroke="#cfcac0" stroke-width="3"/>
        <rect x="8" y="${(R.e + R.f) / 2 - 15}" width="${G.w - 16}" height="30" rx="6" fill="#d6d1c6"/>
        <rect x="8" y="${(R.e + R.f) / 2 - 3}" width="${G.w - 16}" height="6" rx="3" fill="#bfb9ad"/>`;
      // rail stripes (+ red, - blue) and holes in groups of 5
      [['top_plus', -15, '#d23b3b'], ['top_minus', 15, '#2f62c9'], ['bottom_plus', -15, '#d23b3b'], ['bottom_minus', 15, '#2f62c9']].forEach(([k, dy, col]) => {
        s += `<rect x="${X(0) - 8}" y="${R[k] + dy - 2}" width="${X(n - 1) - X(0) + 16}" height="4" rx="2" fill="${col}"/>`;
        const sign = k.endsWith('plus') ? '+' : '−';
        s += `<text x="${X(0) - 34}" y="${R[k] + 9}" font-size="26" font-family="Nunito" font-weight="900" fill="${col}" text-anchor="middle">${sign}</text>`;
        s += `<text x="${X(n - 1) + 30}" y="${R[k] + 9}" font-size="26" font-family="Nunito" font-weight="900" fill="${col}" text-anchor="middle">${sign}</text>`;
        for (let i = 0; i < n; i++) if (i % 6 !== 5) s += hole(X(i) + p / 2, R[k]);
      });
      // terminal area
      'abcdefghij'.split('').forEach(r => {
        s += `<text x="${X(0) - 34}" y="${R[r] + 7}" font-size="18" font-family="Nunito" font-weight="800" fill="#8f897d" text-anchor="middle">${r}</text>`;
        for (let i = 0; i < n; i++) s += hole(X(i), R[r]);
      });
      [1, 5, 10, 15, 20, 25, 30].filter(k => k <= n).forEach(k => {
        s += `<text x="${X(k - 1)}" y="${R.a - 24}" font-size="17" font-family="Nunito" font-weight="800" fill="#8f897d" text-anchor="middle">${k}</text>`;
        s += `<text x="${X(k - 1)}" y="${R.j + 36}" font-size="17" font-family="Nunito" font-weight="800" fill="#8f897d" text-anchor="middle">${k}</text>`;
      });
      // see-through view: the metal strips under the plastic (c.inside). 5-hole strips per column in each half
      // (never across the centre gap) and one long strip per power rail (c.rail_split: rails broken in the middle,
      // as on some long boards).
      // x of the blank rail slot (no hole: i % 6 == 5) nearest the middle of the board
      const railSplitX = () => { let best = 5; for (let i = 5; i < n; i += 6) if (Math.abs(i - (n - 1) / 2) < Math.abs(best - (n - 1) / 2)) best = i; return X(best) + p / 2; };
      if (c.inside) {
        s += `<rect x="0" y="0" width="${G.w}" height="${G.h}" rx="18" fill="#0A0E14" fill-opacity=".55"/>`;
        const strip = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="url(#gSilver)" stroke="#5d636b" stroke-width="1.5"/>`;
        for (let i = 0; i < n; i++) {
          s += strip(X(i) - 8, R.a - 12, 16, R.e - R.a + 24) + strip(X(i) - 8, R.f - 12, 16, R.j - R.f + 24);
        }
        ['top_plus', 'top_minus', 'bottom_plus', 'bottom_minus'].forEach(k => {
          const xa = X(0) - 6, xb = X(n - 1) + p / 2 + 12;
          if (c.rail_split) {
            // the break sits in a blank slot between two groups of 5 rail holes, so every hole keeps metal under it
            const m = railSplitX();
            s += strip(xa, R[k] - 8, m - 10 - xa, 16) + strip(m + 10, R[k] - 8, xb - m - 10, 16);
          } else s += strip(xa, R[k] - 8, xb - xa, 16);
        });
        // the holes stay visible as dark openings over the metal
        'abcdefghij'.split('').forEach(r => { for (let i = 0; i < n; i++) s += `<rect x="${X(i) - 4}" y="${R[r] - 4}" width="8" height="8" rx="2" fill="#1b1e23"/>`; });
        ['top_plus', 'top_minus', 'bottom_plus', 'bottom_minus'].forEach(k => {
          for (let i = 0; i < n; i++) if (i % 6 !== 5) s += `<rect x="${X(i) + p / 2 - 4}" y="${R[k] - 4}" width="8" height="8" rx="2" fill="#1b1e23"/>`;
        });
      }
      // highlights: yellow outline + soft fill
      (c.highlight || []).forEach(h => {
        let x, y, w, hh;
        if (h.kind === 'strip') { x = X(h.col - 1) - 15; w = 30; y = (h.half === 'bottom' ? R.f : R.a) - 15; hh = R.e - R.a + 30; }
        else { x = X(0) - 6; w = X(n - 1) - X(0) + p / 2 + 18; y = R[h.which] - 14; hh = 28; }
        s += `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="12" fill="#FFD400" fill-opacity=".18" stroke="#FFD400" stroke-width="5"/>`;
      });
      // DIP chip across the gap
      if (c.chip) {
        const k = (c.chip.pins || 8) / 2, xa = X(c.chip.col - 1) - 16, xb = X(c.chip.col - 1 + k - 1) + 16;
        for (let i = 0; i < k; i++) {
          const x = X(c.chip.col - 1 + i);
          s += `<rect x="${x - 5}" y="${R.e - 6}" width="10" height="22" rx="2" fill="#c3c8cf"/><rect x="${x - 5}" y="${R.f - 16}" width="10" height="22" rx="2" fill="#c3c8cf"/>`;
        }
        s += `<rect x="${xa}" y="${R.e + 12}" width="${xb - xa}" height="${R.f - R.e - 24}" rx="6" fill="#1b1d21"/>
          <path d="M${xa},${(R.e + R.f) / 2 - 10} a10,10 0 0 1 0,20" fill="#3a3d42"/>
          <circle cx="${xa + 22}" cy="${R.f - 26}" r="5" fill="#3a3d42"/>
          ${c.chip.label ? `<text x="${(xa + xb) / 2 + 6}" y="${(R.e + R.f) / 2 + 7}" font-size="18" font-family="Nunito" font-weight="800" fill="#9aa0a8" text-anchor="middle">${esc(c.chip.label)}</text>` : ''}`;
      }
      // parts plugged into the board (c.battery, c.parts), drawn top view in the usual breadboard-diagram style
      const hp = Pt => this.hole(c, Pt);
      const anchorsExtra = {};
      const pin = ([x, y]) => `<rect x="${x - 4}" y="${y - 4}" width="8" height="8" rx="2" fill="#c3c8cf" stroke="#6d737a" stroke-width="1"/>`;
      const wire = (a, b, col) => {
        const [fill, edge] = { red: ['#d32f2f', '#7f1414'], black: ['#2a2d33', '#8a9099'], blue: ['#2f62c9', '#173375'],
          green: ['#2f9e49', '#155a26'], yellow: ['#f2c21b', '#8a6c00'], white: ['#f1f1f1', '#8a9099'] }[col] || ['#d32f2f', '#7f1414'];
        return `<path d="M${a[0]},${a[1]} L${b[0]},${b[1]}" stroke="${edge}" stroke-width="10" stroke-linecap="round" fill="none"/>
          <path d="M${a[0]},${a[1]} L${b[0]},${b[1]}" stroke="${fill}" stroke-width="7" stroke-linecap="round" fill="none"/>${pin(b)}`;
      };
      const wrap = (it, inner) => it.at != null ? `<g class="a" data-k="fade" data-line="${it.at}" data-d="${it.d ?? 0.1}">${inner}</g>` : `<g>${inner}</g>`;
      if (c.battery) {
        const b = c.battery, P1 = hp(b.plus), P2 = hp(b.minus);
        s += wrap(b, wire([P1[0], -70], P1, 'red') + wire([P2[0], -70], P2, 'black'));
        anchorsExtra.batt_plus = [P1[0], -30]; anchorsExtra.batt_minus = [P2[0], -30];
      }
      (c.parts || []).forEach(it => {
        let g = '';
        if (it.kind === 'wire') {
          const A = hp(it.from), B = hp(it.to);
          g = pin(A) + wire(A, B, it.color || 'red');
          anchorsExtra[it.id] = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
        } else if (it.kind === 'resistor') {
          const A = hp(it.from), B = hp(it.to), mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
          const ang = Math.atan2(B[1] - A[1], B[0] - A[0]) * 180 / Math.PI, k = 64 / 340;
          g = `<line x1="${A[0]}" y1="${A[1]}" x2="${B[0]}" y2="${B[1]}" stroke="#9aa0a8" stroke-width="3.5" stroke-linecap="round"/>${pin(A)}${pin(B)}
            <g transform="translate(${mx},${my}) rotate(${ang}) scale(${k})">${resistorBody(it)}</g>`;
          anchorsExtra[it.id] = [mx, my - 12];
        } else if (it.kind === 'button') {
          // 6 mm tactile button across the centre gap, legs in e/f of columns col and col+2 (top view)
          const pins = [`e${it.col}`, `e${it.col + 2}`, `f${it.col}`, `f${it.col + 2}`].map(hp);
          const cx = (pins[0][0] + pins[1][0]) / 2, cy = (pins[0][1] + pins[2][1]) / 2, hw = 36, hh = 22;
          g = pins.map(([x, y]) => `<path d="M${x},${y} L${x},${y < cy ? cy - hh : cy + hh}" stroke="#b9bec6" stroke-width="6"/>`).join('') +
            `<rect x="${cx - hw}" y="${cy - hh}" width="${2 * hw}" height="${2 * hh}" rx="5" fill="url(#gSilver)" stroke="#5d636b" stroke-width="2"/>
            <rect x="${cx - hw + 5}" y="${cy - hh + 4}" width="${2 * hw - 10}" height="${2 * hh - 8}" rx="4" fill="#1d2026"/>
            <circle cx="${cx}" cy="${cy}" r="${it.pressed ? 13 : 15}" fill="#2a2e35" stroke="#4a515c" stroke-width="3"/>
            <circle cx="${cx - 4}" cy="${cy - 4}" r="${it.pressed ? 3 : 5}" fill="#fff" opacity=".14"/>` + pins.map(pin).join('');
          anchorsExtra[it.id] = [cx, cy - hh];
        } else if (it.kind === 'led') {
          // dome stands up from the board (towards the top of the picture), legs run down into their holes;
          // the anode (long) leg has a small bend, the flat edge of the rim is on the cathode side
          const A = hp(it.anode), K = hp(it.cathode), k = 0.34, flip = A[0] > K[0];
          const x0 = (A[0] + K[0]) / 2, base = Math.min(A[1], K[1]) - 24;
          const sh = ledShape(it, 0, 322);
          const la = flip ? x0 + 10 : x0 - 10, lk = flip ? x0 - 10 : x0 + 10;
          g = `<path d="M${la},${base} L${la},${base + 6} L${(la + A[0]) / 2 + (flip ? 5 : -5)},${(base + A[1]) / 2 + 2} L${A[0]},${A[1]}" stroke="#9aa0a8" stroke-width="3.5" fill="none" stroke-linejoin="round"/>
            <path d="M${lk},${base} L${K[0]},${K[1]}" stroke="#9aa0a8" stroke-width="3.5" fill="none"/>
            ${pin(A)}${pin(K)}
            <g transform="translate(${x0},${base}) scale(${flip ? -k : k},${k}) translate(0,-322)">${sh.svg}</g>`;
          anchorsExtra[it.id] = [x0, base - 50]; anchorsExtra[it.id + '_dome'] = [x0, base - 70];
          anchorsExtra[it.id + '_anode'] = [(la + A[0]) / 2, (base + A[1]) / 2]; anchorsExtra[it.id + '_cathode'] = [(lk + K[0]) / 2, (base + K[1]) / 2];
        }
        s += wrap(it, g);
      });
      const hl = c.highlight || [];
      const sc = (hl.find(h => h.kind === 'strip') || { col: 8 }).col;
      const anchors = {
        strip_top: [X(sc - 1), R.a - 16], strip_bottom: [X(sc - 1), R.j + 16],
        top_plus: [X(Math.floor(n * .45)) + p / 2, R.top_plus], top_minus: [X(Math.floor(n * .8)) + p / 2, R.top_minus],
        bottom_plus: [X(Math.floor(n * .45)) + p / 2, R.bottom_plus], bottom_minus: [X(Math.floor(n * .8)) + p / 2, R.bottom_minus],
        gap: [X(Math.floor(n * .75)), (R.e + R.f) / 2], hole: [X(3), R.c], holes: [X(3) + p / 2, R.c],
        chip: c.chip ? [X(c.chip.col - 1 + (c.chip.pins || 8) / 4), (R.e + R.f) / 2] : [X(15), (R.e + R.f) / 2],
        strip: [X(sc - 1), R.a - 12], rail_split: [railSplitX(), R.top_plus - 10],
        metal: [X(4), R.a - 12]
      };
      Object.assign(anchors, anchorsExtra);
      // c.view: {cols:[first,last], half:'top'} crops and enlarges one part of the board (a close-up)
      if (c.view) {
        const [c0, c1] = c.view.cols || [1, n];
        const vx = c0 <= 1 ? -6 : X(c0 - 1) - 40, vx1 = c1 >= n ? G.w + 6 : X(c1 - 1) + 40;
        const vy = c.battery ? -60 : -6, vy1 = c.view.half === 'top' ? (R.e + R.f) / 2 : G.h + 6;
        const vw = vx1 - vx, vh = vy1 - vy, z = Math.min(900 / vw, 520 / vh);
        const out = {}, cid = id('bbv');
        Object.entries(anchors).forEach(([k, [x, y]]) => out[k] = [(x - vx) * z, (y - vy) * z]);
        return { w: vw * z, h: vh * z, anchors: out,
          svg: `<clipPath id="${cid}"><rect x="0" y="0" width="${vw * z}" height="${vh * z}" rx="14"/></clipPath>
            <g clip-path="url(#${cid})"><g transform="scale(${z}) translate(${-vx},${-vy})">${s}</g></g>` };
      }
      return { w: G.w, h: G.h, svg: s, anchors };
    }
  };

  // ------------------------------------------------------------------ breadboard clip (cross-section of one 5-hole strip)
  // Side view cut through one terminal strip: plastic top with 5 holes, under each hole a pair of springy metal
  // fingers rising from one shared metal strip, sticky foam backing underneath. c.lead: index 0-4 of the hole
  // that has a component leg pushed in (fingers spread and press on it), or null.
  P.bb_clip = {
    name: 'Breadboard clip', fitW: 900, fitH: 560,
    big(c) {
      const w = 900, h = 560, p = 160, x0 = 130, X = i => x0 + i * p;
      const topY = 90, plasticB = 190, baseY = 400, foamY = 440;
      let s = `<rect x="20" y="${topY}" width="${w - 40}" height="${foamY - topY}" rx="16" fill="#efece4" stroke="#cfcac0" stroke-width="3"/>
        <rect x="40" y="${plasticB}" width="${w - 80}" height="${baseY - plasticB + 26}" rx="10" fill="#d6d1c6"/>
        <rect x="20" y="${foamY}" width="${w - 40}" height="40" rx="8" fill="#e9d98a" stroke="#b9a95a" stroke-width="2"/>
        <rect x="20" y="${foamY + 40}" width="${w - 40}" height="14" rx="5" fill="#f5edc4"/>`;
      // the one shared metal strip
      s += `<rect x="${X(0) - 60}" y="${baseY}" width="${X(4) - X(0) + 120}" height="26" rx="6" fill="url(#gSilver)" stroke="#5d636b" stroke-width="2"/>`;
      for (let i = 0; i < 5; i++) {
        const x = X(i), has = c.lead === i, sp = has ? 20 : 9;
        // hole opening in the plastic top
        s += `<rect x="${x - 24}" y="${topY - 2}" width="48" height="${plasticB - topY + 4}" fill="#d6d1c6"/>
          <path d="M${x - 34},${topY} L${x - 24},${topY + 18} L${x + 24},${topY + 18} L${x + 34},${topY}" fill="#c6c0b4"/>`;
        // two spring fingers: rise from the strip, bow outwards, then lean in to touch at the contact point
        const cy = 250;
        const finger = d => `<path d="M${x + d * 34},${baseY + 2} C${x + d * 54},${330} ${x + d * 44},${290} ${x + d * sp},${cy} L${x + d * (sp + 16)},${215}"
          fill="none" stroke="#5d636b" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M${x + d * 34},${baseY + 2} C${x + d * 54},${330} ${x + d * 44},${290} ${x + d * sp},${cy} L${x + d * (sp + 16)},${215}"
          fill="none" stroke="url(#gSilver)" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>`;
        s += finger(-1) + finger(1);
        if (has) {
          // component leg pushed down between the fingers
          s += `<rect x="${x - 10}" y="0" width="20" height="${300}" rx="6" fill="url(#gLeadV)" stroke="#6d737a" stroke-width="1.5"/>
            <circle cx="${x - 13}" cy="${cy}" r="7" fill="#FFD400"/><circle cx="${x + 13}" cy="${cy}" r="7" fill="#FFD400"/>`;
        }
      }
      const L = c.lead == null ? 2 : c.lead;
      return { w, h, svg: s, anchors: {
        hole: [X(c.lead == null ? 3 : (L + 2) % 5), topY], lead: [X(L), 40], clip: [X((L + 1) % 5) + 14, 228], contact: [X(L) + 13, 250],
        strip: [X(4) - 40, baseY + 26], foam: [X(1), foamY + 54], plastic: [X(3), topY]
      } };
    }
  };

  // ------------------------------------------------------------------ microcontroller (DIP chip, top view)
  // Generic through-hole microcontroller in a DIP (dual in-line) package, seen from the top, no markings or brand.
  // c.pins = total pin count (even, default 28; 2.54 mm pitch drawn as 50 px). The half-moon notch is at the left end
  // and the pin 1 dot sits next to pin 1, which is the bottom-left pin when the notch is on the left; pins are
  // numbered counter-clockwise from the top (1..n/2 along the bottom left to right, then back along the top).
  // No schematic symbol: a microcontroller has no single standard symbol (it is drawn as a box with named pins).
  P.microcontroller = {
    name: 'Microcontroller',
    big(c) {
      const n = Math.max(8, Math.round((c.pins || 28) / 2) * 2), per = n / 2, p = 50;
      const bw = per * p + 40, bh = 220, x0 = 40, y0 = 90, w = bw + 2 * x0, h = y0 * 2 + bh;
      const px = i => x0 + 20 + p / 2 + i * p;  // i = 0..per-1, left to right
      const leg = (x, top) => {
        const yb = top ? y0 : y0 + bh, d = top ? -1 : 1;
        // shoulder (wide part next to the body) then the narrower tip that goes into the board
        return `<path d="M${x - 13},${yb} L${x + 13},${yb} L${x + 13},${yb + d * 26} L${x + 7},${yb + d * 34} L${x + 7},${yb + d * 70}
          L${x - 7},${yb + d * 70} L${x - 7},${yb + d * 34} L${x - 13},${yb + d * 26} Z" fill="url(#gSilver)" stroke="#5d636b" stroke-width="2.5" stroke-linejoin="round"/>`;
      };
      let legs = '';
      for (let i = 0; i < per; i++) legs += leg(px(i), true) + leg(px(i), false);
      const cy = y0 + bh / 2;
      const svg = `${legs}
        <rect x="${x0}" y="${y0}" width="${bw}" height="${bh}" rx="12" fill="#1b1e23"/>
        <rect x="${x0}" y="${y0}" width="${bw}" height="${bh}" rx="12" fill="url(#gShine)" opacity=".35"/>
        <rect x="${x0 + 10}" y="${y0 + 10}" width="${bw - 20}" height="${bh - 20}" rx="8" fill="none" stroke="#2f343c" stroke-width="3"/>
        <rect x="${x0}" y="${y0}" width="${bw}" height="${bh}" rx="12" fill="none" stroke="#4a515c" stroke-width="4"/>
        <path d="M${x0 - 2},${cy - 34} A34,34 0 0 1 ${x0 - 2},${cy + 34} Z" fill="#0d0f12" stroke="#4a515c" stroke-width="3"/>
        <circle cx="${px(0)}" cy="${y0 + bh - 42}" r="15" fill="#0d0f12" stroke="#3a414c" stroke-width="3"/>`;
      return { w, h, svg, anchors: {
        body: [w / 2, cy], notch: [x0 + 10, cy], pin1_dot: [px(0), y0 + bh - 42],
        pin1: [px(0), h - 25], pins_top: [px(Math.floor(per / 2)), 25], pins_bottom: [px(Math.floor(per / 2)), h - 25],
        legs: [px(per - 2), h - 25] } };
    }
  };

  // ------------------------------------------------------------------ Arduino Uno (R3 layout, top view, no logo or text)
  // Drawn from the Uno R3 board outline (68.58 x 53.34 mm) in millimetres, then turned upright (portrait, USB end at the top)
  // so it fits the vertical video. Landscape reference (USB on the left): digital header (SCL..8 and 7..0) along the top
  // edge, power header (NC, IOREF, RESET, 3.3V, 5V, GND, GND, VIN) and analog header (A0..A5) along the bottom edge,
  // USB-B port top-left, DC barrel jack bottom-left, reset button in the top-left corner, the 28-pin DIP ATmega328P in its
  // socket bottom-right with the notch towards the right edge, 6-pin ICSP header on the right edge.
  // After turning: USB + jack at the top, digital pins down the right side, power + analog pins down the left side.
  P.arduino_uno = {
    name: 'Arduino Uno', fitW: 400, fitH: 600,
    big(c) {
      const k = 14, ox = 7.2, oy = 1.2;                    // px per mm, landscape offset (room for the USB overhang)
      const X = x => (x + ox) * k, Y = y => (y + oy) * k, Lw = 77 * k, Lh = 55.8 * k;
      const r = (x, y, w, h, a) => `x="${X(x)}" y="${Y(y)}" width="${w * k}" height="${h * k}"${a != null ? ` rx="${a * k}"` : ''}`;
      const outline = [[0, 0], [64.52, 0], [66.04, 1.52], [66.04, 13.72], [68.58, 16.26], [68.58, 50.8], [66.04, 53.34], [0, 53.34]];
      let s = `<path d="M${outline.map(([x, y]) => `${X(x)},${Y(y)}`).join(' L')} Z" fill="#0f7f8c" stroke="#0a5a63" stroke-width="5" stroke-linejoin="round"/>
        <path d="M${outline.map(([x, y]) => `${X(x)},${Y(y)}`).join(' L')} Z" fill="url(#gShine)" opacity=".18"/>`;
      // mounting holes
      [[13.97, 50.8], [15.24, 2.54], [66.04, 45.72], [66.04, 17.78]].forEach(([x, y]) => {
        s += `<circle cx="${X(x)}" cy="${Y(y)}" r="${2.6 * k}" fill="#c9ced6" stroke="#8a9099" stroke-width="2"/><circle cx="${X(x)}" cy="${Y(y)}" r="${1.6 * k}" fill="#0A0E14"/>`; });
      // female headers (black strips with square holes), 2.54 mm pitch
      const header = (x0, n, y) => { let h = `<rect ${r(x0 - 1.27, y - 1.27, n * 2.54, 2.54, .3)} fill="#16191e" stroke="#30353d" stroke-width="2"/>`;
        for (let i = 0; i < n; i++) h += `<rect ${r(x0 + i * 2.54 - .55, y - .55, 1.1, 1.1)} fill="#050608" stroke="#4a515c" stroke-width="1.5"/>`; return h; };
      s += header(18.8, 10, 2.54) + header(45.72, 8, 2.54) + header(27.94, 8, 50.8) + header(50.8, 6, 50.8);
      // male 2x3 ICSP headers
      const icsp = (pts) => { const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
        let h = `<rect ${r(Math.min(...xs) - 1.27, Math.min(...ys) - 1.27, Math.max(...xs) - Math.min(...xs) + 2.54, Math.max(...ys) - Math.min(...ys) + 2.54, .2)} fill="#16191e"/>`;
        pts.forEach(([x, y]) => h += `<rect ${r(x - .32, y - .32, .64, .64)} fill="#e8c96a" stroke="#9c8030" stroke-width="1.5"/>`); return h; };
      const g2 = []; for (const x of [64.0, 66.54]) for (const y of [24.1, 26.64, 29.18]) g2.push([x, y]); s += icsp(g2);
      const g1 = []; for (const x of [18.0, 20.54, 23.08]) for (const y of [5.3, 7.84]) g1.push([x, y]); s += icsp(g1);
      // USB-B port (metal shell overhanging the left edge) and DC barrel jack (black)
      s += `<rect ${r(-6.35, 9.3, 16.3, 12, .4)} fill="url(#gSilver)" stroke="#5d636b" stroke-width="3"/>
        <rect ${r(-6.35, 9.3, 1.6, 12)} fill="#8a9099"/><line x1="${X(-2)}" y1="${Y(9.6)}" x2="${X(-2)}" y2="${Y(21)}" stroke="#7a8089" stroke-width="2"/>
        <rect ${r(-1.9, 41.3, 14.2, 9, .6)} fill="#1b1e23" stroke="#3a414c" stroke-width="3"/>
        <rect ${r(-1.9, 41.3, 2.2, 9, .3)} fill="#2a2e35"/>
        ${[3, 5.5, 8, 10.5].map(x => `<line x1="${X(x)}" y1="${Y(42)}" x2="${X(x)}" y2="${Y(49.6)}" stroke="#2a2e35" stroke-width="3"/>`).join('')}`;
      // voltage regulator and two electrolytic capacitors (top view) beside the jack
      s += `<rect ${r(14.2, 35.5, 6.5, 3.6, .2)} fill="#1b1e23"/><rect ${r(15.2, 33.6, 4.5, 2, .1)} fill="url(#gSilver)"/>
        ${[[18.4, 45.2], [24.6, 45.2]].map(([x, y]) => `<circle cx="${X(x)}" cy="${Y(y)}" r="${3 * k}" fill="url(#gSilver)" stroke="#5d636b" stroke-width="2.5"/>
          <path d="M${X(x) - 3 * k},${Y(y)} A${3 * k},${3 * k} 0 0 1 ${X(x)},${Y(y) - 3 * k} L${X(x)},${Y(y)} Z" fill="#2a2e35" opacity=".85"/>`).join('')}`;
      // reset button, USB interface chip, small SMD LEDs (L, TX, RX, ON)
      s += `<rect ${r(2.6, 1.6, 6, 6, .4)} fill="url(#gSilver)" stroke="#5d636b" stroke-width="2.5"/><circle cx="${X(5.6)}" cy="${Y(4.6)}" r="${1.8 * k}" fill="#1b1e23" stroke="#3a414c" stroke-width="2"/>
        <rect ${r(15, 11.5, 5, 5, .3)} fill="#1b1e23" stroke="#3a414c" stroke-width="2"/>
        ${[[27.5, 8.4, '#ffb000'], [27.5, 11.2, '#ffb000'], [27.5, 13.2, '#ffb000'], [60.5, 13.2, '#3ddc68']].map(([x, y, f]) =>
          `<rect ${r(x - .9, y - .45, 1.8, .9, .15)} fill="${f}" opacity=".9" stroke="#0b3c42" stroke-width="1"/>`).join('')}`;
      // 28-pin DIP microcontroller in its socket, notch towards the right edge
      const cx0 = 28.6, cx1 = 64.2, cyt = 37.1, cyb = 44.5;
      s += `<rect ${r(cx0 - .8, cyt - 2.1, cx1 - cx0 + 1.6, cyb - cyt + 4.2, .4)} fill="#2a2e35" stroke="#3a414c" stroke-width="2"/>`;
      for (let i = 0; i < 14; i++) { const x = cx0 + 1.27 + i * 2.54;
        s += `<rect ${r(x - .5, cyt - 1.5, 1, 1.5)} fill="url(#gSilver)"/><rect ${r(x - .5, cyb, 1, 1.5)} fill="url(#gSilver)"/>`; }
      s += `<rect ${r(cx0, cyt, cx1 - cx0, cyb - cyt, .5)} fill="#1b1e23" stroke="#4a515c" stroke-width="3"/>
        <rect ${r(cx0, cyt, cx1 - cx0, cyb - cyt, .5)} fill="url(#gShine)" opacity=".3"/>
        <path d="M${X(cx1) + 2},${Y(40.8) - 1.3 * k} A${1.3 * k},${1.3 * k} 0 0 0 ${X(cx1) + 2},${Y(40.8) + 1.3 * k} Z" fill="#0d0f12" stroke="#4a515c" stroke-width="2"/>`;
      // c.l_on: the built-in "L" LED (pin 13) is lit: warm glow around it
      if (c.l_on) s += `<circle cx="${X(27.5)}" cy="${Y(8.4)}" r="${7 * k}" fill="url(#gGlow)"/>
        <rect ${r(27.5 - .9, 8.4 - .45, 1.8, .9, .15)} fill="#ffe08a" stroke="#ffb000" stroke-width="1.5"/>`;
      // turn upright: landscape (x, y) -> portrait (Lh - y, x)
      const svg = `<g transform="translate(${Lh},0) rotate(90)">${s}</g>`;
      const A = (x, y) => [Lh - Y(y), X(x)];
      return { w: Lh, h: Lw, svg, anchors: {
        body: A(34, 27), usb: A(-3, 15.3), power_jack: A(4, 45.8), chip: A(46.4, 40.8), digital_pins: A(41, 1.3), analog_pins: A(57.1, 52),
        power_pins: A(36.8, 52), reset: A(5.6, 4.6), icsp: A(65.3, 26.6), led_l: A(27.5, 8.4), led_on: A(60.5, 13.2) } };
    }
  };

  // ------------------------------------------------------------------ code editor (generic IDE window, no logo or brand)
  // c.code: the sketch as one string, lines split on "\n" (shown exactly as typed, monospace, simple colouring)
  // c.hl: optional list of 0-based line numbers to mark with a soft yellow bar
  // Toolbar: round Verify (check mark) and Upload (arrow) buttons, like the Arduino IDE toolbar.
  P.code_editor = {
    name: 'Code editor', fitW: 860, fitH: 700,
    big(c) {
      const lines = String(c.code || '').split('\n'), fs = 34, lh = 58, cw = fs * 0.602;
      const maxLen = Math.max(24, ...lines.map(l => l.length));
      const gut = 84, padX = 26, top = 168, w = Math.max(760, gut + padX * 2 + maxLen * cw), h = top + lines.length * lh + 40;
      const hl = new Set(c.hl || []);
      const KW = /\b(void|int|if|else|for|while|return)\b/g, CONST = /\b(HIGH|LOW|OUTPUT|INPUT_PULLUP|INPUT|LED_BUILTIN)\b/g;
      const colour = l => {
        const ci = l.indexOf('//');
        const code = ci >= 0 ? l.slice(0, ci) : l, cm = ci >= 0 ? l.slice(ci) : '';
        let t = esc(code).replace(KW, '<tspan fill="#7fb6e0">$1</tspan>').replace(CONST, '<tspan fill="#f2a65a">$1</tspan>')
          .replace(/\b(setup|loop|pinMode|digitalWrite|digitalRead|analogWrite|analogRead|delay)\b/g, '<tspan fill="#FFD400">$1</tspan>');
        return t + (cm ? `<tspan fill="#6b7686">${esc(cm)}</tspan>` : '');
      };
      let s = `<rect x="0" y="0" width="${w}" height="${h}" rx="26" fill="#121821" stroke="#2c3646" stroke-width="4"/>
        <path d="M26,0 H${w - 26} A26,26 0 0 1 ${w},26 V64 H0 V26 A26,26 0 0 1 26,0 Z" fill="#1c2430"/>
        ${[34, 70, 106].map(x => `<circle cx="${x}" cy="32" r="11" fill="#3a4557"/>`).join('')}
        <rect x="0" y="64" width="${w}" height="76" fill="#17202b"/>
        <line x1="0" y1="140" x2="${w}" y2="140" stroke="#2c3646" stroke-width="3"/>
        <circle cx="54" cy="102" r="26" fill="#0f7f8c" stroke="#0a5a63" stroke-width="3"/>
        <path d="M42,102 L51,112 L67,92" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="120" cy="102" r="26" fill="#0f7f8c" stroke="#0a5a63" stroke-width="3"/>
        <path d="M106,102 H132 M122,91 L133,102 L122,113" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M2,140 H${gut - 10} V${h - 2} H26 A24,24 0 0 1 2,${h - 26} Z" fill="#0f141c"/>`;
      lines.forEach((l, i) => {
        const y = top + i * lh;
        if (hl.has(i)) s += `<rect x="${gut - 4}" y="${y - 4}" width="${w - gut - 14}" height="${lh}" rx="10" fill="#FFD400" fill-opacity=".14" stroke="#FFD400" stroke-opacity=".55" stroke-width="2"/>`;
        s += `<text x="${gut - 26}" y="${y + lh * 0.68}" text-anchor="end" font-family="DejaVu Sans Mono, Menlo, Consolas, monospace" font-size="26" fill="#4a5568">${i + 1}</text>
          <text x="${gut + padX - 10}" y="${y + lh * 0.68}" font-family="DejaVu Sans Mono, Menlo, Consolas, monospace" font-size="${fs}" fill="#e8edf3" xml:space="preserve">${colour(l)}</text>`;
      });
      const find = re => { const i = lines.findIndex(l => re.test(l)); return i < 0 ? 0 : i; };
      const ly = i => top + i * lh + lh / 2;
      return { w, h, svg: s, anchors: {
        body: [w / 2, h / 2], verify: [54, 102], upload: [120, 102],
        setup: [gut + 200, ly(find(/setup\s*\(/))], loop: [gut + 200, ly(find(/loop\s*\(/))],
        line0: [w - 40, ly(0)], line1: [w - 40, ly(1)], line2: [w - 40, ly(2)], line3: [w - 40, ly(3)], line4: [w - 40, ly(4)] } };
    }
  };

  // ------------------------------------------------------------------ PWM waveform (generic oscilloscope-style screen, no brand)
  // c.duty: percent of each period the pin is HIGH (0..100). c.periods: cycles shown (default 4).
  // c.vmax: the HIGH voltage (default 5). Draws an ideal rectangular wave between 0 V and vmax, the HIGH part in yellow,
  // a dashed line at the average level (duty x vmax) when c.avg is true, and "<duty>% ON" at the top.
  P.pwm_wave = {
    name: 'PWM signal', fitW: 900, fitH: 560,
    big(c) {
      const w = 900, h = 560, x0 = 120, x1 = 860, yHi = 150, yLo = 450;
      const duty = Math.max(0, Math.min(100, Number(c.duty ?? 50))), n = c.periods || 4, vmax = c.vmax ?? 5;
      const per = (x1 - x0) / n, on = per * duty / 100;
      let s = `<rect x="0" y="0" width="${w}" height="${h}" rx="30" fill="#0f1520" stroke="#2c3646" stroke-width="4"/>`;
      for (let i = 0; i <= n * 2; i++) { const x = x0 + i * per / 2; s += `<line x1="${x}" y1="110" x2="${x}" y2="490" stroke="#9fb3c8" stroke-opacity=".08" stroke-width="2"/>`; }
      for (let y = 150; y <= 450; y += 75) s += `<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="#9fb3c8" stroke-opacity=".08" stroke-width="2"/>`;
      s += `<line x1="${x0}" y1="${yLo}" x2="${x1}" y2="${yLo}" stroke="#4a5568" stroke-width="3"/>
        <line x1="${x0}" y1="110" x2="${x0}" y2="${yLo}" stroke="#4a5568" stroke-width="3"/>
        <text x="${x0 - 18}" y="${yHi + 12}" text-anchor="end" font-family="Nunito" font-weight="800" font-size="34" fill="#e8edf3">${vmax} V</text>
        <text x="${x0 - 18}" y="${yLo + 12}" text-anchor="end" font-family="Nunito" font-weight="800" font-size="34" fill="#e8edf3">0 V</text>`;
      // the wave: HIGH segments filled softly, outline in yellow
      let d = `M${x0},${duty >= 100 ? yHi : yLo}`;
      for (let i = 0; i < n; i++) {
        const a = x0 + i * per;
        if (duty > 0 && duty < 100) { d += ` L${a},${yLo} L${a},${yHi} L${a + on},${yHi} L${a + on},${yLo}`;
          s += `<rect x="${a}" y="${yHi}" width="${on}" height="${yLo - yHi}" fill="#FFD400" fill-opacity=".10"/>`; }
      }
      d += ` L${x1},${duty >= 100 ? yHi : yLo}`;
      if (duty >= 100) s += `<rect x="${x0}" y="${yHi}" width="${x1 - x0}" height="${yLo - yHi}" fill="#FFD400" fill-opacity=".10"/>`;
      s += `<path d="${d}" fill="none" stroke="#FFD400" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"/>`;
      if (c.avg) { const ya = yLo - (yLo - yHi) * duty / 100;
        s += `<line x1="${x0}" y1="${ya}" x2="${x1}" y2="${ya}" stroke="#ffffff" stroke-width="4" stroke-dasharray="18 14" opacity=".8"/>`; }
      s += `<text x="${(x0 + x1) / 2}" y="78" text-anchor="middle" font-family="Nunito" font-weight="900" font-size="44" fill="#FFD400">${duty}% ON</text>`;
      return { w, h, svg: s, anchors: { body: [w / 2, h / 2], high: [x0 + on / 2, yHi], low: [x0 + on + (per - on) / 2, yLo],
        period: [x0 + per, yLo], avg: [x1 - 60, yLo - (yLo - yHi) * duty / 100], top: [w / 2, 40] } };
    }
  };

  // ------------------------------------------------------------------ RFID card (13.56 MHz passive card, ISO ID-1 size, no brand or text)
  // ISO/IEC 7810 ID-1 outline 85.6 x 53.98 mm, corner radius 3.18 mm, drawn at 6 px/mm (514 x 324).
  // A passive card has no battery: inside are only a small chip (IC) and its antenna, a flat coil of a few turns
  // running around the edge of the card. c.xray: the white plastic is drawn see-through so the coil and chip show.
  // c.powered: the chip has power from a reader's field (warm glow on the chip, coil drawn in yellow).
  // No schematic symbol (an RFID card has no standard symbol).
  function rfidCard(c, x0, y0) {
    const k = 6, w = 85.6 * k, h = 53.98 * k, r = 3.18 * k, xr = !!c.xray, pw = !!c.powered;
    let s = `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="${r}" fill="${xr ? '#e9eef5' : '#f4f6f9'}" fill-opacity="${xr ? .16 : 1}"
        stroke="${xr ? '#9fb3c8' : '#c9d2dd'}" stroke-width="4"/>`;
    if (!xr) s += `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="${r}" fill="url(#gShine)" opacity=".5"/>
        <rect x="${x0 + 30}" y="${y0 + 32}" width="${w - 60}" height="16" rx="8" fill="#d9e0e8"/>`;
    // antenna: 4 rectangular turns near the edge, plus the bridge over the turns back to the chip
    const col = pw ? '#FFD400' : '#c98a3a', op = xr ? 1 : 0;
    if (xr) {
      for (let i = 0; i < 4; i++) { const m = 22 + i * 11;
        s += `<rect x="${x0 + m}" y="${y0 + m}" width="${w - 2 * m}" height="${h - 2 * m}" rx="${Math.max(6, r - i * 3)}" fill="none" stroke="${col}" stroke-width="5" opacity="${op}"/>`; }
      const cx = x0 + w - 120, cy = y0 + h / 2;
      s += `<path d="M${x0 + w - 22},${cy - 18} L${cx + 22},${cy - 18} M${x0 + w - 55},${cy + 18} L${cx + 22},${cy + 18}" stroke="${col}" stroke-width="5" fill="none"/>`;
      if (pw) s += `<circle cx="${cx}" cy="${cy}" r="90" fill="url(#gGlow)"/>`;
      s += `<rect x="${cx - 24}" y="${cy - 24}" width="48" height="48" rx="5" fill="#1b1e23" stroke="${pw ? '#ffb347' : '#4a515c'}" stroke-width="3"/>
        <rect x="${cx - 24}" y="${cy - 24}" width="48" height="48" rx="5" fill="url(#gShine)" opacity=".35"/>`;
    }
    return { svg: s, w, h, chip: [x0 + w - 120, y0 + h / 2], coil: [x0 + 22, y0 + h / 2], edge: [x0 + w / 2, y0 + 22] };
  }
  P.rfid_card = {
    name: 'RFID card', fitW: 820, fitH: 560,
    big(c) {
      const pad = 20, k = rfidCard(c, pad, pad);
      return { w: k.w + 2 * pad, h: k.h + 2 * pad, svg: k.svg, anchors: { body: [pad + k.w / 2, pad + k.h / 2], chip: k.chip,
        antenna: k.coil, coil: k.coil, top: k.edge } };
    }
  };

  // ------------------------------------------------------------------ RFID reader module (RC522-style board, top view, no text or brand)
  // Common hobby board for the MFRC522 13.56 MHz reader IC, about 40 x 60 mm: most of the board is the PCB antenna
  // (a rectangular copper loop of a few turns), with the 32-pin reader chip, its crystal and a few small parts below it
  // and a row of 8 header pins along the bottom edge. Drawn at 9 px/mm.
  // c.field: yellow arcs above the antenna (the reader's radio field). c.card: an RFID card held in that field above
  // the board (c.card_powered: its chip has power). No schematic symbol.
  P.rfid_reader = {
    name: 'RFID reader', fitW: 620, fitH: 760,
    big(c) {
      const k = 9, bw = 40 * k, bh = 60 * k, W2 = 600;
      const top = c.card ? 470 : (c.field ? 220 : 20), bx = (W2 - bw) / 2, by = top;
      let s = '';
      // board
      s += `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="14" fill="#1f5fb8" stroke="#163f7a" stroke-width="5"/>
        <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="14" fill="url(#gShine)" opacity=".22"/>`;
      // mounting holes
      [[bx + 30, by + 30], [bx + bw - 30, by + 30], [bx + 30, by + bh - 120], [bx + bw - 30, by + bh - 120]].forEach(([x, y]) =>
        s += `<circle cx="${x}" cy="${y}" r="16" fill="#c9ced6" stroke="#8a9099" stroke-width="2"/><circle cx="${x}" cy="${y}" r="10" fill="#0A0E14"/>`);
      // PCB antenna: 3 copper turns
      const ax = bx + 60, ay = by + 26, aw = bw - 120, ah = 262;
      for (let i = 0; i < 3; i++) { const m = i * 14;
        s += `<rect x="${ax + m}" y="${ay + m}" width="${aw - 2 * m}" height="${ah - 2 * m}" rx="10" fill="none" stroke="${c.field ? '#FFD400' : '#d9b45a'}" stroke-opacity="${c.field ? .9 : .85}" stroke-width="6"/>`; }
      // traces from the antenna down to the matching parts
      s += `<path d="M${ax + aw / 2 - 20},${ay + ah} L${ax + aw / 2 - 20},${ay + ah + 40} M${ax + aw / 2 + 20},${ay + ah} L${ax + aw / 2 + 20},${ay + ah + 40}" stroke="#d9b45a" stroke-opacity=".7" stroke-width="5"/>`;
      // small SMD parts (capacitors, inductors) below the antenna
      [[-110, 0], [-70, 0], [70, 0], [110, 0], [-110, 40], [110, 40]].forEach(([dx, dy]) =>
        s += `<rect x="${bx + bw / 2 + dx - 12}" y="${ay + ah + 26 + dy}" width="24" height="14" rx="2" fill="${dy ? '#3a3020' : '#b89a6a'}" stroke="#2a2e35" stroke-width="1.5"/>`);
      // 32-pin square reader chip (QFN-like, pins on all four sides) and a crystal
      const chx = bx + bw / 2 - 20, chy = by + 380, cs = 62;
      for (let i = 0; i < 8; i++) { const o = -cs / 2 + 6 + i * ((cs - 12) / 7);
        s += `<rect x="${chx + o - 2}" y="${chy - cs / 2 - 6}" width="4" height="6" fill="#c9ced6"/><rect x="${chx + o - 2}" y="${chy + cs / 2}" width="4" height="6" fill="#c9ced6"/>
          <rect x="${chx - cs / 2 - 6}" y="${chy + o - 2}" width="6" height="4" fill="#c9ced6"/><rect x="${chx + cs / 2}" y="${chy + o - 2}" width="6" height="4" fill="#c9ced6"/>`; }
      s += `<rect x="${chx - cs / 2}" y="${chy - cs / 2}" width="${cs}" height="${cs}" rx="4" fill="#1b1e23" stroke="#4a515c" stroke-width="2"/>
        <circle cx="${chx - cs / 2 + 10}" cy="${chy - cs / 2 + 10}" r="4" fill="#3a414c"/>
        <rect x="${chx + 70}" y="${chy - 16}" width="58" height="32" rx="14" fill="url(#gSilver)" stroke="#5d636b" stroke-width="2"/>`;
      // 8 header pins along the bottom edge (2.54 mm pitch)
      const p = 2.54 * k, px0 = bx + bw / 2 - 3.5 * p, py = by + bh - 34;
      s += `<rect x="${px0 - p / 2}" y="${py - p / 2}" width="${8 * p}" height="${p}" rx="3" fill="#16191e"/>`;
      for (let i = 0; i < 8; i++) s += `<rect x="${px0 + i * p - 5}" y="${py - 5}" width="10" height="${34 + 40}" rx="2" fill="url(#gLeadV)" stroke="#6d737a" stroke-width="1"/>
        <circle cx="${px0 + i * p}" cy="${py}" r="9" fill="#e8c96a" stroke="#9c8030" stroke-width="2"/>`;
      // the reader's field: arcs rising from the antenna
      const fcx = W2 / 2, fy = by + 10;
      if (c.field) [70, 130, 190].forEach((rr, i) => s += `<path d="M${fcx - rr * 1.25},${fy - 6} A${rr * 1.25},${rr * .85} 0 0 1 ${fcx + rr * 1.25},${fy - 6}"
          fill="none" stroke="#FFD400" stroke-width="7" stroke-linecap="round" opacity="${.85 - i * .22}"/>`);
      let cardA = null;
      if (c.card) {
        const cd = rfidCard({ xray: true, powered: !!c.card_powered }, 0, 0), sc = 0.9, cx0 = (W2 - cd.w * sc) / 2, cy0 = 10;
        s += `<g transform="translate(${cx0},${cy0}) scale(${sc})">${cd.svg}</g>`;
        cardA = [cx0 + cd.chip[0] * sc, cy0 + cd.chip[1] * sc];
      }
      const h = by + bh + 50;
      return { w: W2, h, svg: s, anchors: { body: [W2 / 2, by + bh / 2], antenna: [ax + aw, ay + ah / 2], chip: [chx, chy],
        pins: [bx + bw / 2, by + bh + 30], field: [fcx + 160, fy - 120], card: cardA || [W2 / 2, 20], card_chip: cardA || [W2 / 2, 20] } };
    }
  };

  // ------------------------------------------------------------------ MQ-2 gas sensor (bare sensor, side view, no text or brand)
  // Winsen/Hanwei MQ-2: bakelite base, metal mesh cap about 19-20 mm across, total height about 24 mm with pins, 6 pins
  // (2 & 5 heater, 1-3 / 4-6 sensing electrodes). Inside (datasheet structure drawing): a small ceramic tube coated with
  // the tin dioxide (SnO2) sensing layer, electrodes on the tube, and a heater coil running through the tube.
  // Drawn at 20 px/mm. c.xray: cap drawn see-through so the tube and heater show. c.hot: the heater is powered (warm glow).
  // c.gas: soft grey gas puffs around the cap. No schematic symbol.
  function gasPuffs(cx, cy, sp) {
    const pts = [[-1.05, -0.55, 46], [-0.8, -0.95, 34], [1.0, -0.7, 42], [1.15, -0.25, 30], [-1.2, 0.05, 30], [0.75, -1.05, 28], [0.05, -1.25, 36]];
    return pts.map(([dx, dy, r], i) => `<circle cx="${cx + dx * sp}" cy="${cy + dy * sp}" r="${r}" fill="#b8c4d2" fill-opacity="${.22 + (i % 3) * .06}"/>
      <circle cx="${cx + dx * sp - r * .35}" cy="${cy + dy * sp - r * .3}" r="${r * .6}" fill="#d9e1ea" fill-opacity=".18"/>`).join('');
  }
  function mq2(c, x0, y0, k) {
    // x0,y0 = top-left of the cap; returns svg and key points. k = px per mm.
    const cw = 19.5 * k, ch = 12 * k, bh = 6 * k, ph = 6 * k, cx = x0 + cw / 2, rx = cw / 2, ry = cw * 0.16;
    const xr = !!c.xray, hot = !!c.hot, mp = id('mq');
    let s = '';
    // pins (6, seen from the side: 3 in front, 3 slightly behind)
    if (!c.nopins) [-0.32, 0, 0.32].forEach((f, i) => {
      s += `<rect x="${cx + f * cw - 4 + 14}" y="${y0 + ch + bh - 4}" width="8" height="${ph + 4}" rx="3" fill="${LEAD_D}"/>
        <rect x="${cx + f * cw - 5}" y="${y0 + ch + bh - 4}" width="10" height="${ph + 10}" rx="3" fill="url(#gLeadV)" stroke="#6d737a" stroke-width="1"/>`; });
    // bakelite base
    s += `<path d="M${x0 - 6},${y0 + ch} L${x0 + cw + 6},${y0 + ch} L${x0 + cw + 6},${y0 + ch + bh - ry * .6} A${rx + 6},${ry * .6} 0 0 1 ${x0 - 6},${y0 + ch + bh - ry * .6} Z"
        fill="#3b2a1e" stroke="#1d140d" stroke-width="3"/>
      <path d="M${x0 - 6},${y0 + ch} L${x0 + cw + 6},${y0 + ch} L${x0 + cw + 6},${y0 + ch + bh - ry * .6} A${rx + 6},${ry * .6} 0 0 1 ${x0 - 6},${y0 + ch + bh - ry * .6} Z" fill="url(#gCyl)"/>
      <ellipse cx="${cx}" cy="${y0 + ch}" rx="${rx + 6}" ry="${ry * .6}" fill="#4a3626" stroke="#1d140d" stroke-width="2"/>`;
    // metal cap: cylinder of fine mesh with a mesh top
    s += `<defs><pattern id="${mp}" width="9" height="9" patternUnits="userSpaceOnUse"><rect width="9" height="9" fill="#9aa3ad"/>
        <path d="M0,0 L9,9 M9,0 L0,9" stroke="#5d656f" stroke-width="1.6"/></pattern></defs>`;
    const capBody = `M${x0},${y0 + ry} L${x0},${y0 + ch} A${rx},${ry * .6} 0 0 0 ${x0 + cw},${y0 + ch} L${x0 + cw},${y0 + ry}`;
    if (hot) s += `<circle cx="${cx}" cy="${y0 + ch * .55}" r="${cw * .85}" fill="url(#gGlow)" opacity="${xr ? .9 : .55}"/>`;
    if (xr) {
      s += `<path d="${capBody} A${rx},${ry} 0 0 1 ${x0},${y0 + ry} Z" fill="#cfd6de" fill-opacity=".10" stroke="#aeb6bf" stroke-width="4" stroke-dasharray="10 7"/>
        <ellipse cx="${cx}" cy="${y0 + ry}" rx="${rx}" ry="${ry}" fill="none" stroke="#aeb6bf" stroke-width="4" stroke-dasharray="10 7"/>`;
      // ceramic tube with the SnO2 layer, electrodes and the heater coil through it
      const tw = cw * .62, th = 2.6 * k, tx = cx - tw / 2, ty = y0 + ch * .5 - th / 2;
      s += `<rect x="${tx}" y="${ty}" width="${tw}" height="${th}" rx="${th / 2}" fill="#8f8a80" stroke="#4e4a44" stroke-width="3"/>
        <rect x="${tx}" y="${ty}" width="${tw}" height="${th}" rx="${th / 2}" fill="url(#gShine)" opacity=".5"/>
        <rect x="${tx + 10}" y="${ty - 3}" width="12" height="${th + 6}" rx="3" fill="url(#gGold)"/>
        <rect x="${tx + tw - 22}" y="${ty - 3}" width="12" height="${th + 6}" rx="3" fill="url(#gGold)"/>`;
      let d = `M${tx - 40},${ty + th / 2}`; const n = 9;
      for (let i = 0; i <= n; i++) d += ` L${tx + 20 + i * (tw - 40) / n},${ty + th / 2 + (i % 2 ? -th * .28 : th * .28)}`;
      d += ` L${tx + tw + 40},${ty + th / 2}`;
      s += `<path d="${d}" fill="none" stroke="${hot ? '#ffb347' : '#c9ced6'}" stroke-width="5" stroke-linejoin="round"/>`;
      // wires from tube ends and electrodes down to the pins
      [[tx - 40, cx - .32 * cw], [tx + 16, cx], [tx + tw - 16, cx], [tx + tw + 40, cx + .32 * cw]].forEach(([a, b]) =>
        s += `<path d="M${a},${a < cx ? ty + th / 2 : ty + th / 2} L${a},${ty + th + 22} L${b},${y0 + ch - 6}" fill="none" stroke="#c9ced6" stroke-width="3" opacity=".85"/>`);
      return { svg: s, w: cw, h: ch + bh + ph, tube: [tx + tw / 2, ty], heater: [tx + tw * .5, ty + th / 2], layer: [tx + tw * .8, ty],
        cap: [cx, y0 + ry], mesh: [x0 + cw, y0 + ch * .4], base: [x0 + cw + 6, y0 + ch + bh / 2], pins: [cx, y0 + ch + bh + ph] };
    }
    s += `<path d="${capBody} A${rx},${ry} 0 0 1 ${x0},${y0 + ry} Z" fill="url(#${mp})" stroke="#4b525b" stroke-width="3"/>
      <path d="${capBody} A${rx},${ry} 0 0 1 ${x0},${y0 + ry} Z" fill="url(#gCyl)"/>
      <ellipse cx="${cx}" cy="${y0 + ry}" rx="${rx}" ry="${ry}" fill="url(#${mp})" stroke="#4b525b" stroke-width="3"/>
      <ellipse cx="${cx}" cy="${y0 + ry}" rx="${rx}" ry="${ry}" fill="#fff" fill-opacity=".14"/>
      <ellipse cx="${cx}" cy="${y0 + ry}" rx="${rx * .55}" ry="${ry * .55}" fill="none" stroke="#c9ced6" stroke-width="3" opacity=".6"/>`;
    return { svg: s, w: cw, h: ch + bh + ph, cap: [cx, y0 + ry], mesh: [x0 + cw, y0 + ch * .4], base: [x0 + cw + 6, y0 + ch + bh / 2],
      pins: [cx, y0 + ch + bh + ph], tube: [cx, y0 + ch * .5], heater: [cx, y0 + ch * .5], layer: [cx, y0 + ch * .5] };
  }
  P.gas_sensor = {
    name: 'Gas sensor', fitW: 620, fitH: 700,
    big(c) {
      const k = 20, W2 = 600, x0 = (W2 - 19.5 * k) / 2, y0 = c.gas ? 230 : 40;
      const m = mq2(c, x0, y0, k);
      let s = '';
      if (c.gas) s += gasPuffs(W2 / 2, y0 + 120, 250);
      s += m.svg;
      return { w: W2, h: y0 + m.h + 40, svg: s, anchors: { body: [W2 / 2, y0 + m.h / 2], cap: m.cap, mesh: m.mesh, base: m.base,
        pins: m.pins, tube: m.tube, heater: m.heater, layer: m.layer, gas: [W2 / 2 + 250, y0 - 60], top: [W2 / 2, Math.max(10, y0 - 180)] } };
    }
  };

  // ------------------------------------------------------------------ MQ-2 gas sensor module (common hobby board, no text or brand)
  // About 32 x 22 mm board (drawn upright), the MQ-2 sensor standing on it, a blue trimmer potentiometer, an 8-pin
  // comparator chip, a power LED and an output LED, and 4 header pins along the bottom (VCC, GND, DO, AO).
  // c.on: power LED lit (red). c.gas: grey gas puffs around the sensor; c.hot: the heater glow under the mesh. Drawn at 14 px/mm.
  P.gas_module = {
    name: 'Gas sensor module', fitW: 620, fitH: 800,
    big(c) {
      const k = 14, W2 = 600, bw = 22 * k, bh = 32 * k, bx = (W2 - bw) / 2, top = c.gas ? 300 : 130, by = top + 80;
      let s = '';
      if (c.gas) s += gasPuffs(W2 / 2, top + 20, 240);
      // board
      s += `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="12" fill="#1f5fb8" stroke="#163f7a" stroke-width="5"/>
        <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="12" fill="url(#gShine)" opacity=".22"/>`;
      [[bx + 24, by + 24], [bx + bw - 24, by + 24]].forEach(([x, y]) =>
        s += `<circle cx="${x}" cy="${y}" r="13" fill="#c9ced6" stroke="#8a9099" stroke-width="2"/><circle cx="${x}" cy="${y}" r="8" fill="#0A0E14"/>`);
      // the sensor standing on the board (cap seen from the front, slightly above)
      const sk = 15, sx = W2 / 2 - 19.5 * sk / 2, sy = top;
      const m = mq2({ hot: c.hot, nopins: true }, sx, sy, sk);
      s += m.svg;
      // comparator chip (8-pin SOIC) and trimmer potentiometer
      const chx = bx + 70, chy = by + bh - 130;
      for (let i = 0; i < 4; i++) s += `<rect x="${chx - 26}" y="${chy - 24 + i * 16}" width="10" height="6" fill="#c9ced6"/><rect x="${chx + 16}" y="${chy - 24 + i * 16}" width="10" height="6" fill="#c9ced6"/>`;
      s += `<rect x="${chx - 18}" y="${chy - 32}" width="36" height="70" rx="3" fill="#1b1e23" stroke="#4a515c" stroke-width="2"/>
        <circle cx="${chx - 8}" cy="${chy - 22}" r="3" fill="#3a414c"/>`;
      const px = bx + bw - 80, py = by + bh - 140;
      s += `<rect x="${px - 34}" y="${py - 34}" width="68" height="68" rx="6" fill="#2b60d8" stroke="#163f7a" stroke-width="3"/>
        <circle cx="${px}" cy="${py}" r="22" fill="#f1f1f1" stroke="#9aa3ad" stroke-width="2"/>
        <path d="M${px - 13},${py} L${px + 13},${py} M${px},${py - 13} L${px},${py + 13}" stroke="#6d737a" stroke-width="5" stroke-linecap="round"/>`;
      // two small LEDs (power, output)
      const lx = bx + bw / 2 + 4, ly1 = by + bh - 150, ly2 = by + bh - 105;
      [[ly1, !!c.on], [ly2, false]].forEach(([y, lit]) => {
        if (lit) s += `<circle cx="${lx}" cy="${y}" r="34" fill="#ff3b30" opacity=".35"/>`;
        s += `<rect x="${lx - 14}" y="${y - 8}" width="28" height="16" rx="3" fill="${lit ? '#ff5a4f' : '#f0e6e6'}" stroke="#7d2a2a" stroke-width="2"/>`; });
      // 4 header pins along the bottom edge (2.54 mm pitch)
      const p = 2.54 * k, px0 = W2 / 2 - 1.5 * p, hy = by + bh - 28;
      s += `<rect x="${px0 - p / 2}" y="${hy - p / 2}" width="${4 * p}" height="${p}" rx="3" fill="#16191e"/>`;
      for (let i = 0; i < 4; i++) s += `<rect x="${px0 + i * p - 5}" y="${hy - 5}" width="10" height="${28 + 46}" rx="2" fill="url(#gLeadV)" stroke="#6d737a" stroke-width="1"/>
        <circle cx="${px0 + i * p}" cy="${hy}" r="8" fill="#e8c96a" stroke="#9c8030" stroke-width="2"/>`;
      const h = by + bh + 60;
      return { w: W2, h, svg: s, anchors: { body: [W2 / 2, by + bh / 2], sensor: [sx + 19.5 * sk, sy + 60], cap: m.cap, mesh: m.mesh,
        pot: [px + 34, py], chip: [chx - 18, chy], led: [lx + 14, ly1], pins: [W2 / 2, hy + 60],
        vcc: [px0, hy + 60], gnd: [px0 + p, hy + 60], do: [px0 + 2 * p, hy + 60], ao: [px0 + 3 * p, hy + 60],
        gas: [W2 / 2 + 240, top - 80], top: [W2 / 2, Math.max(10, top - 160)] } };
    }
  };

  // ------------------------------------------------------------------ tin dioxide surface, zoomed in (a teaching diagram, not a photo)
  // A strip of the hot SnO2 sensing layer with oxygen (red dots) sitting on its surface.
  // c.state 'air': each oxygen holds an electron (yellow dot) at the surface, so few electrons are left to carry current
  // (short, faint current arrow). c.state 'gas': gas molecules (grey) have reacted with most of the oxygen, the electrons
  // are back inside the layer and the current arrow is long and bright. No symbol.
  P.gas_surface = {
    name: 'Sensor surface', fitW: 900, fitH: 620,
    big(c) {
      const w = 900, h = 620, gas = c.state === 'gas', sy = 300, sh = 190;
      let s = `<rect x="40" y="${sy}" width="${w - 80}" height="${sh}" rx="26" fill="#6e6a62" stroke="#3e3b36" stroke-width="4"/>
        <rect x="40" y="${sy}" width="${w - 80}" height="${sh}" rx="26" fill="url(#gShine)" opacity=".35"/>`;
      // electrodes at both ends
      s += `<rect x="40" y="${sy - 10}" width="46" height="${sh + 20}" rx="8" fill="url(#gGold)"/><rect x="${w - 86}" y="${sy - 10}" width="46" height="${sh + 20}" rx="8" fill="url(#gGold)"/>`;
      const xs = [150, 250, 350, 450, 550, 650, 750];
      const reacted = gas ? [0, 1, 2, 4, 5, 6] : [];
      xs.forEach((x, i) => {
        const r = reacted.includes(i);
        if (!r) {
          s += `<circle cx="${x}" cy="${sy - 30}" r="24" fill="#e0483e" stroke="#8c1f19" stroke-width="3"/>`;
          s += `<circle cx="${x + 20}" cy="${sy - 4}" r="11" fill="#FFD400"/>`;
        } else {
          // a gas molecule that has taken the oxygen away, drifting off
          s += `<circle cx="${x - 14}" cy="${sy - 120}" r="26" fill="#b8c4d2" fill-opacity=".8" stroke="#7d8896" stroke-width="3"/>
            <circle cx="${x + 18}" cy="${sy - 132}" r="18" fill="#e0483e" fill-opacity=".85" stroke="#8c1f19" stroke-width="3"/>
            <circle cx="${x + 10 - (i % 2) * 30}" cy="${sy + 60 + (i % 3) * 38}" r="11" fill="#FFD400"/>`;
        }
      });
      if (!gas) [[200, 90], [520, 120], [660, 60]].forEach(([x, dy]) => s += `<circle cx="${x}" cy="${sy + dy}" r="11" fill="#FFD400" opacity=".9"/>`);
      else [[200, 150], [300, 80], [400, 130], [600, 70], [700, 140]].forEach(([x, dy]) => s += `<circle cx="${x}" cy="${sy + dy}" r="11" fill="#FFD400"/>`);
      // current arrow under the layer
      const ay = sy + sh + 70, len = gas ? 640 : 200, ax0 = w / 2 - len / 2;
      s += `<path d="M${ax0},${ay} L${ax0 + len},${ay}" stroke="#FFD400" stroke-width="${gas ? 12 : 6}" stroke-linecap="round" opacity="${gas ? 1 : .5}"/>
        <path d="M${ax0 + len - 4},${ay - 22} L${ax0 + len + 26},${ay} L${ax0 + len - 4},${ay + 22} Z" fill="#FFD400" opacity="${gas ? 1 : .5}"/>`;
      return { w, h, svg: s, anchors: { body: [w / 2, sy + sh / 2], layer: [w - 60, sy + sh / 2], oxygen: [gas ? 450 : 150, sy - 54],
        electron: [gas ? 460 : 170, sy - 4], gas: [gas ? 736 : w / 2, sy - 146], current: [ax0 + len / 2, ay + 10], top: [w / 2, 40] } };
    }
  };

  window.EPY_PARTS = P;
  window.EPY_DEFS = DEFS;
  window.EPY_esc = esc;
})();
