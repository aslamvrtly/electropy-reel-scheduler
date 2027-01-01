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

  // ------------------------------------------------------------------ traffic signal (generic 3-lamp signal head on a pole, no text or brand)
  // Standard vertical signal face: red lamp at the top, yellow (amber) in the middle, green at the bottom, each with a
  // sun visor. c.on: 'red' | 'yellow' | 'green' (that lamp lit with a soft glow, the others dark). c.button (default
  // true): a generic pedestrian push-button box on the pole; c.pressed: its button pushed in with a lit "wait" lamp.
  P.traffic_light = {
    name: 'Traffic light', fitW: 520, fitH: 820,
    big(c) {
      const W2 = 520, hx = 150, hw = 220, top = 30, cx = hx + hw / 2, r = 74, gap = 200;
      const ys = [top + 120, top + 120 + gap, top + 120 + 2 * gap], hb = ys[2] + 120;
      const btn = c.button !== false, poleB = btn ? hb + 430 : hb + 200;
      const LAMP = { red: ['#ff3b30', '#4a1512'], yellow: ['#ffb000', '#4a360c'], green: ['#3ddc68', '#123f21'] };
      let s = `<rect x="${cx - 22}" y="${hb - 10}" width="44" height="${poleB - hb + 10}" fill="url(#gCase)"/>
        <rect x="${cx - 22}" y="${hb - 10}" width="44" height="${poleB - hb + 10}" fill="url(#gCyl)"/>
        <rect x="${cx - 60}" y="${poleB - 24}" width="120" height="24" rx="6" fill="#2c323b"/>
        <rect x="${hx}" y="${top}" width="${hw}" height="${hb - top}" rx="30" fill="#1b1e23" stroke="#3a414c" stroke-width="5"/>
        <rect x="${hx}" y="${top}" width="${hw}" height="${hb - top}" rx="30" fill="url(#gCyl)" opacity=".6"/>`;
      ['red', 'yellow', 'green'].forEach((k, i) => {
        const y = ys[i], lit = c.on === k, [on, off] = LAMP[k], g = id('tl');
        if (lit) s += `<radialGradient id="${g}"><stop offset="0" stop-color="${on}" stop-opacity=".75"/><stop offset=".45" stop-color="${on}" stop-opacity=".25"/><stop offset="1" stop-color="${on}" stop-opacity="0"/></radialGradient>
          <circle cx="${cx}" cy="${y}" r="${r * 2.6}" fill="url(#${g})"/>`;
        s += `<circle cx="${cx}" cy="${y}" r="${r + 12}" fill="#0d0f12" stroke="#4a515c" stroke-width="3"/>
          <circle cx="${cx}" cy="${y}" r="${r}" fill="${lit ? on : off}"/>
          ${lit ? `<circle cx="${cx}" cy="${y}" r="${r * 0.55}" fill="#fff" opacity=".35"/>` : ''}
          <circle cx="${cx}" cy="${y}" r="${r}" fill="url(#gGlass)"/>
          <path d="M${cx - r - 20},${y - 4} A${r + 20},${r + 20} 0 0 1 ${cx + r + 20},${y - 4} L${cx + r + 34},${y - 30} A${r + 36},${r + 40} 0 0 0 ${cx - r - 34},${y - 30} Z" fill="#2a2e35" stroke="#4a515c" stroke-width="3"/>`;
      });
      const anchors = { red: [cx, ys[0]], yellow: [cx, ys[1]], green: [cx, ys[2]], housing: [hx + hw, ys[1]], body: [cx, ys[1]],
        pole: [cx, hb + 60], top: [cx, top] };
      if (btn) {
        const bx = cx + 22, by = hb + 110, bw = 170, bh = 230, bcx = bx + bw / 2, bcy = by + 95, d = c.pressed ? 5 : 0;
        s += `<rect x="${cx - 26}" y="${by + 30}" width="52" height="24" rx="4" fill="#8a9099"/><rect x="${cx - 26}" y="${by + bh - 54}" width="52" height="24" rx="4" fill="#8a9099"/>
          <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="22" fill="#3a414c" stroke="#5d636b" stroke-width="4"/>
          <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="22" fill="url(#gCyl)" opacity=".5"/>
          <circle cx="${bcx}" cy="${bcy}" r="50" fill="url(#gSilver)" stroke="#5d636b" stroke-width="3"/>
          <circle cx="${bcx}" cy="${bcy + d}" r="${36 - d}" fill="#1d2026" stroke="#4a515c" stroke-width="3"/>
          <circle cx="${bcx - 10}" cy="${bcy - 10 + d}" r="${8 - d / 2}" fill="#fff" opacity=".18"/>
          <rect x="${bcx - 45}" y="${by + bh - 56}" width="90" height="28" rx="8" fill="${c.pressed ? '#ffb000' : '#4a360c'}" stroke="#0d0f12" stroke-width="3"/>`;
        anchors.button = [bcx, bcy]; anchors.box = [bx + bw, bcy];
      }
      return { w: W2, h: poleB + 10, svg: s, anchors };
    }
  };

  // ------------------------------------------------------------------ smartphone (generic, front view, no brand, logo or text)
  // A plain modern phone about 71 x 147 mm (drawn at 4.6 px/mm): dark body, glass screen, top bezel with the earpiece
  // slot, the front camera and the small ambient light sensor window beside it; speaker/microphone holes on the bottom edge.
  // c.angle: phone turned by this many degrees (e.g. -90 = held sideways). c.rotated: the screen picture has turned
  // to stay upright (what auto-rotate does); otherwise the picture turns with the phone. c.xray: see-through screen
  // showing the main board (with the small accelerometer chip) and the battery. c.chip_glow: yellow outline on that chip.
  // c.gravity: yellow arrow pointing straight down (gravity). c.turn: curved arrow showing the phone being turned.
  // c.light_glow / c.mic_glow: soft yellow ring on the light sensor / microphone. No schematic symbol.
  P.phone_tilt_sensor = {
    name: 'Smartphone', fitW: 760, fitH: 760,
    big(c) {
      const k = 4.6, pw = 71 * k, ph = 147 * k, ang = +(c.angle || 0), xr = !!c.xray, cp = id('ph');
      const rad = ang * Math.PI / 180, cs = Math.cos(rad), sn = Math.sin(rad);
      const bw = Math.abs(pw * cs) + Math.abs(ph * sn), bh = Math.abs(pw * sn) + Math.abs(ph * cs);
      const padT = (c.turn || c.gravity) ? 150 : 40, padB = c.gravity ? 190 : 60, padX = c.turn ? 120 : 60;
      const W2 = Math.max(bw + 2 * padX, c.gravity ? 360 : 0), H2 = bh + padT + padB;
      const cx = W2 / 2, cy = padT + bh / 2;
      // local phone coordinates: origin at the phone centre, x right, y down (portrait)
      const T = ([x, y]) => [cx + x * cs - y * sn, cy + x * sn + y * cs];
      const x0 = -pw / 2, y0 = -ph / 2, sx0 = x0 + 12, sy0 = y0 + 46, sw = pw - 24, sh = ph - 92;
      let p = '', chipL = [sx0 + sw / 2 + 50, sy0 + 190];
      // side buttons (right edge) behind the body
      p += `<rect x="${pw / 2 - 4}" y="${y0 + 150}" width="10" height="90" rx="4" fill="#3a414c"/><rect x="${pw / 2 - 4}" y="${y0 + 260}" width="10" height="50" rx="4" fill="#3a414c"/>`;
      p += `<rect x="${x0}" y="${y0}" width="${pw}" height="${ph}" rx="46" fill="#1b1e23" stroke="#5a626d" stroke-width="5"/>
        <rect x="${x0 + 4}" y="${y0 + 4}" width="${pw - 8}" height="${ph - 8}" rx="42" fill="url(#gCase)" opacity=".6"/>`;
      // screen
      p += `<defs><clipPath id="${cp}"><rect x="${sx0}" y="${sy0}" width="${sw}" height="${sh}" rx="18"/></clipPath></defs>`;
      if (xr) {
        // inside: main board in the top part, battery below (what a teardown shows)
        const bx = sx0 + 14, by = sy0 + 14, bwid = sw - 28, bht = sh * .36;
        p += `<rect x="${sx0}" y="${sy0}" width="${sw}" height="${sh}" rx="18" fill="#0c121b"/>
          <rect x="${bx}" y="${by}" width="${bwid}" height="${bht}" rx="12" fill="#1f6b3d" stroke="#124326" stroke-width="3"/>
          <rect x="${bx}" y="${by}" width="${bwid}" height="${bht}" rx="12" fill="url(#gShine)" opacity=".2"/>
          <rect x="${bx + 24}" y="${by + 30}" width="96" height="96" rx="8" fill="#1b1e23" stroke="#4a515c" stroke-width="3"/>
          <rect x="${bx + 140}" y="${by + 34}" width="70" height="44" rx="5" fill="#1b1e23" stroke="#4a515c" stroke-width="2"/>
          <rect x="${bx + 30}" y="${by + 150}" width="60" height="34" rx="4" fill="#2a2e35" stroke="#4a515c" stroke-width="2"/>`;
        [[bx + 230, by + 40], [bx + 236, by + 60], [bx + 150, by + 100], [bx + 170, by + 100], [bx + 110, by + 160], [bx + 250, by + 170]].forEach(([x, y]) =>
          p += `<rect x="${x}" y="${y}" width="12" height="7" rx="1.5" fill="#b89a6a"/>`);
        const chx = bx + 180, chy = by + 150;
        if (c.chip_glow) p += `<circle cx="${chx}" cy="${chy}" r="70" fill="url(#gGlow)" opacity=".5"/>`;
        p += `<rect x="${chx - 18}" y="${chy - 18}" width="36" height="36" rx="4" fill="#1b1e23" stroke="${c.chip_glow ? '#FFD400' : '#4a515c'}" stroke-width="${c.chip_glow ? 5 : 2}"/>
          <circle cx="${chx - 10}" cy="${chy - 10}" r="3" fill="#3a414c"/>`;
        const ty = by + bht + 22;
        p += `<rect x="${bx}" y="${ty}" width="${bwid}" height="${sh - (ty - sy0) - 30}" rx="14" fill="#4a505a" stroke="#2a2e35" stroke-width="3"/>
          <rect x="${bx}" y="${ty}" width="${bwid}" height="${sh - (ty - sy0) - 30}" rx="14" fill="url(#gShine)" opacity=".25"/>`;
        p += `<rect x="${sx0}" y="${sy0}" width="${sw}" height="${sh}" rx="18" fill="#9fb3c8" fill-opacity=".06" stroke="#9fb3c8" stroke-width="3" stroke-dasharray="12 8"/>`;
        chipL = [chx, chy];
      } else {
        // the picture on screen: sky, sun, two hills; drawn upright in the world when c.rotated
        const sa = c.rotated ? -ang : 0, rr = sa * Math.PI / 180;
        const vw = Math.abs(sw * Math.cos(rr)) + Math.abs(sh * Math.sin(rr)), vh = Math.abs(sw * Math.sin(rr)) + Math.abs(sh * Math.cos(rr));
        const pcx = sx0 + sw / 2, pcy = sy0 + sh / 2, l = pcx - vw / 2, t = pcy - vh / 2;
        p += `<g clip-path="url(#${cp})"><g transform="rotate(${sa} ${pcx} ${pcy})">
          <rect x="${l}" y="${t}" width="${vw}" height="${vh}" fill="#2d5f93"/>
          <rect x="${l}" y="${t}" width="${vw}" height="${vh * .6}" fill="#4f86bf"/>
          <circle cx="${l + vw * .72}" cy="${t + vh * .26}" r="${Math.min(vw, vh) * .11}" fill="#ffcf5a"/>
          <path d="M${l},${t + vh * .72} Q${l + vw * .28},${t + vh * .42} ${l + vw * .56},${t + vh * .7} T${l + vw},${t + vh * .62} L${l + vw},${t + vh} L${l},${t + vh} Z" fill="#2f6e4a"/>
          <path d="M${l},${t + vh * .86} Q${l + vw * .45},${t + vh * .66} ${l + vw},${t + vh * .84} L${l + vw},${t + vh} L${l},${t + vh} Z" fill="#245a3b"/>
        </g></g>
        <rect x="${sx0}" y="${sy0}" width="${sw}" height="${sh}" rx="18" fill="url(#gShine)" opacity=".28"/>`;
      }
      // top bezel: camera, earpiece slot, light sensor window
      const camL = [-58, y0 + 23], lightL = [58, y0 + 23], micL = [42, ph / 2];
      if (c.light_glow) p += `<circle cx="${lightL[0]}" cy="${lightL[1]}" r="30" fill="none" stroke="#FFD400" stroke-width="5"/>`;
      p += `<rect x="-38" y="${y0 + 19}" width="76" height="9" rx="4.5" fill="#0b0d10" stroke="#3a414c" stroke-width="1.5"/>
        <circle cx="${camL[0]}" cy="${camL[1]}" r="10" fill="#0b0d10" stroke="#3a414c" stroke-width="2"/><circle cx="${camL[0] - 3}" cy="${camL[1] - 3}" r="3" fill="#3e5a7a"/>
        <circle cx="${lightL[0]}" cy="${lightL[1]}" r="6" fill="#2a2030" stroke="#3a414c" stroke-width="1.5"/>`;
      // bottom edge: speaker holes on the left, microphone hole on the right
      [-70, -56, -42, -28].forEach(x => p += `<circle cx="${x}" cy="${ph / 2 - 3}" r="3.5" fill="#0b0d10"/>`);
      p += `<circle cx="${micL[0]}" cy="${ph / 2 - 3}" r="4" fill="#0b0d10"/>`;
      if (c.mic_glow) p += `<circle cx="${micL[0]}" cy="${ph / 2 - 3}" r="22" fill="none" stroke="#FFD400" stroke-width="5"/>`;
      let s = `<g transform="translate(${cx},${cy}) rotate(${ang})">${p}</g>`;
      if (c.turn) {
        const r0 = Math.max(bw, bh) / 2 + 30;
        // the arc runs clockwise; mirror it when the phone turns anticlockwise (negative angle)
        s += `<g transform="${ang < 0 ? `translate(${2 * cx},0) scale(-1,1)` : ''}">`;
        s += `<path d="M${cx - r0 * .55},${cy - r0 * .95} A${r0 * 1.1},${r0 * 1.1} 0 0 1 ${cx + r0 * .55},${cy - r0 * .95}" fill="none" stroke="#FFD400" stroke-width="9" stroke-linecap="round"/>
          <path d="M${cx + r0 * .55 - 30},${cy - r0 * .95 - 18} L${cx + r0 * .55 + 6},${cy - r0 * .95 + 2} L${cx + r0 * .55 - 30},${cy - r0 * .95 + 30} Z" fill="#FFD400" transform="rotate(${-58} ${cx + r0 * .55} ${cy - r0 * .95})"/></g>`;
      }
      let gA = [cx, cy + bh / 2 + 110];
      if (c.gravity) {
        const gy0 = cy + bh / 2 + 30, gy1 = gy0 + 140;
        s += `<path d="M${cx},${gy0} L${cx},${gy1 - 30}" stroke="#FFD400" stroke-width="12" stroke-linecap="round"/>
          <path d="M${cx - 28},${gy1 - 36} L${cx},${gy1} L${cx + 28},${gy1 - 36} Z" fill="#FFD400"/>`;
        gA = [cx + 10, gy0 + 70];
      }
      return { w: W2, h: H2, svg: s, anchors: { body: [cx, cy], screen: T([0, 0]), chip: T(chipL), camera: T(camL), light: T(lightL),
        mic: T([micL[0], ph / 2]), battery: T([0, sy0 + sh * .72]), gravity: gA, top: [cx, Math.max(10, cy - bh / 2 - 40)] } };
    }
  };

  // ------------------------------------------------------------------ MEMS accelerometer, zoomed in (a teaching diagram, not a photo)
  // The common capacitive design seen from above: a silicon proof mass held by thin folded springs between two fixed
  // anchors. Fingers on the mass sit between fixed fingers (electrodes); each neighbouring pair is a tiny capacitor.
  // c.shift (-1..1): the mass has moved sideways (e.g. gravity pulling it when the chip is tilted), so the gap to one
  // neighbour shrinks and the other grows (the capacitance changes). c.gravity: yellow arrow in the direction of the pull.
  // Proportions are schematic: the real movement is tiny. No symbol.
  P.phone_accel_mems = {
    name: 'Accelerometer inside', fitW: 900, fitH: 640,
    big(c) {
      const w = 900, h = 640, dx = 12 * Math.max(-1, Math.min(1, +(c.shift || 0)));
      const mx0 = 250 + dx, mx1 = 650 + dx, my0 = 290, my1 = 350, SI = '#8fa3b8', FX = '#d9b45a';
      let s = '';
      // substrate outline
      s += `<rect x="30" y="80" width="${w - 60}" height="490" rx="26" fill="#121a26" stroke="#243042" stroke-width="3"/>`;
      // fixed anchors (left and right) and the two fixed electrode rails (top and bottom)
      s += `<rect x="70" y="255" width="80" height="130" rx="10" fill="#5d6773" stroke="#3a414c" stroke-width="3"/>
        <rect x="${w - 150}" y="255" width="80" height="130" rx="10" fill="#5d6773" stroke="#3a414c" stroke-width="3"/>
        <rect x="215" y="110" width="470" height="38" rx="8" fill="${FX}" stroke="#8a6f2a" stroke-width="3"/>
        <rect x="215" y="492" width="470" height="38" rx="8" fill="${FX}" stroke="#8a6f2a" stroke-width="3"/>`;
      // springs: zigzags from the anchors to the mass ends
      const zig = (xa, xb, y) => { let d = `M${xa},${y}`; const n = 8;
        for (let i = 1; i < n; i++) d += ` L${xa + (xb - xa) * i / n},${y + (i % 2 ? -26 : 26)}`; return d + ` L${xb},${y}`; };
      s += `<path d="${zig(150, mx0, 320)}" fill="none" stroke="${SI}" stroke-width="7" stroke-linejoin="round"/>
        <path d="${zig(mx1, w - 150, 320)}" fill="none" stroke="${SI}" stroke-width="7" stroke-linejoin="round"/>`;
      // fixed fingers (from the rails) at fixed x; moving fingers (on the mass) move with it
      const fxs = [265, 335, 405, 475, 545, 615], mxs = [300, 370, 440, 510, 580].map(x => x + dx);
      fxs.forEach(x => s += `<rect x="${x - 7}" y="148" width="14" height="124" rx="3" fill="${FX}"/><rect x="${x - 7}" y="368" width="14" height="124" rx="3" fill="${FX}"/>`);
      mxs.forEach(x => s += `<rect x="${x - 7}" y="170" width="14" height="${my0 - 170 + 2}" rx="3" fill="${SI}"/><rect x="${x - 7}" y="${my1 - 2}" width="14" height="${470 - my1}" rx="3" fill="${SI}"/>`);
      // the proof mass
      s += `<rect x="${mx0}" y="${my0}" width="${mx1 - mx0}" height="${my1 - my0}" rx="8" fill="${SI}" stroke="#5a6b7e" stroke-width="3"/>
        <rect x="${mx0}" y="${my0}" width="${mx1 - mx0}" height="${my1 - my0}" rx="8" fill="url(#gShine)" opacity=".4"/>`;
      const gx = dx >= 0 ? (mxs[2] + fxs[3]) / 2 : (mxs[2] + fxs[2]) / 2;
      let gA = [w / 2, 600];
      if (c.gravity && dx) {
        const dir = Math.sign(dx), ax0 = w / 2 + 110 - dir * 110, ax1 = w / 2 + 110 + dir * 110;
        s += `<path d="M${ax0},605 L${ax1 - dir * 26},605" stroke="#FFD400" stroke-width="12" stroke-linecap="round"/>
          <path d="M${ax1 - dir * 32},580 L${ax1},605 L${ax1 - dir * 32},630 Z" fill="#FFD400"/>`;
        gA = [ax1, 605];
      }
      return { w, h, svg: s, anchors: { body: [w / 2, 320], mass: [(mx0 + mx1) / 2, my1], spring: [200 + dx / 2, 300], anchor: [110, 385],
        fixed: [fxs[5], 129], fingers: [fxs[5], 129], gap: [gx, 220], gravity: gA, top: [w / 2, 40] } };
    }
  };

  // ------------------------------------------------------------------ LDR / photoresistor (common 5 mm CdS cell, front view, no text or brand)
  // A small disc: white ceramic base, the orange cadmium sulphide (CdS) track snaking in a zig-zag between two
  // interleaved metal comb electrodes, a clear epoxy coating over the face, and two legs (unpolarized).
  // Drawn at about 60 px/mm. c.light: light shining on the face (yellow rays + glow). c.dark: the face dimmed (no light).
  // c.electrons: yellow dots (freed charge carriers) along the track. Symbol: resistor in a circle with two arrows pointing in.
  P.ldr = {
    name: 'LDR', fitW: 320, fitH: 640,
    big(c) {
      const W2 = 480, top = c.light ? 230 : 40, cx = W2 / 2, cy = top + 160, r = 150, ir = 120, cp = id('ldc');
      let s = '';
      // light from above: soft glow and rays pointing at the face
      if (c.light) {
        s += `<circle cx="${cx}" cy="${cy}" r="${r + 90}" fill="url(#gGlow)" opacity=".75"/>`;
        // rays: from (cx+x0, face top - 205) to (cx+x1, face top - 22)
        [[-120, -60], [0, 0], [120, 60]].forEach(([x0, x1]) => {
          const ya = cy - r - 205, hx = cx + x1, hy = cy - r - 22, a = Math.atan2(hy - ya, hx - (cx + x0));
          s += `<line x1="${cx + x0}" y1="${ya}" x2="${hx - 16 * Math.cos(a)}" y2="${hy - 16 * Math.sin(a)}" stroke="#FFD400" stroke-width="12" stroke-linecap="round"/>
            <path d="M${hx},${hy} L${hx - 34 * Math.cos(a - .45)},${hy - 34 * Math.sin(a - .45)} L${hx - 34 * Math.cos(a + .45)},${hy - 34 * Math.sin(a + .45)} Z" fill="#FFD400"/>`; });
      }
      // two legs (tinned leads) from the bottom of the disc
      const lx1 = cx - 62, lx2 = cx + 62, ly0 = cy + r - 20, ly1 = cy + r + 290;
      [lx1, lx2].forEach(x => s += `<rect x="${x - 7}" y="${ly0}" width="14" height="${ly1 - ly0}" rx="6" fill="url(#gLeadV)" stroke="#6d737a" stroke-width="1.5"/>`);
      // disc edge (thickness) and the white ceramic face
      s += `<circle cx="${cx}" cy="${cy + 14}" r="${r}" fill="#b9b2a3" stroke="#6f695e" stroke-width="3"/>
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="#f1ece1" stroke="#8d877b" stroke-width="3"/>`;
      // sensing area: orange CdS track between interleaved comb electrodes
      const x0 = cx - ir, x1 = cx + ir, y0 = cy - ir + 10, n = 8, fh = 18, gp = 10, pitch = fh + gp, sp = 34, eg = 12;
      s += `<defs><clipPath id="${cp}"><circle cx="${cx}" cy="${cy}" r="${ir}"/></clipPath></defs><g clip-path="url(#${cp})">
        <rect x="${x0}" y="${cy - ir}" width="${2 * ir}" height="${2 * ir}" fill="#c4561d"/>
        <rect x="${x0}" y="${cy - ir}" width="${sp}" height="${2 * ir}" fill="url(#gSilver)"/>
        <rect x="${x1 - sp}" y="${cy - ir}" width="${sp}" height="${2 * ir}" fill="url(#gSilver)"/>`;
      for (let i = 0; i < n; i++) {
        const y = y0 + i * pitch, left = i % 2 === 0;
        s += left ? `<rect x="${x0}" y="${y}" width="${2 * ir - sp - eg}" height="${fh}" fill="url(#gSilver)"/>`
          : `<rect x="${x0 + sp + eg}" y="${y}" width="${2 * ir - sp - eg}" height="${fh}" fill="url(#gSilver)"/>`;
      }
      // the area above the first / below the last finger belongs to the electrodes too
      s += `<rect x="${x0}" y="${cy - ir}" width="${2 * ir - sp - eg}" height="${y0 - (cy - ir) - gp}" fill="url(#gSilver)"/>
        <rect x="${x0 + sp + eg}" y="${y0 + n * pitch}" width="${2 * ir - sp - eg}" height="${cy + ir - y0 - n * pitch}" fill="url(#gSilver)"/>`;
      if (c.electrons) for (let i = 0; i < n - 1; i++) [-70, -10, 50].forEach((dx, j) =>
        s += `<circle cx="${cx + dx + (i % 2 ? 18 : 0)}" cy="${y0 + i * pitch + fh + gp / 2}" r="${j === 1 ? 9 : 8}" fill="#FFD400" stroke="#0A0E14" stroke-width="2"/>`);
      s += `</g><circle cx="${cx}" cy="${cy}" r="${ir}" fill="none" stroke="#8d877b" stroke-width="2"/>`;
      // clear epoxy coating: glassy sheen and a highlight
      s += `<circle cx="${cx}" cy="${cy}" r="${r - 4}" fill="url(#gGlass)"/>
        <path d="M${cx - 105},${cy - 60} A${r - 28},${r - 28} 0 0 1 ${cx - 30},${cy - 118}" stroke="#fff" stroke-opacity=".6" stroke-width="10" fill="none" stroke-linecap="round"/>`;
      if (c.dark) s += `<circle cx="${cx}" cy="${cy + 7}" r="${r + 8}" fill="#0A0E14" fill-opacity=".55"/>`;
      return { w: W2, h: ly1 + 20, svg: s, anchors: { body: [cx, cy], face: [cx, cy], track: [x1 - sp - eg / 2, y0 + 4 * pitch - gp],
        electrode: [x0 + sp / 2, cy], electrode_left: [x0 + sp / 2, cy], electrode_right: [x1 - sp / 2, cy],
        coating: [cx + r * .72, cy - r * .72], electrons: [cx + 50, y0 + 2 * pitch + fh + gp / 2],
        legs: [cx, ly1 - 40], leg_left: [lx1, ly1 - 40], leg_right: [lx2, ly1 - 40],
        light: [cx, Math.max(10, top - 160)], top: [cx, Math.max(10, top - 160)] } };
    },
    sym(c, L) {
      // resistor zig-zag inside a circle, two arrows pointing in from the top left (light falling on it)
      const m = L / 2, w = 90, n = 6, st = w / n, R = 60;
      let d = `M0,0 L${m - w / 2},0`;
      for (let i = 0; i < n; i++) d += ` L${m - w / 2 + st * (i + .5)},${i % 2 ? 20 : -20}`;
      d += ` L${m + w / 2},0 L${L},0`;
      const arr = (ox) => { const x0 = m + ox - 62, y0 = -100, x1 = m + ox - 26, y1 = -62;
        return `<path d="M${x0},${y0} L${x1},${y1}"/><path d="M${x1},${y1} l-20,-4 M${x1},${y1} l-4,-20"/>`; };
      return { svg: `<g stroke="${W}" stroke-width="5" fill="none" stroke-linejoin="round" stroke-linecap="round">
        <path d="${d}"/><circle cx="${m}" cy="0" r="${R}"/>${arr(-14)}${arr(22)}</g>` };
    }
  };

  // ------------------------------------------------------------------ LM35 temperature sensor (TO-92 package, no brand logo)
  // Drawn from the front with the FLAT face towards the viewer and the leads pointing down, seen slightly from above so
  // the D-shaped top shows. Body about 4.3 mm wide, 3 leads at 1.27 mm pitch. Pinout (TI datasheet, pin 1-2-3; flat face
  // towards you, left to right): +VS (power), VOUT (output), GND. Drawn at 56 px/mm (leads shortened).
  // c.warm: amber heat waves rising above it (c.space: keep that space empty, to match a warm one side by side). c.xray: see-through body showing the silicon chip (die, enlarged) on the
  // middle lead with bond wires to the outer leads and two transistor marks on it (a teaching view, not to scale).
  P.lm35 = {
    name: 'Temperature sensor', fitW: 470, fitH: 560,
    big(c) {
      const k = 56, W2 = 480, cx = W2 / 2, bw = 4.3 * k, bh = 4.8 * k, ry = 36, p = 1.27 * k, lw = 22, ll = 320;
      const x0 = cx - bw / 2, y0 = c.warm || c.space ? 190 : 60, fy = y0 + ry, by = fy + bh;
      let s = '';
      if (c.warm) [-1, 0, 1].forEach(i => { const x = cx + i * 80;
        s += `<path d="M${x},${y0 - 20} q-22,-30 0,-60 q22,-30 0,-60 q-22,-30 0,-60" fill="none" stroke="#ff9a1f" stroke-width="9" stroke-linecap="round" opacity="${i ? .55 : .8}"/>`; });
      // leads
      [-1, 0, 1].forEach(i => s += `<rect x="${cx + i * p - lw / 2}" y="${by - 10}" width="${lw}" height="${ll}" rx="4" fill="url(#gLeadV)" stroke="#6d737a" stroke-width="2"/>`);
      const op = c.xray ? .42 : 1;
      // body: flat front face + D-shaped top (flat edge at the front, round back)
      s += `<path d="M${x0},${fy} L${x0 + bw},${fy} L${x0 + bw},${by - 8} Q${x0 + bw},${by} ${x0 + bw - 8},${by} L${x0 + 8},${by} Q${x0},${by} ${x0},${by - 8} Z" fill="#23272e" fill-opacity="${op}" stroke="#4a515c" stroke-width="3"/>
        <path d="M${x0},${fy} A${bw / 2},${ry} 0 0 1 ${x0 + bw},${fy} Z" fill="#3a414c" fill-opacity="${op}" stroke="#4a515c" stroke-width="3"/>
        <rect x="${x0}" y="${fy}" width="${bw}" height="${bh}" fill="url(#gShine)" opacity=".25"/>`;
      if (!c.xray) s += `<text x="${cx}" y="${fy + bh * .45}" font-size="40" fill="#9aa0a8" text-anchor="middle" font-family="Nunito" font-weight="800">${esc(c.label || 'LM35')}</text>`;
      let die = [cx, fy + bh * .45];
      if (c.xray) {
        // lead frame inside: the middle lead widens into a pad that carries the chip; bond wires to the outer leads
        const dy = fy + bh * .3, ds = 96;
        s += `<rect x="${cx - lw / 2}" y="${dy + ds - 10}" width="${lw}" height="${by - dy - ds + 10}" fill="url(#gLeadV)"/>
          <rect x="${cx - 62}" y="${dy - 12}" width="124" height="${ds + 24}" rx="6" fill="url(#gSilver)" opacity=".9"/>
          <rect x="${cx - p - lw / 2}" y="${by - 70}" width="${lw}" height="72" fill="url(#gLeadV)"/>
          <rect x="${cx + p - lw / 2}" y="${by - 70}" width="${lw}" height="72" fill="url(#gLeadV)"/>
          <rect x="${cx - ds / 2}" y="${dy}" width="${ds}" height="${ds}" rx="4" fill="#4d5f78" stroke="#c79a2e" stroke-width="3"/>
          <path d="M${cx - 36},${dy + 20} Q${cx - p + 8},${dy + 40} ${cx - p},${by - 66} M${cx + 36},${dy + 20} Q${cx + p - 8},${dy + 40} ${cx + p},${by - 66}" fill="none" stroke="url(#gGold)" stroke-width="3"/>`;
        // two transistor marks on the chip (NPN style: base bar, collector and emitter lines, emitter arrow)
        [-1, 1].forEach(i => { const tx = cx + i * 22, ty = dy + ds / 2;
          s += `<g stroke="#e8edf3" stroke-width="3" fill="none"><path d="M${tx - 8},${ty - 14} L${tx - 8},${ty + 14} M${tx - 8},${ty - 5} L${tx + 8},${ty - 16} M${tx - 8},${ty + 5} L${tx + 8},${ty + 16}"/>
            <path d="M${tx + 8},${ty + 16} l-9,-1 M${tx + 8},${ty + 16} l-3,-8"/></g>`; });
        die = [cx + ds / 2, dy + ds / 2];
      }
      const legEnd = by - 10 + ll;
      return { w: W2, h: legEnd + 20, svg: s, anchors: { body: [cx, fy + bh / 2], face: [x0 + bw, fy + bh * .35], top: [cx, Math.max(10, y0 - 200)],
        die, chip: die, vs: [cx - p, legEnd - 30], vout: [cx, legEnd - 10], gnd: [cx + p, legEnd - 30], heat: [cx + 80, y0 - 100] } };
    }
  };

  // ------------------------------------------------------------------ desk fan (the everyday object the sensor controls)
  // Front view: round wire guard with spokes, three blades, hub, neck and round base with a small power light.
  // c.on: blades shown spinning (faint motion ring) and the power light lit (amber).
  P.desk_fan = {
    name: 'Fan', fitW: 470, fitH: 700,
    big(c) {
      const W2 = 560, cx = 280, cy = 270, R = 240;
      let s = `<rect x="${cx - 18}" y="${cy + 40}" width="36" height="${420 - 40}" rx="10" fill="#d9dee5" stroke="#8a9099" stroke-width="3"/>
        <ellipse cx="${cx}" cy="${cy + 430}" rx="180" ry="46" fill="#c9ced6" stroke="#8a9099" stroke-width="3"/>
        <ellipse cx="${cx}" cy="${cy + 420}" rx="180" ry="42" fill="#eef1f5" stroke="#8a9099" stroke-width="3"/>
        <rect x="${cx + 80}" y="${cy + 408}" width="40" height="18" rx="6" fill="#6d737a"/>`;
      if (c.on) s += `<circle cx="${cx - 100}" cy="${cy + 418}" r="26" fill="url(#gGlow)"/>`;
      s += `<circle cx="${cx - 100}" cy="${cy + 418}" r="9" fill="${c.on ? '#ffb347' : '#7a8087'}"/>`;
      // motor housing behind the hub
      s += `<circle cx="${cx}" cy="${cy}" r="70" fill="#b9bec6"/>`;
      // blades
      const rot = c.on ? 25 : 0;
      for (let i = 0; i < 3; i++) s += `<g transform="rotate(${i * 120 + rot} ${cx} ${cy})"><path d="M${cx},${cy} C${cx - 95},${cy - 60} ${cx - 90},${cy - 205} ${cx},${cy - 210} C${cx + 70},${cy - 205} ${cx + 55},${cy - 70} ${cx},${cy} Z" fill="#cfe3f5" fill-opacity=".9" stroke="#7f9ab3" stroke-width="3"/></g>`;
      if (c.on) s += `<circle cx="${cx}" cy="${cy}" r="150" fill="none" stroke="#ffffff" stroke-opacity=".10" stroke-width="110"/>`;
      s += `<circle cx="${cx}" cy="${cy}" r="42" fill="#eef1f5" stroke="#8a9099" stroke-width="3"/><circle cx="${cx}" cy="${cy}" r="14" fill="#9aa3ad"/>`;
      // wire guard
      [R, R * .72, R * .44].forEach(r => s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#c9ced6" stroke-width="${r === R ? 10 : 4}" opacity=".9"/>`);
      for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8;
        s += `<line x1="${cx + 48 * Math.cos(a)}" y1="${cy + 48 * Math.sin(a)}" x2="${cx + R * Math.cos(a)}" y2="${cy + R * Math.sin(a)}" stroke="#c9ced6" stroke-width="3" opacity=".8"/>`; }
      return { w: W2, h: cy + 480, svg: s, anchors: { body: [cx, cy], blades: [cx, cy - 150], guard: [cx + R, cy], base: [cx, cy + 440],
        light: [cx - 100, cy + 418], top: [cx, 10] } };
    }
  };

  // ------------------------------------------------------------------ PIR motion sensor module (HC-SR501-style board, side view, no text or brand)
  // About 32 x 24 mm green board, seen edge-on at eye level: the white faceted Fresnel dome clipped on top, and on the
  // underside the 3 header pins (VCC, OUT, GND, 2.54 mm pitch) in the middle and the two trimmer potentiometers
  // (sensitivity, time) near the ends. Drawn at 14 px/mm.
  // c.open: dome removed, showing the pyroelectric sensor (round metal can with a dark window on top) standing on the board.
  // c.ir: yellow wavy infrared arrows coming down into the dome (or the sensor). c.heat: warm glow on the sensor window.
  // No schematic symbol.
  function pirWave(x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, nx = -uy, ny = ux, n = 5;
    let d = `M${x0},${y0}`;
    for (let i = 1; i <= n * 2; i++) { const t = i / (n * 2) * (L - 34), a = (i % 2 ? 1 : -1) * 13;
      d += ` Q${x0 + ux * (t - L / (n * 4)) + nx * a},${y0 + uy * (t - L / (n * 4)) + ny * a} ${x0 + ux * t},${y0 + uy * t}`; }
    const hx = x0 + ux * (L - 34), hy = y0 + uy * (L - 34);
    return `<path d="${d}" fill="none" stroke="#FFD400" stroke-width="7" stroke-linecap="round"/>
      <path d="M${hx + nx * 18},${hy + ny * 18} L${x1},${y1} L${hx - nx * 18},${hy - ny * 18} Z" fill="#FFD400"/>`;
  }
  P.pir_module = {
    name: 'PIR motion sensor', fitW: 620, fitH: 760,
    big(c) {
      const k = 14, W2 = 600, bw = 32 * k, bt = 26, bx = (W2 - bw) / 2, cx = W2 / 2;
      const T = c.ir ? 230 : 40, rx = 11.5 * k, ry = 11.8 * k, skH = 3 * k, skW = 24 * k;
      const yb = T + ry, by = yb + skH; // dome base line, board top
      let s = '';
      let sensorA = [cx, by - 60], windowA = [cx, by - 70], domeA = [cx + rx * .7, yb - ry * .7];
      if (!c.open) {
        // square skirt of the lens, clipped onto the board
        s += `<rect x="${cx - skW / 2}" y="${yb}" width="${skW}" height="${skH}" rx="4" fill="#ecebe4" stroke="#a9a69c" stroke-width="3"/>
          <rect x="${cx - skW / 2}" y="${yb}" width="${skW}" height="${skH}" rx="4" fill="url(#gCyl)" opacity=".6"/>`;
        // faceted hemisphere (a Fresnel lens made of many small facets)
        const cp = id('pd'), dome = `M${cx - rx},${yb} A${rx},${ry} 0 0 1 ${cx + rx},${yb} Z`;
        if (c.heat) s += `<circle cx="${cx}" cy="${yb - ry * .35}" r="${rx * 1.25}" fill="url(#gGlow)" opacity=".45"/>`;
        s += `<clipPath id="${cp}"><path d="${dome}"/></clipPath>
          <path d="${dome}" fill="#f4f2ec"/>
          <g clip-path="url(#${cp})" stroke="#bdb9ae" stroke-width="3" fill="none">`;
        [0.26, 0.5, 0.71, 0.87, 0.97].forEach(f => s += `<path d="M${cx + f * rx},${yb} A${f * rx},${ry} 0 0 0 ${cx},${yb - ry} A${f * rx},${ry} 0 0 0 ${cx - f * rx},${yb}"/>`);
        [0.22, 0.44, 0.64, 0.82, 0.94].forEach(f => { const w = rx * Math.sqrt(1 - f * f); s += `<path d="M${cx - w},${yb - f * ry} L${cx + w},${yb - f * ry}"/>`; });
        s += `</g>
          <path d="${dome}" fill="url(#gCyl)" opacity=".55"/>
          <ellipse cx="${cx - rx * .38}" cy="${yb - ry * .62}" rx="${rx * .18}" ry="${ry * .1}" fill="#fff" opacity=".55"/>
          <path d="${dome}" fill="none" stroke="#9c998f" stroke-width="4"/>`;
      } else {
        // pyroelectric sensor: round metal can (about 9 mm) standing on the board, dark window on top
        const cw = 9.2 * k, chh = 4.6 * k, x0 = cx - cw / 2, y0 = by - chh, er = cw * .16;
        if (c.heat) s += `<circle cx="${cx}" cy="${y0}" r="${cw * 1.1}" fill="url(#gGlow)" opacity=".8"/>`;
        s += `<rect x="${x0 - 8}" y="${by - 14}" width="${cw + 16}" height="14" rx="4" fill="url(#gSilver)" stroke="#5d636b" stroke-width="2"/>
          <path d="M${x0},${y0} L${x0},${by - 14} L${x0 + cw},${by - 14} L${x0 + cw},${y0} Z" fill="url(#gSilver)" stroke="#5d636b" stroke-width="2"/>
          <path d="M${x0},${y0} L${x0},${by - 14} L${x0 + cw},${by - 14} L${x0 + cw},${y0} Z" fill="url(#gCyl)"/>
          <ellipse cx="${cx}" cy="${y0}" rx="${cw / 2}" ry="${er}" fill="#d3d8de" stroke="#5d636b" stroke-width="2"/>
          <rect x="${cx - cw * .28}" y="${y0 - er * .45}" width="${cw * .56}" height="${er * .9}" rx="3" fill="#2a2522" stroke="#15110f" stroke-width="2"/>`;
        sensorA = [x0 + cw + 8, by - chh / 2]; windowA = [cx, y0 - er]; domeA = windowA;
      }
      // infrared arriving from above
      if (c.ir) {
        const tgt = c.open ? [cx, by - 4.6 * k - 20] : [cx, yb - ry - 8];
        [[-210, -200, -46], [0, -215, 0], [210, -200, 46]].forEach(([dx, dy, tx]) =>
          s += pirWave(tgt[0] + dx, tgt[1] + dy, tgt[0] + tx * (c.open ? .6 : 1.6), tgt[1] + (tx ? (c.open ? 6 : 34) : 0)));
      }
      // board, edge-on (green PCB with a lighter top edge)
      s += `<rect x="${bx}" y="${by}" width="${bw}" height="${bt}" rx="4" fill="#1d7a3c" stroke="#0f4a23" stroke-width="3"/>
        <rect x="${bx}" y="${by}" width="${bw}" height="6" rx="3" fill="#3fa45f" opacity=".8"/>`;
      // underside: 3 header pins in the middle
      const p = 2.54 * k, hy = by + bt, hh = 2.5 * k, pl = 6 * k, px0 = cx - p;
      s += `<rect x="${px0 - p / 2}" y="${hy}" width="${3 * p}" height="${hh}" rx="3" fill="#16191e" stroke="#2c323b" stroke-width="2"/>`;
      for (let i = 0; i < 3; i++) s += `<rect x="${px0 + i * p - 5}" y="${hy + hh - 2}" width="10" height="${pl}" rx="2" fill="url(#gLeadV)" stroke="#6d737a" stroke-width="1"/>`;
      // underside: two trimmer potentiometers (orange body, white adjuster with a cross slot)
      const potW = 6.5 * k, potH = 4.2 * k, pots = [bx + 50, bx + bw - 50 - potW];
      pots.forEach(x => s += `<rect x="${x}" y="${hy}" width="${potW}" height="${potH}" rx="6" fill="#f08a24" stroke="#9a4f0c" stroke-width="3"/>
        <rect x="${x + potW * .22}" y="${hy + potH - 10}" width="${potW * .56}" height="22" rx="5" fill="#f1f1f1" stroke="#9aa3ad" stroke-width="2"/>
        <path d="M${x + potW / 2 - 14},${hy + potH + 1} L${x + potW / 2 + 14},${hy + potH + 1}" stroke="#6d737a" stroke-width="4" stroke-linecap="round"/>`);
      // a small chip on the underside between the left pot and the header
      s += `<rect x="${bx + 50 + potW + 18}" y="${hy}" width="${px0 - p / 2 - (bx + 50 + potW + 18) - 14}" height="22" rx="3" fill="#1b1e23" stroke="#4a515c" stroke-width="2"/>`;
      const pinY = hy + hh + pl;
      const h = pinY + 40;
      return { w: W2, h, svg: s, anchors: { body: [cx, by + bt / 2], dome: domeA, lens: domeA, sensor: sensorA, window: windowA,
        board: [bx + bw, by + bt / 2], pins: [cx, pinY], vcc: [px0, pinY], out: [px0 + p, pinY], gnd: [px0 + 2 * p, pinY],
        pot_s: [pots[0], hy + potH / 2], pot_t: [pots[1] + potW, hy + potH / 2], range: [pots[0], hy + potH / 2], time: [pots[1] + potW, hy + potH / 2],
        ir: [cx + 205, T - 185], top: [cx, Math.max(10, T - 200)] } };
    }
  };

  // ------------------------------------------------------------------ pyroelectric sensor, top view (no text or brand)
  // The round metal can (about 9 mm across, with its small tab) seen from above: a dark rectangular window (the infrared
  // filter) and, behind it, two sensing elements side by side. c.heat: 'left' | 'right' | 'both' warms that element
  // (amber glow). c.ir: yellow wavy infrared arrows coming in. Drawn at 40 px/mm. No schematic symbol.
  P.pir_element = {
    name: 'Pyroelectric sensor', fitW: 620, fitH: 620,
    big(c) {
      const k = 40, W2 = 600, R = 4.6 * k, cx = W2 / 2, cy = (c.ir ? 240 : 40) + R;
      let s = '';
      // tab (at about 45 degrees, as on TO-5 style cans)
      const ta = Math.PI * .75, tx = cx + Math.cos(ta) * (R + 10), ty = cy + Math.sin(ta) * (R + 10);
      s += `<rect x="${tx - 22}" y="${ty - 14}" width="44" height="28" rx="4" fill="url(#gSilver)" stroke="#5d636b" stroke-width="2" transform="rotate(${ta * 180 / Math.PI} ${tx} ${ty})"/>`;
      s += `<circle cx="${cx}" cy="${cy}" r="${R + 10}" fill="#9aa1a9" stroke="#5d636b" stroke-width="3"/>
        <circle cx="${cx}" cy="${cy}" r="${R - 8}" fill="url(#gSilver)" stroke="#6d737a" stroke-width="2"/>
        <circle cx="${cx}" cy="${cy}" r="${R - 8}" fill="url(#gShine)" opacity=".4"/>`;
      // window and two elements
      const ww = 4.4 * k, wh = 3.4 * k, ew = 1.0 * k, eh = 2.2 * k, gap = 1.0 * k;
      s += `<rect x="${cx - ww / 2}" y="${cy - wh / 2}" width="${ww}" height="${wh}" rx="8" fill="#231f1d" stroke="#0f0c0b" stroke-width="3"/>`;
      const hl = c.heat === 'left' || c.heat === 'both', hr = c.heat === 'right' || c.heat === 'both';
      const ex = [cx - gap / 2 - ew, cx + gap / 2];
      [[ex[0], hl], [ex[1], hr]].forEach(([x, hot]) => {
        if (hot) s += `<circle cx="${x + ew / 2}" cy="${cy}" r="${eh * .9}" fill="url(#gGlow)"/>`;
        s += `<rect x="${x}" y="${cy - eh / 2}" width="${ew}" height="${eh}" rx="4" fill="${hot ? '#ffb347' : '#6b5a3a'}" stroke="${hot ? '#ffd9a0' : '#3c3220'}" stroke-width="3"/>`; });
      s += `<rect x="${cx - ww / 2}" y="${cy - wh / 2}" width="${ww}" height="${wh}" rx="8" fill="url(#gShine)" opacity=".35"/>`;
      if (c.ir) [[-170, -230, -40], [0, -240, 0], [170, -230, 40]].forEach(([dx, dy, t]) => s += pirWave(cx + dx, cy - R + dy + 40, cx + t, cy - R - 24));
      return { w: W2, h: cy + R + 50, svg: s, anchors: { body: [cx, cy], can: [cx + R + 10, cy], window: [cx, cy - wh / 2],
        half_l: [ex[0], cy], half_r: [ex[1] + ew, cy], left: [ex[0], cy], right: [ex[1] + ew, cy], elements: [cx, cy + eh / 2],
        ir: [cx + 200, cy - R - 160], top: [cx, Math.max(10, cy - R - 200)] } };
    }
  };

  // ------------------------------------------------------------------ HC-SR04 ultrasonic module (front view, no brand text)
  // Datasheet: 45 x 20 x 15 mm board, 5 V, pins Vcc Trig Echo GND. Two round ultrasonic transducers (silver can, mesh
  // front), a crystal between them at the top, and 4 header pins (2.54 mm pitch) at the bottom edge between the cans.
  // Drawn at 16 px/mm. c.waves: yellow sound arcs rising from the board. No schematic symbol.
  function hcsr04(c, x0, y0, k) {
    const bw = 45 * k, bh = 20 * k, mx = x0 + bw / 2, cy = y0 + 9 * k, R = 8 * k, mp = id('us');
    let s = `<defs><pattern id="${mp}" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#3a3f47"/>
        <path d="M0,0 L8,8 M8,0 L0,8" stroke="#6f7782" stroke-width="1.4"/></pattern></defs>`;
    // header pins pointing down out of the bottom edge (drawn first, behind the board)
    const p = 2.54 * k, px0 = mx - 1.5 * p, hy = y0 + bh - 1.6 * k;
    for (let i = 0; i < 4; i++) s += `<rect x="${px0 + i * p - 5}" y="${hy}" width="10" height="${9 * k}" rx="2" fill="url(#gLeadV)" stroke="#6d737a" stroke-width="1"/>`;
    s += `<rect x="${x0}" y="${y0}" width="${bw}" height="${bh}" rx="${1.2 * k}" fill="#1f5fb8" stroke="#163f7a" stroke-width="5"/>
      <rect x="${x0}" y="${y0}" width="${bw}" height="${bh}" rx="${1.2 * k}" fill="url(#gShine)" opacity=".22"/>`;
    [[x0 + 1.8 * k, y0 + 1.8 * k], [x0 + bw - 1.8 * k, y0 + 1.8 * k], [x0 + 1.8 * k, y0 + bh - 1.8 * k], [x0 + bw - 1.8 * k, y0 + bh - 1.8 * k]].forEach(([x, y]) =>
      s += `<circle cx="${x}" cy="${y}" r="${0.9 * k}" fill="#c9ced6" stroke="#8a9099" stroke-width="2"/><circle cx="${x}" cy="${y}" r="${0.55 * k}" fill="#0A0E14"/>`);
    // black plastic header strip on the board edge
    s += `<rect x="${px0 - p / 2}" y="${hy - p / 2 + 4}" width="${4 * p}" height="${p}" rx="3" fill="#16191e"/>`;
    for (let i = 0; i < 4; i++) s += `<circle cx="${px0 + i * p}" cy="${hy + 4}" r="7" fill="#e8c96a" stroke="#9c8030" stroke-width="2"/>`;
    // silkscreen pin names (rotated) above the header
    ['Vcc', 'Trig', 'Echo', 'Gnd'].forEach((t, i) => s += `<text transform="translate(${px0 + i * p + 6},${hy - p / 2 - 6}) rotate(-90)" font-family="Nunito" font-weight="800" font-size="19" fill="#e8edf3" opacity=".85">${t}</text>`);
    // crystal (HC-49 style, silver oval can) at the top, between the transducers
    s += `<rect x="${mx - 3.6 * k}" y="${y0 + 1.4 * k}" width="${7.2 * k}" height="${3 * k}" rx="${1.5 * k}" fill="url(#gSilver)" stroke="#5d636b" stroke-width="2"/>`;
    // the two transducers
    [mx - 12 * k, mx + 12 * k].forEach(tx => {
      s += `<circle cx="${tx}" cy="${cy}" r="${R + 4}" fill="#000" opacity=".25"/>
        <circle cx="${tx}" cy="${cy}" r="${R}" fill="url(#gSilver)" stroke="#5d636b" stroke-width="3"/>
        <circle cx="${tx}" cy="${cy}" r="${R - 1.1 * k}" fill="#22262c" stroke="#8a9099" stroke-width="2"/>
        <circle cx="${tx}" cy="${cy}" r="${R - 1.7 * k}" fill="url(#${mp})"/>
        <circle cx="${tx}" cy="${cy}" r="${R - 1.7 * k}" fill="url(#gShine)" opacity=".45"/>
        <circle cx="${tx}" cy="${cy}" r="${1.2 * k}" fill="#2a2e35" stroke="#8a9099" stroke-width="1.5"/>`;
    });
    return { svg: s, w: bw, h: bh + 7.4 * k, eye1: [mx - 12 * k, cy], eye2: [mx + 12 * k, cy], eyes: [mx, cy - R * .6], eye1_top: [mx - 12 * k, cy - R + 0.6 * k], eye2_top: [mx + 12 * k, cy - R + 0.6 * k], crystal: [mx, y0 + 1.4 * k],
      board: [x0 + bw, y0 + bh / 2], vcc: [px0, hy + 9 * k], trig: [px0 + p, hy + 9 * k], echo_pin: [px0 + 2 * p, hy + 9 * k], gnd: [px0 + 3 * p, hy + 9 * k],
      pins: [mx, hy + 9 * k] };
  }
  P.hc_sr04 = {
    name: 'Ultrasonic sensor', fitW: 900, fitH: 560,
    big(c) {
      const k = 16, W2 = 45 * k + 60, top = c.waves ? 230 : 20, x0 = 30;
      const m = hcsr04(c, x0, top, k);
      let s = '';
      if (c.waves) [90, 150, 210].forEach((rr, i) => s += `<path d="M${W2 / 2 - rr * 1.6},${top - 14} A${rr * 1.6},${rr} 0 0 1 ${W2 / 2 + rr * 1.6},${top - 14}"
          fill="none" stroke="#FFD400" stroke-width="${9 - i * 2}" stroke-linecap="round" opacity="${.9 - i * .25}"/>`);
      s += m.svg;
      return { w: W2, h: top + m.h + 20, svg: s, anchors: { body: [W2 / 2, top + 160], eye1: m.eye1, eye2: m.eye2, eyes: m.eyes, eye1_top: m.eye1_top, eye2_top: m.eye2_top,
        crystal: m.crystal, board: m.board, vcc: m.vcc, trig: m.trig, echo_pin: m.echo_pin, gnd: m.gnd, pins: m.pins,
        waves: [W2 / 2 + 200, top - 150], top: [W2 / 2, 10] } };
    }
  };

  // ------------------------------------------------------------------ ultrasonic echo path (teaching diagram, top view)
  // The sensor (board edge-on, two transducer cans facing right) on the left, a wall on the right.
  // Yellow arcs = the sound going out from one can to the wall; white arcs = the echo coming back to the other can.
  // c.stage: 'send' (only the outgoing sound) or 'both' (default). c.near: the wall is closer. c.dim: a dimension line
  // along the bottom marks the distance sensor -> wall. No symbol.
  P.echo_path = {
    name: 'Echo path', fitW: 900, fitH: 560,
    big(c) {
      const w = 900, h = 560, k = 7, bx = 40, by = 110, bh = 45 * k, cyl = 84, cw = 16 * k;
      const yA = by + bh / 2 - 12 * k, yB = by + bh / 2 + 12 * k, face = bx + 22 + cyl, wx = c.near ? 560 : 770, both = c.stage !== 'send';
      let s = `<rect x="${bx}" y="${by}" width="22" height="${bh}" rx="5" fill="#1f5fb8" stroke="#163f7a" stroke-width="4"/>`;
      [yA, yB].forEach(y => s += `<rect x="${bx + 22}" y="${y - cw / 2}" width="${cyl}" height="${cw}" rx="10" fill="url(#gSilver)" stroke="#5d636b" stroke-width="3"/>
        <rect x="${face - 12}" y="${y - cw / 2 + 8}" width="12" height="${cw - 16}" rx="4" fill="#3a3f47"/>`);
      // wall (bricks)
      s += `<rect x="${wx}" y="50" width="90" height="440" rx="6" fill="#7a5a48" stroke="#4a3428" stroke-width="4"/>`;
      for (let y = 50, r = 0; y < 490; y += 44, r++) {
        s += `<line x1="${wx}" y1="${y}" x2="${wx + 90}" y2="${y}" stroke="#4a3428" stroke-width="3"/>`;
        s += `<line x1="${wx + (r % 2 ? 30 : 60)}" y1="${y}" x2="${wx + (r % 2 ? 30 : 60)}" y2="${Math.min(490, y + 44)}" stroke="#4a3428" stroke-width="3"/>`;
      }
      const arcs = (x0, x1, y, dir, col) => { let o = ''; for (let i = 1; i <= 3; i++) { const x = x0 + (x1 - x0) * i / 4, r = 46;
        o += `<path d="M${x},${y - r} A${r * .55},${r} 0 0 ${dir > 0 ? 1 : 0} ${x},${y + r}" fill="none" stroke="${col}" stroke-width="7" stroke-linecap="round" opacity="${.55 + i * .15}"/>`; } return o; };
      s += `<line x1="${face + 10}" y1="${yA}" x2="${wx - 14}" y2="${yA}" stroke="#FFD400" stroke-width="4" stroke-dasharray="14 12" opacity=".7"/>
        <path d="M${wx - 30},${yA - 14} L${wx - 8},${yA} L${wx - 30},${yA + 14} Z" fill="#FFD400"/>` + arcs(face, wx, yA, 1, '#FFD400');
      if (both) s += `<line x1="${wx - 10}" y1="${yB}" x2="${face + 16}" y2="${yB}" stroke="#ffffff" stroke-width="4" stroke-dasharray="14 12" opacity=".7"/>
        <path d="M${face + 30},${yB - 14} L${face + 8},${yB} L${face + 30},${yB + 14} Z" fill="#ffffff"/>` + arcs(wx, face, yB, -1, '#ffffff');
      // dimension line sensor face -> wall (only when c.dim)
      const dy = 530;
      if (c.dim) s += `<path d="M${face},${dy - 18} L${face},${dy + 18} M${wx},${dy - 18} L${wx},${dy + 18} M${face + 4},${dy} L${wx - 4},${dy}" stroke="#c9d2dd" stroke-width="4"/>
        <path d="M${face + 22},${dy - 11} L${face + 4},${dy} L${face + 22},${dy + 11} M${wx - 22},${dy - 11} L${wx - 4},${dy} L${wx - 22},${dy + 11}" stroke="#c9d2dd" stroke-width="4" fill="none"/>`;
      const mid = (face + wx) / 2;
      return { w, h, svg: s, anchors: { body: [w / 2, h / 2], sensor: [bx + 11, by], ping: [mid, yA - 46], echo: [mid, yB + 46],
        wall: [wx + 45, 50], distance: [mid, dy + 10], top: [w / 2, 20] } };
    }
  };

  // ------------------------------------------------------------------ IR sensing helpers (hand, beams)
  // irHand: a cartoon hand seen from the side, palm down, fingertips at (x, y) pointing left, wrist and sleeve to the right.
  function irHand(x, y, s) {
    const sk = '#e8b48a', st = '#9c6a45';
    return `<g transform="translate(${x},${y}) scale(${s})">
      <rect x="262" y="-10" width="120" height="104" rx="14" fill="#2b60d8" stroke="#163f7a" stroke-width="5"/>
      <rect x="262" y="-10" width="120" height="104" rx="14" fill="url(#gShine)" opacity=".3"/>
      <rect x="110" y="0" width="172" height="84" rx="36" fill="${sk}" stroke="${st}" stroke-width="5"/>
      <rect x="0" y="10" width="170" height="60" rx="28" fill="${sk}" stroke="${st}" stroke-width="5"/>
      <path d="M22,26 L150,26 M18,40 L150,40 M22,54 L150,54" stroke="${st}" stroke-width="3" stroke-opacity=".55" stroke-linecap="round"/>
      <rect x="120" y="62" width="92" height="32" rx="16" fill="${sk}" stroke="${st}" stroke-width="5"/>
      <rect x="110" y="6" width="120" height="30" rx="15" fill="#fff" fill-opacity=".16"/></g>`;
  }
  // irArrow: dashed yellow ray from (x1,y1) to (x2,y2) with an arrow head at the end (the infrared light; real IR is invisible).
  function irArrow(x1, y1, x2, y2, op) {
    const a = Math.atan2(y2 - y1, x2 - x1), hl = 30, hw = 17;
    const bx = x2 - hl * Math.cos(a), by = y2 - hl * Math.sin(a);
    return `<g opacity="${op ?? 1}"><path d="M${x1},${y1} L${bx},${by}" stroke="#FFD400" stroke-width="8" stroke-dasharray="18 12" stroke-linecap="round" fill="none"/>
      <path d="M${x2},${y2} L${bx - hw * Math.sin(a)},${by + hw * Math.cos(a)} L${bx + hw * Math.sin(a)},${by - hw * Math.cos(a)} Z" fill="#FFD400"/></g>`;
  }

  // ------------------------------------------------------------------ automatic (sensor) tap over a wash basin, side view, no text or brand
  // A chrome tap body rising from the back of the basin with a curved spout; a small dark sensor window on the front of
  // the body. c.hand: a hand under the spout. c.water: water running from the spout. c.beam: the (invisible) infrared
  // light drawn as dashed yellow rays from the sensor (to the hand and back, if there is a hand). No symbol.
  P.ir_tap = {
    name: 'Sensor tap', fitW: 760, fitH: 760,
    big(c) {
      const W2 = 700, H = 760, hand = !!c.hand;
      let s = '';
      // basin: rim, inside and bowl
      s += `<path d="M40,560 Q60,740 350,748 Q640,740 660,560 Z" fill="#e3e8ee" stroke="#7d8896" stroke-width="5"/>
        <path d="M40,560 Q60,740 350,748 Q640,740 660,560 Z" fill="url(#gCyl)" opacity=".35"/>
        <ellipse cx="350" cy="560" rx="310" ry="58" fill="#f1f4f7" stroke="#7d8896" stroke-width="5"/>
        <ellipse cx="370" cy="570" rx="250" ry="38" fill="#b9c3cf"/>
        <ellipse cx="420" cy="580" rx="22" ry="8" fill="#6d7783"/>`;
      // tap body and spout (chrome)
      const bx = 130, bw = 76, btop = 250, bbot = 540;
      s += `<ellipse cx="${bx + bw / 2}" cy="${bbot}" rx="${bw / 2 + 22}" ry="16" fill="#8a9099" stroke="#5d636b" stroke-width="3"/>
        <path d="M${bx + bw / 2},${btop + 10} Q${bx + bw / 2},150 ${bx + bw / 2 + 110},150 L${bx + bw / 2 + 200},150 Q${bx + bw / 2 + 236},150 ${bx + bw / 2 + 236},186 L${bx + bw / 2 + 236},206"
          fill="none" stroke="#5d636b" stroke-width="62" stroke-linecap="butt"/>
        <path d="M${bx + bw / 2},${btop + 10} Q${bx + bw / 2},150 ${bx + bw / 2 + 110},150 L${bx + bw / 2 + 200},150 Q${bx + bw / 2 + 236},150 ${bx + bw / 2 + 236},186 L${bx + bw / 2 + 236},206"
          fill="none" stroke="#c9ced6" stroke-width="54" stroke-linecap="butt"/>
        <path d="M${bx + bw / 2 - 12},${btop + 10} Q${bx + bw / 2 - 12},138 ${bx + bw / 2 + 110},138 L${bx + bw / 2 + 200},138"
          fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="10" stroke-linecap="round"/>
        <rect x="${bx}" y="${btop}" width="${bw}" height="${bbot - btop}" fill="#c9ced6" stroke="#5d636b" stroke-width="4"/>
        <rect x="${bx}" y="${btop}" width="${bw}" height="${bbot - btop}" fill="url(#gCyl)"/>
        <rect x="${bx + bw / 2 + 236 - 34}" y="200" width="68" height="18" rx="6" fill="#8a9099" stroke="#5d636b" stroke-width="3"/>`;
      // sensor window on the front of the body
      const sx = bx + bw - 4, sy = 470;
      s += `<rect x="${sx - 20}" y="${sy - 34}" width="30" height="68" rx="12" fill="#14171c" stroke="#3a414c" stroke-width="3"/>
        <rect x="${sx - 14}" y="${sy - 26}" width="8" height="22" rx="4" fill="#fff" fill-opacity=".35"/>`;
      // hand under the spout
      const spx = bx + bw / 2 + 236, hy = 322, hx = 290, hs = 1.05;
      // water from the spout: onto the hand, or down into the basin
      if (c.water) {
        const wy2 = hand ? hy + 4 : 575;
        s += `<rect x="${spx - 14}" y="218" width="28" height="${wy2 - 218}" rx="12" fill="#9fd3f2" fill-opacity=".85"/>
          <rect x="${spx - 6}" y="226" width="6" height="${wy2 - 240}" rx="3" fill="#fff" fill-opacity=".6"/>`;
        [[-40, -14, 7], [36, -20, 6], [-24, -30, 5], [50, -4, 5]].forEach(([dx, dy, r]) =>
          s += `<circle cx="${spx + dx}" cy="${wy2 + dy}" r="${r}" fill="#9fd3f2"/>`);
      }
      if (hand) s += irHand(hx, hy, hs);
      if (c.beam) {
        if (hand) s += irArrow(sx + 14, sy - 22, hx + 52, hy + 82, 1) + irArrow(hx + 64, hy + 86, sx + 16, sy + 24, .75);
        else [50, 95, 140].forEach((r, i) => s += `<path d="M${sx + 10 + r * .5},${sy - r} A${r},${r} 0 0 1 ${sx + 10 + r * .5},${sy + r}" fill="none" stroke="#FFD400" stroke-width="7" stroke-linecap="round" stroke-dasharray="16 10" opacity="${.9 - i * .25}"/>`);
      }
      return { w: W2, h: H, svg: s, anchors: { body: [bx, 450], tap: [bx, 450], spout: [spx, 150], sensor: [sx + 10, sy], window: [sx + 10, sy],
        hand: [hx + 200, hy], water: [spx + 14, hand ? 270 : 420], basin: [640, 620], beam: hand ? [(hx + 64 + sx + 16) / 2, (hy + 86 + sy + 24) / 2] : [sx + 90, sy + 40], top: [W2 / 2, 40] } };
    }
  };

  // ------------------------------------------------------------------ IR obstacle sensor module (common hobby board, no text or brand)
  // Board about 14 x 31 mm (drawn upright): at the top edge an IR LED (clear) and a receiver (dark) stand side by side,
  // facing the same way; a blue trimmer potentiometer (sets the detection distance), an 8-pin comparator chip,
  // a power LED and an obstacle LED, and 3 header pins along the bottom (VCC, GND, OUT). Drawn at 14 px/mm.
  // c.on: power LED lit (red). c.detect: obstacle LED lit (green). c.hand: a hand held above the sensors.
  // c.beam: the infrared light as dashed yellow rays (up from the IR LED; with a hand, reflected back down to the receiver).
  P.ir_module = {
    name: 'IR sensor module', fitW: 640, fitH: 860,
    big(c) {
      const k = 14, W2 = 600, cx = W2 / 2, bw = 14 * k, bh = 31 * k, bx = cx - bw / 2;
      const top = c.hand ? 250 : (c.beam ? 170 : 20), base = top + 190, by = base + 40;
      let s = '';
      // the two 5 mm parts: IR LED (left, clear with a blue tint) and receiver (right, dark), legs down to the board
      const lx = cx - 52, rx = cx + 52, r = 35, dtop = base - 120;
      [[lx, 'rgba(190,215,255,.55)', '#7f9cc9'], [rx, '#1d2026', '#05070a']].forEach(([x, f, d]) => {
        s += `<rect x="${x - 14}" y="${base}" width="7" height="48" fill="url(#gLeadV)"/><rect x="${x + 7}" y="${base}" width="7" height="48" fill="url(#gLeadV)"/>
          <path d="M${x - r},${base - 10} L${x - r},${dtop + r} A${r},${r} 0 0 1 ${x + r},${dtop + r} L${x + r},${base - 10} Z" fill="${f}" stroke="${d}" stroke-width="3"/>
          <rect x="${x - r - 6}" y="${base - 12}" width="${2 * r + 12}" height="14" rx="3" fill="${f}" stroke="${d}" stroke-width="3"/>
          <rect x="${x - r}" y="${dtop + r}" width="${2 * r}" height="${base - 10 - dtop - r}" fill="url(#gCyl)" opacity=".6"/>
          <path d="M${x - 20},${dtop + 44} Q${x - 18},${dtop + 16} ${x + 2},${dtop + 10}" stroke="#fff" stroke-opacity=".5" stroke-width="6" fill="none" stroke-linecap="round"/>`;
      });
      // the IR LED's inner post and anvil, seen through its clear body
      s += `<path d="M${lx - 10},${base - 12} L${lx - 10},${dtop + 60} M${lx + 10},${base - 12} L${lx + 10},${dtop + 64} L${lx - 2},${dtop + 58}" stroke="#d9dde3" stroke-opacity=".7" stroke-width="4" fill="none"/>`;
      // board
      s += `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="10" fill="#1f5fb8" stroke="#163f7a" stroke-width="5"/>
        <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="10" fill="url(#gShine)" opacity=".22"/>
        <circle cx="${cx}" cy="${by + 150}" r="13" fill="#c9ced6" stroke="#8a9099" stroke-width="2"/><circle cx="${cx}" cy="${by + 150}" r="8" fill="#0A0E14"/>`;
      // solder pads of the two parts
      [lx - 10, lx + 10, rx - 10, rx + 10].forEach(x => s += `<circle cx="${x}" cy="${by + 14}" r="7" fill="#e8c96a" stroke="#9c8030" stroke-width="2"/>`);
      // trimmer potentiometer
      const px = cx, py = by + 70;
      s += `<rect x="${px - 30}" y="${py - 30}" width="60" height="60" rx="6" fill="#2b60d8" stroke="#163f7a" stroke-width="3"/>
        <circle cx="${px}" cy="${py}" r="20" fill="#f1f1f1" stroke="#9aa3ad" stroke-width="2"/>
        <path d="M${px - 12},${py} L${px + 12},${py} M${px},${py - 12} L${px},${py + 12}" stroke="#6d737a" stroke-width="5" stroke-linecap="round"/>`;
      // comparator chip (8-pin SOIC) on the left, small resistors, two LEDs on the right
      const chx = cx - 44, chy = by + 250;
      for (let i = 0; i < 4; i++) s += `<rect x="${chx - 24}" y="${chy - 24 + i * 16}" width="9" height="6" fill="#c9ced6"/><rect x="${chx + 15}" y="${chy - 24 + i * 16}" width="9" height="6" fill="#c9ced6"/>`;
      s += `<rect x="${chx - 16}" y="${chy - 32}" width="32" height="68" rx="3" fill="#1b1e23" stroke="#4a515c" stroke-width="2"/>
        <circle cx="${chx - 7}" cy="${chy - 22}" r="3" fill="#3a414c"/>`;
      [[cx + 20, by + 200], [cx + 62, by + 200], [cx - 40, by + 320]].forEach(([x, y]) =>
        s += `<rect x="${x - 12}" y="${y - 7}" width="24" height="14" rx="2" fill="#1b1e23" stroke="#c9ced6" stroke-width="2"/>`);
      const ledx = cx + 44, ly1 = by + 260, ly2 = by + 310;
      [[ly1, !!c.on, '#ff3b30', '#ff5a4f', '#7d2a2a'], [ly2, !!c.detect, '#3ddc68', '#5ff08a', '#14803a']].forEach(([y, lit, g, f, d]) => {
        if (lit) s += `<circle cx="${ledx}" cy="${y}" r="36" fill="${g}" opacity=".4"/>`;
        s += `<rect x="${ledx - 14}" y="${y - 8}" width="28" height="16" rx="3" fill="${lit ? f : '#eef2ee'}" stroke="${d}" stroke-width="2"/>`; });
      // 3 header pins along the bottom (2.54 mm pitch)
      const p = 2.54 * k, px0 = cx - p, hy = by + bh - 28;
      s += `<rect x="${px0 - p / 2}" y="${hy - p / 2}" width="${3 * p}" height="${p}" rx="3" fill="#16191e"/>`;
      for (let i = 0; i < 3; i++) s += `<rect x="${px0 + i * p - 5}" y="${hy - 5}" width="10" height="${28 + 46}" rx="2" fill="url(#gLeadV)" stroke="#6d737a" stroke-width="1"/>
        <circle cx="${px0 + i * p}" cy="${hy}" r="8" fill="#e8c96a" stroke="#9c8030" stroke-width="2"/>`;
      // hand and beams
      const hx = 100, hY = 40;
      if (c.hand) s += irHand(hx, hY, 1.05);
      if (c.beam) {
        if (c.hand) s += irArrow(lx, dtop - 8, lx - 6, hY + 104, 1) + irArrow(rx - 4, hY + 104, rx, dtop - 10, .75);
        else [50, 95, 140].forEach((rr, i) => s += `<path d="M${lx - rr},${dtop - 10 - rr * .25} A${rr},${rr * .8} 0 0 1 ${lx + rr},${dtop - 10 - rr * .25}" fill="none" stroke="#FFD400" stroke-width="7" stroke-linecap="round" stroke-dasharray="16 10" opacity="${.9 - i * .25}"/>`);
      }
      const h = by + bh + 60;
      return { w: W2, h, svg: s, anchors: { body: [cx, by + bh / 2], ir_led: [lx - r, dtop + 60], emitter: [lx - r, dtop + 60],
        receiver: [rx + r, dtop + 60], pot: [px + 30, py], chip: [chx - 16, chy], led: [ledx + 14, ly2], power_led: [ledx + 14, ly1],
        pins: [cx, hy + 60], vcc: [px0, hy + 60], gnd: [px0 + p, hy + 60], out: [px0 + 2 * p, hy + 60],
        hand: [hx + 250, hY], beam: [lx - 4, (dtop + hY + 100) / 2], top: [cx, Math.max(10, top - 20)] } };
    }
  };


  window.EPY_PARTS = P;
  window.EPY_DEFS = DEFS;
  window.EPY_esc = esc;
})();
