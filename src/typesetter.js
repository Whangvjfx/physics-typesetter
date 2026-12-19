import html2canvas from 'html2canvas';
import katex from 'katex';
import renderMathInElement from 'katex/contrib/auto-render';

/**
 * 显式预加载并解码所有变体手写字体与依赖字体，确保离线环境和 html2canvas 绝对使用真实手写字形
 */
export async function preloadHandwritingFonts() {
  const requiredFonts = [
    '21px MyHandwriting',
    '21px MyHandwriting-Var1',
    '21px MyHandwriting-Var2',
    '21px MyHandwriting-Var3',
    '21px MyHandwriting-Var4',
    '21px MyHandwriting-Var5',
    '21px UserFormula-Var1',
    '21px UserFormula-Var2',
    '21px UserFormula-Var3',
    '21px UserFormula-Var4',
    '21px UserFormula-Var5',
    '21px Caveat',
    '21px HandwritingGreek'
  ];
  try {
    await Promise.all(requiredFonts.map(f => document.fonts.load(f)));
  } catch (err) {
    console.warn('Font preload warning:', err);
  }
  await document.fonts.ready;
}

/**
 * 计算 KaTeX 公式真实的可视包围盒（所有 .base 片段的并集）
 */
function mathBox(el) {
  const parts = el.querySelectorAll('.katex-html > .base, .katex-html > .tag, .katex-html > .katex-base');
  if (!parts.length) return null;
  let top = Infinity, left = Infinity, right = -Infinity, bottom = -Infinity;
  parts.forEach(p => {
    const r = p.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return;
    top = Math.min(top, r.top);
    left = Math.min(left, r.left);
    right = Math.max(right, r.right);
    bottom = Math.max(bottom, r.bottom);
  });
  if (top === Infinity) return null;
  return { top, left, right, bottom };
}

/**
 * 【跨平台 60px 行高锁定核心】行内公式“零高度化”
 */
function neutralizeInlineMath(root) {
  const items = Array.from(root.querySelectorAll('.katex')).filter(el => !el.closest('.katex-display'));
  if (!items.length) return;

  // 阶段 0：禁止公式内部折行，并在公式开头插入零尺寸基线探针
  const recs = items.map(el => {
    el.style.whiteSpace = 'nowrap';
    const mark = document.createElement('span');
    mark.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline;';
    el.insertBefore(mark, el.firstChild);
    return { el, mark };
  });

  // 阶段 1：测量公式相对基线的偏移与宽度
  recs.forEach(r => {
    const baseline = r.mark.getBoundingClientRect().top;
    const elRect = r.el.getBoundingClientRect();
    const box = mathBox(r.el) || elRect;
    r.top0 = box.top - baseline;
    r.lx = box.left - elRect.left;
    r.width = Math.max(box.right, elRect.right) - elRect.left;
  });

  // 阶段 2：移除探针，装入零高度包裹层
  recs.forEach(r => {
    r.mark.remove();
    const wrap = document.createElement('span');
    wrap.className = 'kx-wrap';
    wrap.style.width = (Math.ceil(r.width * 100) / 100) + 'px';
    r.el.parentNode.insertBefore(wrap, r.el);
    wrap.appendChild(r.el);
    r.el.style.position = 'absolute';
    r.el.style.left = '0px';
    r.el.style.top = '0px';
    r.wrap = wrap;
  });

  // 阶段 3：校正绝对定位，使公式回到与原基线完全一致的位置
  recs.forEach(r => {
    const wr = r.wrap.getBoundingClientRect();
    const nb = mathBox(r.el) || r.el.getBoundingClientRect();
    r.left = r.lx - (nb.left - wr.left);
    r.top = r.top0 - (nb.top - wr.top);
  });
  recs.forEach(r => {
    r.el.style.left = r.left + 'px';
    r.el.style.top = r.top + 'px';
  });
}

/**
 * 【手写根号 5 套变体美化核心】复刻用户 iPad 亲笔手写的 5 种根号钩弧与横梁微弧形态，按禁忌序列轮换
 */
function beautifyRadicals(root) {
  const sqrtSvgs = root.querySelectorAll('.katex .sqrt .hide-tail svg');
  sqrtSvgs.forEach((svg, idx) => {
    const viewBox = svg.getAttribute('viewBox');
    if (!viewBox) return;
    const parts = viewBox.trim().split(/\s+/).map(Number);
    if (parts.length < 4) return;
    const H = parts[3];
    if (!H || isNaN(H)) return;

    const path = svg.querySelector('path');
    if (!path) return;

    const v = idx % 5;
    const r1 = (Math.sin(idx * 1.9 + 0.5)) * 4;
    const r2 = (Math.cos(idx * 2.3 + 1.1)) * 3;
    const topY = Math.round(95 + r1);
    const bottomY = Math.round(H - 38 + r2);
    const wA = Math.max(46, Math.round(H * 0.038));
    const isRed = Boolean(svg.closest('.highlight'));
    const inkColor = isRed ? '#d32f2f' : '#14161a';

    // 5 套源自用户 iPad 手写采样表 (Page 13 Row 7 & Page 11 Row 2) 的差异化根号钩弧 + 自然手写顶横梁波动
    let d;
    if (v === 0) {
      const sY = Math.round(H * 0.58);
      d = `M 235,${sY} Q 315,${Math.round(H * 0.74)} 425,${bottomY} Q 455,${bottomY} 535,${Math.round(H * 0.72)} T 940,${topY + Math.round(wA * 0.35)} Q 2200,${topY - wA} 4200,${topY - Math.round(wA * 0.65)} T 8500,${topY + Math.round(wA * 0.3)} L 400000,${topY}`;
    } else if (v === 1) {
      const sY = Math.round(H * 0.54);
      d = `M 195,${sY + 18} Q 250,${sY - 12} 295,${sY + 10} Q 360,${Math.round(H * 0.78)} 435,${bottomY + 4} Q 465,${bottomY + 4} 545,${Math.round(H * 0.75)} T 975,${topY + Math.round(wA * 0.25)} Q 2100,${topY - Math.round(wA * 0.9)} 3900,${topY - Math.round(wA * 0.4)} T 8200,${topY + Math.round(wA * 0.45)} L 400000,${topY}`;
    } else if (v === 2) {
      const sY = Math.round(H * 0.63);
      d = `M 265,${sY} L 440,${bottomY - 4} Q 465,${bottomY - 4} 525,${Math.round(H * 0.74)} L 925,${topY - 4} Q 1950,${topY + Math.round(wA * 0.85)} 3700,${topY + Math.round(wA * 0.2)} T 7800,${topY - Math.round(wA * 0.8)} L 400000,${topY}`;
    } else if (v === 3) {
      const sY = Math.round(H * 0.56);
      d = `M 225,${sY} Q 315,${Math.round(H * 0.76)} 455,${bottomY + 2} Q 485,${bottomY + 2} 560,${Math.round(H * 0.76)} T 995,${topY + 8} Q 2300,${topY + Math.round(wA * 0.75)} 4300,${topY - Math.round(wA * 0.75)} T 8800,${topY - Math.round(wA * 0.3)} L 400000,${topY}`;
    } else {
      const sY = Math.round(H * 0.60);
      d = `M 250,${sY} Q 330,${Math.round(H * 0.77)} 410,${bottomY - 2} Q 440,${bottomY - 2} 510,${Math.round(H * 0.71)} T 915,${topY + Math.round(wA * 0.4)} Q 2200,${topY - Math.round(wA * 0.95)} 4100,${topY - Math.round(wA * 0.55)} T 8400,${topY + Math.round(wA * 0.4)} L 400000,${topY}`;
    }

    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', inkColor);
    path.setAttribute('stroke-width', '44');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    path.style.setProperty('fill', 'none', 'important');
    path.style.setProperty('stroke', inkColor, 'important');
    path.style.setProperty('stroke-width', '44px', 'important');
    path.style.setProperty('stroke-linecap', 'round', 'important');
    path.style.setProperty('stroke-linejoin', 'round', 'important');
  });
}

/**
 * 【手写分数线 5 套变体引擎】提取自用户 iPad 亲笔手写横画采样 (Page 11 Row 2: 89. − 的 5 套真实运笔轨迹与粗细变化)
 * 1. 自动微扩紧凑行内分数（如 1/2, x/2）的上下间距，彻底杜绝分子分母压线；
 * 2. 将手写分数线精确定位在分子底边与分母顶边的几何正中；
 * 3. 采用显式像素尺寸与闭合变粗细墨迹轮廓 <svg><path fill="..."/></svg>，展现明显的手写拱度、S 波、顿笔与出锋，
 *    在 iOS WebKit / 浏览器预览与 html2canvas 光栅化中 100% 清晰稳定。
 */
function beautifyFractionLines(root, nonlinearIntensity = 0.60) {
  const fracLines = root.querySelectorAll('.katex .frac-line, .katex .overline .overline-line, .katex .underline .underline-line');
  if (!fracLines.length) return;

  const K = Math.max(0.2, Math.min(1.0, Number(nonlinearIntensity) ?? 0.60));
  const recentVars = [];
  let rngState = 0x5A3C9E17;
  const nextRand = () => {
    rngState ^= rngState << 13;
    rngState ^= rngState >>> 17;
    rngState ^= rngState << 5;
    return (rngState >>> 0) / 4294967296;
  };

  fracLines.forEach(fl => {
    const oldSvg = fl.querySelector('svg');
    if (oldSvg) oldSvg.remove();

    // 清除机械直线 border，保持原生 inline-block 零高度定位
    fl.classList.add('handwritten-frac');
    fl.style.setProperty('border', 'none', 'important');
    fl.style.setProperty('border-bottom', 'none', 'important');
    fl.style.setProperty('background', 'transparent', 'important');
    fl.style.setProperty('display', 'inline-block', 'important');
    fl.style.setProperty('width', '100%', 'important');
    fl.style.setProperty('height', '0px', 'important');
    fl.style.setProperty('min-height', '0px', 'important');
    fl.style.setProperty('position', 'relative', 'important');
    fl.style.setProperty('overflow', 'visible', 'important');
    fl.style.setProperty('vertical-align', 'baseline', 'important');
    fl.style.setProperty('opacity', '0.96', 'important');
  });
  // 批量读取，避免每插入一条 SVG 分数线后都重新布局整篇内容。
  const widths = Array.from(fracLines, fl => fl.getBoundingClientRect().width || fl.offsetWidth || 18);
  fracLines.forEach((fl, idx) => {
    const rawW = widths[idx];
    const w = Math.max(16, Math.round(rawW + 3));
    const svgH = 14;
    const cy = 7.0;
    const svgLeft = (rawW - w) * 0.5;
    // 补偿手写字体 (UserFormula-Var1..5) 在 html2canvas 下的基线落差 (+3.5px)，使分数线严丝合缝处于分子底与分母顶正中央
    let svgTop = -cy + 3.5;

    // 针对行内紧凑分数 (如 \frac{1}{2}, \frac{x}{2})，通过 KaTeX 原生 .vlist > span 的 top 属性微扩分子分母间距，彻底杜绝压线
    const isInlineMath = !fl.closest('.katex-display');
    const vlist = fl.closest('.vlist');
    if (vlist && fl.classList.contains('frac-line')) {
      const rows = Array.from(vlist.children).filter(el => el.tagName === 'SPAN' && !el.classList.contains('vlist-s'));
      if (rows.length >= 3) {
        const denRow = rows[0];
        const numRow = rows[rows.length - 1];
        if (isInlineMath) {
          if (numRow.style.top && !numRow.dataset.fracAdjusted) {
            numRow.style.top = `calc(${numRow.style.top} - 3.8px)`;
            numRow.dataset.fracAdjusted = '1';
          }
          if (denRow.style.top && !denRow.dataset.fracAdjusted) {
            denRow.style.top = `calc(${denRow.style.top} + 2.2px)`;
            denRow.dataset.fracAdjusted = '1';
          }
        } else {
          if (numRow.style.top && !numRow.dataset.fracAdjusted) {
            numRow.style.top = `calc(${numRow.style.top} - 1.6px)`;
            numRow.dataset.fracAdjusted = '1';
          }
          if (denRow.style.top && !denRow.dataset.fracAdjusted) {
            denRow.style.top = `calc(${denRow.style.top} + 1.4px)`;
            denRow.dataset.fracAdjusted = '1';
          }
        }
      }
    }

    // 5 套变体禁忌轮换（最近 3 条分数线绝不重复同一套笔迹）
    const allVars = [0, 1, 2, 3, 4];
    let cands = allVars.filter(v => !recentVars.includes(v));
    if (!cands.length) cands = allVars;
    const v = cands[Math.floor(nextRand() * cands.length)];
    recentVars.push(v);
    if (recentVars.length > 3) recentVars.shift();

    const isRed = Boolean(fl.closest('.highlight'));
    const inkColor = isRed ? '#d32f2f' : '#14161a';

    // 显著的手写拱度 (archA) 与自然腕部倾角 (slantA)，一眼告别印刷体直线，同时严格控制在净空内绝不碰字
    const archA = Math.min(2.25, Math.max(1.25, 0.88 + w * 0.017)) * (0.75 + 0.25 * K);
    const slantA = Math.min(2.10, Math.max(1.05, 0.72 + w * 0.015)) * (0.75 + 0.25 * K);
    const phase = (idx * 1.73 + v * 0.91);

    const N = 20;
    const upperPts = [];
    const lowerPts = [];
    const xStart = -0.4;
    const xSpan = w + 0.8;

    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = xStart + xSpan * t;

      // 5 套源自用户 iPad 手写采样的明显差异化横画轨迹（含拱背横、仰瓦横、S 波浪横、左顿右挑横、左沉右拱横）
      let dy = 0;
      if (v === 0) {
        // 变体 1：左端落笔微沉下弯，中后段向右上轻快挑出
        dy = slantA * (0.92 * (1 - t) - 1.02 * t) + archA * 0.85 * Math.sin(Math.PI * Math.pow(t, 0.68));
      } else if (v === 1) {
        // 变体 2：典型手写“弓背横”，全段明显向上拱起，右端微顿收笔
        dy = slantA * (0.78 * (1 - t) - 0.35 * t) - archA * 1.12 * Math.sin(Math.PI * Math.pow(t, 0.92));
      } else if (v === 2) {
        // 变体 3：手写“仰瓦横”，起笔微昂后中段自然下凹，尾端向右上扬起出锋
        dy = slantA * (-0.20 * (1 - t) - 0.96 * t) + archA * 1.08 * Math.sin(Math.PI * Math.pow(t, 0.85));
      } else if (v === 3) {
        // 变体 4：手腕连贯 S 型微波横画，左拱右凹再微挑
        dy = slantA * (0.52 * (1 - t) - 0.62 * t) - archA * 0.95 * Math.sin(2.0 * Math.PI * Math.pow(t, 0.90));
      } else {
        // 变体 5：左 1/3 落笔微顿下压，右 2/3 向上舒展拱起后收笔回顿
        dy = slantA * (0.62 * (1 - t) - 0.52 * t) + archA * 0.92 * Math.sin(1.85 * Math.PI * t + 0.15);
      }

      // 叠加细微运笔手震
      dy += 0.15 * Math.sin(t * Math.PI * 3.0 + phase);
      const y = cy + dy;

      // 模拟真实中性笔落笔顿笔、行笔微压与收笔出锋/回顿的粗细变化 r(t)
      const baseR = 0.92;
      const entryTaper = 0.48 + 0.52 * Math.min(1, t / 0.08);
      const entryPress = 0.22 * Math.exp(-Math.pow((t - 0.09) / 0.065, 2));
      const exitTaper = (v === 0 || v === 2 || v === 3)
        ? (0.26 + 0.74 * Math.min(1, (1 - t) / 0.18)) // 明显出锋尖尾收笔
        : (0.52 + 0.48 * Math.min(1, (1 - t) / 0.10) + 0.16 * Math.exp(-Math.pow((t - 0.91) / 0.055, 2))); // 顿驻圆润收笔
      const midMod = 1.0 + 0.11 * Math.sin(t * Math.PI * 2.2 + v * 1.3);

      const r = baseR * entryTaper * exitTaper * midMod + entryPress;
      upperPts.push(`${x.toFixed(2)},${(y - r).toFixed(2)}`);
      lowerPts.push(`${x.toFixed(2)},${(y + r).toFixed(2)}`);
    }

    // 构造首尾闭合的变粗细手写墨迹路径
    const dPath = `M ${upperPts[0]} L ${upperPts.slice(1).join(' L ')} L ${lowerPts.reverse().join(' L ')} Z`;

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('xmlns', svgNS);
    svg.setAttribute('class', 'handwritten-frac-svg');
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(svgH));
    svg.setAttribute('viewBox', `0 0 ${w} ${svgH}`);
    svg.style.cssText = `position:absolute !important; left:${svgLeft.toFixed(2)}px !important; top:${svgTop.toFixed(2)}px !important; width:${w}px !important; height:${svgH}px !important; overflow:visible !important; display:block !important; pointer-events:none !important;`;

    const pathEl = document.createElementNS(svgNS, 'path');
    pathEl.setAttribute('d', dPath);
    pathEl.setAttribute('fill', inkColor);
    pathEl.style.setProperty('fill', inkColor, 'important');
    pathEl.style.setProperty('stroke', 'none', 'important');

    svg.appendChild(pathEl);
    fl.appendChild(svg);
  });
}

/**
 * 【行级宏观书写流与行尾挤压】(Macro Line Flow & Right-Margin Cramping)
 * 1. 计算视觉行并在行内沿推进方向施加低频连贯基线微波 (振幅严格 <= 2.0px)
 * 2. 行尾边界心理挤压 (t > 0.82 渐进式微缩字距与展弦比，模拟人手临近右边界时的紧缩感)
 * 严格保持 zero layout box impact，所有偏移仅通过 transform 与 margin 实现，绝不改动 60px 行高
 */
function applyMacroLineDynamics(root, nonlinearIntensity = 0.60) {
  const K = Math.max(0.0, Math.min(1.0, Number(nonlinearIntensity) ?? 0.60));
  if (K <= 0.05) return;

  const chars = Array.from(root.querySelectorAll('.organic-char'));
  if (chars.length < 2) return;

  const rootRect = root.getBoundingClientRect();
  const charData = chars.map(el => {
    const r = el.getBoundingClientRect();
    return {
      el,
      left: r.left - rootRect.left,
      top: r.top - rootRect.top,
      width: r.width,
      height: r.height
    };
  });

  charData.sort((a, b) => a.top - b.top || a.left - b.left);

  const lines = [];
  let currentLine = [];
  let currentLineTop = -9999;

  charData.forEach(item => {
    if (Math.abs(item.top - currentLineTop) > 20) {
      if (currentLine.length > 0) {
        currentLine.sort((a, b) => a.left - b.left);
        lines.push(currentLine);
      }
      currentLine = [item];
      currentLineTop = item.top;
    } else {
      currentLine.push(item);
    }
  });
  if (currentLine.length > 0) {
    currentLine.sort((a, b) => a.left - b.left);
    lines.push(currentLine);
  }

  lines.forEach((lineChars, lineIdx) => {
    if (lineChars.length < 3) return;

    const minX = lineChars[0].left;
    const maxX = lineChars[lineChars.length - 1].left;
    const lineWidth = Math.max(80, maxX - minX);

    const theta1 = (lineIdx * 1.73 + 0.5) % (Math.PI * 2);
    const theta2 = (lineIdx * 2.41 + 1.2) % (Math.PI * 2);

    lineChars.forEach(item => {
      const t = Math.max(0.0, Math.min(1.0, (item.left - minX) / lineWidth));

      const rawWave = 1.2 * Math.sin(Math.PI * t + theta1) + 0.6 * Math.sin(2 * Math.PI * t + theta2);
      const deltaYWave = Math.max(-2.0, Math.min(2.0, rawWave * K));

      let crampScaleX = 1.0;
      let crampMarginR = 0.0;
      if (t > 0.82) {
        const u = (t - 0.82) / 0.18;
        crampMarginR = - (0.85 * K * u);
        crampScaleX = 1.0 - (0.045 * K * u);
      }

      const existingTransform = item.el.style.transform || '';
      let newTransform = existingTransform;
      if (existingTransform.includes('translateY(')) {
        newTransform = existingTransform.replace(/translateY\(([-0-9.]+)px\)/, (match, val) => {
          const combinedY = (parseFloat(val) + deltaYWave).toFixed(2);
          return `translateY(${combinedY}px)`;
        });
      } else {
        newTransform += ` translateY(${deltaYWave.toFixed(2)}px)`;
      }

      if (crampScaleX < 0.999) {
        newTransform += ` scaleX(${crampScaleX.toFixed(3)})`;
      }

      item.el.style.transform = newTransform;

      if (crampMarginR < -0.01) {
        const curMR = parseFloat(item.el.style.marginRight) || 0;
        item.el.style.marginRight = (curMR + crampMarginR).toFixed(2) + 'px';
      }
    });
  });
}

/**
 * 【纸张纤维毛细墨迹扩散滤镜】微观纸张物理质感
 */
function ensureInkBleedFilter(container, nonlinearIntensity = 0.60) {
  const K = Math.max(0.0, Math.min(1.0, Number(nonlinearIntensity) ?? 0.60));
  let filterSvg = document.getElementById('ink-bleed-defs');
  if (K <= 0.05) {
    if (filterSvg) filterSvg.remove();
    return;
  }
  if (!filterSvg) {
    filterSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    filterSvg.id = 'ink-bleed-defs';
    filterSvg.style.cssText = 'position:absolute; width:0; height:0; overflow:hidden; pointer-events:none;';
    filterSvg.innerHTML = `
      <defs>
        <filter id="handwriting-ink-bleed" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="2" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="${(0.32 * K).toFixed(2)}" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    `;
    container.insertBefore(filterSvg, container.firstChild);
  } else {
    const disp = filterSvg.querySelector('feDisplacementMap');
    if (disp) disp.setAttribute('scale', (0.32 * K).toFixed(2));
  }
}

/**
 * 【第二道保险】检测 WebView 文字缩放
 */
function compensateTextZoom() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;left:-9999px;top:0;font-size:20px;line-height:100px;padding:0;margin:0;';
  probe.textContent = 'x';
  document.body.appendChild(probe);
  const z = probe.offsetHeight / 100;
  probe.remove();

  let styleEl = document.getElementById('text-zoom-compensate');
  if (!z || Math.abs(z - 1) < 0.01) {
    if (styleEl) styleEl.remove();
    return;
  }
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'text-zoom-compensate';
    document.head.appendChild(styleEl);
  }
  const px = v => (v / z).toFixed(3) + 'px';
  styleEl.textContent = `
    #master-box, .sliced-content { font-size: ${px(21)} !important; line-height: ${px(60)} !important; }
    .ans-row { font-size: ${px(21)} !important; line-height: ${px(60)} !important; }
    .custom-legend, #capture-zone .custom-legend, .page-container .custom-legend { font-size: ${px(18)} !important; line-height: ${px(24)} !important; }
  `;
}

/**
 * 汉字专属：拟真手写有机扰动引擎 (Organic Chinese Handwriting Engine)
 * 仅对汉字生效，公式、英文字母、数字和标点完全保持原样不变。
 * 
 * 包含六大核心特性：
 * 1. 同字同形异构化 (解重复字千篇一律问题)
 * 2. 基线自然浮动 (Baseline vertical jitter)
 * 3. 微小倾斜角度 (Micro-rotation)
 * 4. 大小微小差异 (Size micro-variation)
 * 5. 字距松紧微调 (Kerning/tracking jitter)
 * 6. 纸张纤维微洇笔墨 (Micro ink-bleed diffusion)
 */
/**
 * 高熵 32 位整型哈希函数（无可见周期的确定性伪随机）
 */
function hash32(a, b, c, d) {
  let h = (a * 1664525 + b * 1013904223 + c * 374761393 + d * 668265263) >>> 0;
  h = ((h ^ (h >>> 16)) * 0x45d9f3b) >>> 0;
  h = ((h ^ (h >>> 16)) * 0x45d9f3b) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

/**
 * 汉字专属：非线性动力学真手写形变引擎 (Nonlinear Dynamics Chinese Handwriting Engine)
 * 仅对汉字生效，公式、英文字母、数字和标点完全保持原样不变。
 * 
 * 核心创新：打破全局仿射线性变换限制，引入空间透视逆射投射、偏心极点漂移、混沌相移谐波及字内墨压梯度：
 * 
 * 1. 空间透视逆射变换 (3D Projective Homography Warp):
 *    通过 perspective(d) + rotateX(rx) + rotateY(ry) + rotateZ(rz) 生成非线性 2D 投影。
 *    在笛卡尔坐标系中，局部变换率随坐标 (x, y) 空间位置非均匀变化（倒梯形、正梯形、不对称楔形收展），
 *    使得同一汉字的上部与下部、左部与右部具有完全不同的形变率，彻底打破平行线约束！
 * 
 * 2. 偏心极点漂移 (Eccentric Transform-Origin Drift):
 *    动态偏离中心 50% 50%，模拟执笔支点随笔势在字形左上/右下/中心的动态转移。
 * 
 * 3. 混沌相移多频谐波行气 (Chaotic Multi-Harmonic Baseline Drift):
 *    引入非周期性谐波耦合，消除周期性波浪假感。
 * 
 * 4. 8套非线性动力学异构形态骨架 (8 Non-linear Structural Profiles):
 *    涵盖：稳正中和、俯势倒梯、仰势正梯、左欹敛势、右拓连笔、纵拔挺峰、横张宽博、微倚侧峰。
 * 
 * 5. 全动态可调参数 (nonlinearIntensity):
 *    0.0 (完全平正无透视形变) ~ 1.0 (极富张力的非线性书法态)，默认 0.60。
 */
/**
 * 汉字专属：物理运笔惯性与连续流形非线性动力学真手写形变引擎 (Kinematic Inertia Nonlinear Chinese Handwriting Engine)
 * 仅对汉字生效，公式、英文字母、数字和标点完全保持原样不变。
 * 
 * 核心创新与物理约束：
 * 1. 物理运笔惯性与平滑连续流场 (Continuous Kinematic Flow):
 *    人在书写时，手腕的肌肉状态、手指伸缩与笔尖倾角具备物理动量，
 *    相邻字的变化由多频宏观连续波 (波长约 12~24 字) 驱动，并经过一阶惯性阻尼滤波 (Exponential Momentum Smoothing)
 *    和单步最大速率限制器 (Slew Rate Limiter)，绝对杜绝“相邻两字一个巨大一个极小、或一个矮胖一个瘦长”的突兀跳变！
 * 
 * 2. 宏观多字形态显著演化 (Significant Multi-Character Progression):
 *    在保证相邻字平滑渐变的前提下，随书写序列流动推进 3~5 字，整体形态在尺寸、宽扁/挺秀、
 *    3D 空间透视（正梯形/倒梯形/斜切梯形）及倾斜度上展开明显且富有张力的书法演化。
 * 
 * 3. 叠字与重字书法异构呼应 (Homomorphic Repetition Decoupling):
 *    当相同字符连续出现或重现时，注入平滑的互补笔势相移，打破千篇一律，但视觉体量依然与上下文连续协调。
 * 
 * 4. 视觉面积守恒伸缩 (Equal-Area Aspect Stretching):
 *    采用 scaleX = size * sqrt(aspect), scaleY = size / sqrt(aspect)，
 *    在改变宽扁/修长的同时保持字形视觉面积守恒，杜绝因变形引起的忽大忽小感。
 * 
 * 5. 全动态可调参数 (nonlinearIntensity):
 *    0.0 (完全平正无透视形变) ~ 1.0 (极富张力的非线性书法态)，默认 0.60。
 */
function createNonlinearChineseCharGenerator(nonlinearIntensity = 0.60) {
  const K = Math.max(0.0, Math.min(1.0, Number(nonlinearIntensity) ?? 0.60));
  const charOccurMap = new Map();
  const charTabuMap = new Map();   // 单字历史禁忌队列 (容量 4)
  const globalRecentQueue = [];     // 全局紧邻字形禁忌队列 (容量 3)
  let chineseCharSeq = 0;
  let charInClause = 0;
  let prevChar = '';

  // 物理惯性运笔连续状态机
  let state = {
    size: 1.0,
    aspect: 1.0,    // >1 略宽展，<1 略挺秀
    rotX: 0.0,      // 3D 俯仰透视 (倒梯形/正梯形)
    rotY: 0.0,      // 3D 偏转透视 (左窄右展/右窄左展)
    rotZ: 2.0 * K,  // 右手主轴自然倾斜随 K 自适应 (K=0 时为 0)
    skew: -1.0 * K, // 顺势剪切随 K 自适应 (K=0 时为 0)
    ox: 50.0,       // 偏心支点 X
    oy: 50.0,       // 偏心支点 Y
    pDist: 220,     // 透视景深
    pressure: 0.94  // 下笔力度
  };

  const clampDelta = (curr, prev, limit) => {
    const d = curr - prev;
    if (Math.abs(d) > limit) {
      return prev + Math.sign(d) * limit;
    }
    return curr;
  };

  return {
    resetClause: () => {
      charInClause = 0;
    },
    formatChar: (char, isHighlight = false) => {
      const count = charOccurMap.get(char) || 0;
      charOccurMap.set(char, count + 1);
      const seq = chineseCharSeq++;
      charInClause++;

      // 1. 多频宏观低频波：驱动字势在句子与段落中的舒卷流动 (周期 12 ~ 26 字，超平滑导数有界)
      const waveSize = Math.sin(seq * 0.28 + 0.7) * 0.70 + Math.sin(seq * 0.11 + 2.1) * 0.30;
      let targetSize = 1.0 + waveSize * (0.048 * K);

      const waveAspect = Math.cos(seq * 0.24 + 1.4) * 0.65 + Math.sin(seq * 0.09 + 0.5) * 0.35;
      let targetAspect = 1.0 + waveAspect * (0.072 * K);

      const waveRotX = Math.sin(seq * 0.22 + 1.8) * 0.75 + Math.cos(seq * 0.49 + 0.7) * 0.25;
      let targetRotX = waveRotX * (26.0 * K);

      const waveRotY = Math.cos(seq * 0.19 + 0.8) * 0.75 + Math.sin(seq * 0.43 + 2.1) * 0.25;
      let targetRotY = waveRotY * (20.0 * K);

      // 【核心升级】：转动幅度随滑块 K 显著放大联动！
      // 复合多频手腕运笔旋转波 (主频周期约 12~18 字，副频波澜周期约 4~6 字)
      const waveRotZ = Math.sin(seq * 0.27 + 0.4) * 0.72 + Math.sin(seq * 0.58 + 1.9) * 0.28;
      const rotZBase = 2.6 * K; // 右手自然主轴偏角随滑块平滑展开
      const rotZAmplitude = 12.8 * K; // 摆动幅度随 K 显著增强 (K=1.0 时幅度达到 ±12.8°，总摆幅高达 16°+)
      let targetRotZ = rotZBase + waveRotZ * rotZAmplitude;

      const waveSkew = Math.cos(seq * 0.23 + 1.5);
      let targetSkew = (-1.2 * K) + waveSkew * (2.8 * K);

      let targetOx = 50 + Math.cos(seq * 0.21 + 1.2) * (18 * K);
      let targetOy = 50 + Math.sin(seq * 0.17 + 2.4) * (20 * K);
      let targetPDist = Math.max(90, Math.round(220 - K * 95 + Math.sin(seq * 0.25) * (25 * K)));

      // 句子呼吸起伏力道 (前半句渐沉，后半句微提)
      const clauseWave = Math.sin((charInClause % 14) / 14 * Math.PI) * 0.08;
      let targetPressure = 0.93 + clauseWave + Math.sin(seq * 0.18) * (0.06 * K);

      // 2. 【叠字与重字书法异构呼应】若紧邻相同字或相近重现，注入互补反相偏移，但受平滑容差约束
      const isRepeat = (char === prevChar) || (count > 0);
      if (isRepeat) {
        targetRotX = -targetRotX * 0.75;
        targetRotY = -targetRotY * 0.75;
        targetRotZ = rotZBase - (targetRotZ - rotZBase) * 0.60;
        targetAspect = 1.0 - (targetAspect - 1.0) * 0.65;
        targetOx = 100 - targetOx;
        targetOy = 100 - targetOy;
        targetSize += (count % 2 === 1 ? 0.012 : -0.012) * K;
      }

      // 3. 【一阶惯性动量阻尼更新】(Physical Inertia Damper)
      const alphaSize = 0.75;
      const alphaRot = 0.58;
      const rawSize = state.size * alphaSize + targetSize * (1 - alphaSize);
      const rawAspect = state.aspect * alphaSize + targetAspect * (1 - alphaSize);
      const rawRotX = state.rotX * alphaRot + targetRotX * (1 - alphaRot);
      const rawRotY = state.rotY * alphaRot + targetRotY * (1 - alphaRot);
      const rawRotZ = state.rotZ * alphaRot + targetRotZ * (1 - alphaRot);
      const rawSkew = state.skew * alphaRot + targetSkew * (1 - alphaRot);
      const rawOx = state.ox * alphaRot + targetOx * (1 - alphaRot);
      const rawOy = state.oy * alphaRot + targetOy * (1 - alphaRot);
      const rawPDist = state.pDist * alphaRot + targetPDist * (1 - alphaRot);
      const rawPressure = state.pressure * alphaSize + targetPressure * (1 - alphaSize);

      // 4. 【单步最大速率限制器】(Slew Rate Clamp: 严格截断相邻两字的最大突变率)
      state.size = clampDelta(rawSize, state.size, 0.009 + 0.005 * K);
      state.aspect = clampDelta(rawAspect, state.aspect, 0.013 + 0.007 * K);
      state.rotX = clampDelta(rawRotX, state.rotX, 2.2 + 1.8 * K);
      state.rotY = clampDelta(rawRotY, state.rotY, 1.8 + 1.4 * K);

      const maxStepRotZ = 2.4 * K;
      state.rotZ = clampDelta(rawRotZ, state.rotZ, maxStepRotZ);
      state.skew = clampDelta(rawSkew, state.skew, 0.6 + 0.4 * K);
      state.ox = clampDelta(rawOx, state.ox, 2.4 + 1.6 * K);
      state.oy = clampDelta(rawOy, state.oy, 2.4 + 1.6 * K);
      state.pDist = clampDelta(rawPDist, state.pDist, 10 + 10 * K);
      state.pressure = Math.max(0.82, Math.min(1.05, clampDelta(rawPressure, state.pressure, 0.03)));

      // 4.1 【极值硬性区间锁定】：严格压缩最大字与最小字的大小差距极值
      const maxDeltaSize = 0.048 * (0.6 + 0.4 * K);
      state.size = Math.max(1.0 - maxDeltaSize, Math.min(1.0 + maxDeltaSize, state.size));

      const maxDeltaAspect = 0.072 * (0.6 + 0.4 * K);
      state.aspect = Math.max(1.0 - maxDeltaAspect, Math.min(1.0 + maxDeltaAspect, state.aspect));

      prevChar = char;

      // 5. 【视觉面积守恒伸缩计算】
      const sqrtA = Math.sqrt(state.aspect);
      const finalScaleX = (state.size * sqrtA).toFixed(3);
      const finalScaleY = (state.size / sqrtA).toFixed(3);

      const finalRotX = state.rotX.toFixed(2);
      const finalRotY = state.rotY.toFixed(2);
      const finalRotZ = state.rotZ.toFixed(2);
      const finalSkewX = state.skew.toFixed(2);
      const originX = state.ox.toFixed(1);
      const originY = state.oy.toFixed(1);
      const pDist = Math.round(state.pDist);

      // 6. 【基线与字距完全解耦】：无论 K 调多大，严格保持在 60px 格线安全区间内！
      const wave1 = Math.sin(seq * 0.35 + 0.4) * 1.2;
      const wave2 = Math.sin(Math.pow(seq, 1.15) * 0.16 + 0.9) * 0.5;
      const deltaY = (wave1 + wave2).toFixed(2);

      // 7. 字距呼吸微调 (连续平滑演进)
      const marginR = (Math.sin(seq * 0.4 + 0.2) * (0.8 + 0.6 * K)).toFixed(2);
      const marginL = (Math.cos(seq * 0.4 + 0.8) * (0.4 + 0.4 * K)).toFixed(2);

      // ========== 【Phase 2：禁忌队列字形状态机 (Tabu-Queue Glyph Engine)】 ==========
      let variantIndex = 0;
      if (K > 0.05) {
        const charTabu = charTabuMap.get(char) || [];
        const allVariants = [0, 1, 2, 3, 4, 5];

        // 1. 过滤单字历史禁忌（容量扩大至 5，确保连续 6 次出现 100% 变体各不相同）
        let candidates = allVariants.filter(v => !charTabu.includes(v));
        if (candidates.length === 0) {
          const lastUsed = charTabu[charTabu.length - 1];
          candidates = allVariants.filter(v => v !== lastUsed);
          charTabu.length = 0;
          charTabu.push(lastUsed);
        }

        // 2. 避免紧邻上一个字符重复相同变体（防止相邻不同字也呈现相同姿态）
        if (candidates.length > 1 && globalRecentQueue.length > 0) {
          const lastGlobal = globalRecentQueue[globalRecentQueue.length - 1];
          const nonAdjacent = candidates.filter(v => v !== lastGlobal);
          if (nonAdjacent.length > 0) candidates = nonAdjacent;
        }

        // 3. 【绝对防重铁律】：同字上一次出现的变体绝对禁止使用
        if (charTabu.length > 0) {
          const lastUsedForThisChar = charTabu[charTabu.length - 1];
          const strictlyDifferent = candidates.filter(v => v !== lastUsedForThisChar);
          if (strictlyDifferent.length > 0) {
            candidates = strictlyDifferent;
          }
        }

        // 4. 【紧邻叠字强反差】：若紧挨着的两字相同（如“的的”、“大大”），强制选用形态对比最强烈的变体
        if (char === prevChar && charTabu.length > 0) {
          const lastVar = charTabu[charTabu.length - 1];
          // 形态互补反差映射：1(瘦长) <-> 2(扁阔), 3(右倾) <-> 4(左倾S曲), 5(耸肩) <-> 0(原正)
          const contrastMap = {
            1: [2, 3, 4],
            2: [1, 3, 5],
            3: [4, 1, 2],
            4: [3, 2, 5],
            5: [0, 1, 2],
            0: [3, 5, 2]
          };
          const preferred = contrastMap[lastVar] || [1, 2, 3, 4, 5];
          const highContrastCandidates = candidates.filter(v => preferred.includes(v));
          if (highContrastCandidates.length > 0) {
            candidates = highContrastCandidates;
          }
        }

        // 5. 运笔动量与微姿态偏置加权采样 (Kinesthetic Persona Bias)
        const weights = candidates.map(v => {
          let w = 1.0;
          if (v === 3 || v === 5) {
            if (Math.abs(state.rotZ) > 3.0 * K || Math.abs(state.skew) > 1.2 * K) {
              w += 0.8 * K;
            }
          }
          if (v === 2 && state.aspect > 1.02) w += 0.7 * K;
          if (v === 1 && state.aspect < 0.98) w += 0.7 * K;
          if (v === 4 && state.pressure > 0.96) w += 0.6 * K;
          if (v === 0 && Math.abs(state.rotZ) < 2.0 * K) w += 0.5;
          return w;
        });

        // 确定性伪随机采样
        const totalWeight = weights.reduce((acc, val) => acc + val, 0);
        const randVal = hash32(char.charCodeAt(0), seq, count, Math.round(state.rotZ * 100)) * totalWeight;
        let cumulative = 0;
        variantIndex = candidates[0];
        for (let idx = 0; idx < candidates.length; idx++) {
          cumulative += weights[idx];
          if (randVal <= cumulative) {
            variantIndex = candidates[idx];
            break;
          }
        }

        // 更新单字禁忌队列（容量 5）
        charTabu.push(variantIndex);
        if (charTabu.length > 5) charTabu.shift();
        charTabuMap.set(char, charTabu);

        globalRecentQueue.push(variantIndex);
        if (globalRecentQueue.length > 3) globalRecentQueue.shift();
      }

      // ========== 【Phase 5：字重粗细与墨量体量物理平衡 (Physical Stroke & Volume Compensation)】 ==========
      // 通过物理描边微补与体量微调，完全保持 100% 墨色与纯黑浓淡一致，彻底消除偏色与发灰
      const variantStrokeMap = [0.18, 0.0, 0.14, 0.0, 0.0, 0.08];
      const variantScaleMap = [1.01, 0.975, 1.01, 0.975, 1.00, 1.00];

      const vStroke = variantStrokeMap[variantIndex] !== undefined ? variantStrokeMap[variantIndex] : 0.0;
      const vScale = variantScaleMap[variantIndex] !== undefined ? variantScaleMap[variantIndex] : 1.0;

      const dynamicPressureStroke = (state.pressure - 0.90) * 0.06 * K;
      const finalStrokeVal = Math.max(0, vStroke + dynamicPressureStroke);

      let strokeCSS = '';
      if (finalStrokeVal > 0.02) {
        strokeCSS = `-webkit-text-stroke: ${finalStrokeVal.toFixed(2)}px currentColor;`;
      }

      // 【100% 纸墨均匀不透明度】：所有文字统一为1.0满不透明度，杜绝透光发灰假象
      const effectiveOpacity = 1.0;

      // 【统一真实的微观笔墨纸张渗透晕染 (Paper Ink-Bleed Absorption)】
      let shadowCSS = '';
      if (isHighlight) {
        shadowCSS = 'text-shadow: 0 0 0.35px rgba(211, 47, 47, 0.25);';
      } else {
        shadowCSS = 'text-shadow: 0 0 0.35px rgba(18, 20, 24, 0.22);';
      }

      // 【绝对纯正浓郁墨色 (Uniform Pure Ink Color)】：所有变体共享完全一致的浓黑墨水与正红墨水
      let colorCSS = '';
      if (isHighlight) {
        colorCSS = 'color: rgb(211, 47, 47) !important;';
      } else {
        const baseGray = 14;
        const gray = Math.round(baseGray + (1.05 - state.pressure) * 4);
        colorCSS = `color: rgb(${gray}, ${gray + 2}, ${gray + 4}) !important;`;
      }

      const scaledX = (parseFloat(finalScaleX) * vScale).toFixed(3);
      const scaledY = (parseFloat(finalScaleY) * vScale).toFixed(3);

      let transform;
      const originCSS = `transform-origin: ${originX}% ${originY}%;`;
      if (K > 0.05) {
        transform = `transform: perspective(${pDist}px) rotateX(${finalRotX}deg) rotateY(${finalRotY}deg) rotateZ(${finalRotZ}deg) translateY(${deltaY}px) scale(${scaledX}, ${scaledY}) skewX(${finalSkewX}deg);`;
      } else {
        transform = `transform: translateY(${deltaY}px) rotate(${finalRotZ}deg) scale(${scaledX}, ${scaledY}) skewX(${finalSkewX}deg);`;
      }

      const fontFamilies = [
        "'Caveat', 'HandwritingGreek', 'MyHandwriting', 'KaiTi', '楷体', serif",
        "'Caveat', 'HandwritingGreek', 'MyHandwriting-Var1', 'MyHandwriting', 'KaiTi', '楷体', serif",
        "'Caveat', 'HandwritingGreek', 'MyHandwriting-Var2', 'MyHandwriting', 'KaiTi', '楷体', serif",
        "'Caveat', 'HandwritingGreek', 'MyHandwriting-Var3', 'MyHandwriting', 'KaiTi', '楷体', serif",
        "'Caveat', 'HandwritingGreek', 'MyHandwriting-Var4', 'MyHandwriting', 'KaiTi', '楷体', serif",
        "'Caveat', 'HandwritingGreek', 'MyHandwriting-Var5', 'MyHandwriting', 'KaiTi', '楷体', serif"
      ];
      const fontCSS = `font-family: ${fontFamilies[variantIndex] || fontFamilies[0]} !important;`;

      const glyphClass = `glyph-v${variantIndex}`;
      return `<span class="f1 organic-char ${glyphClass}" style="display:inline-block; vertical-align:baseline; font-size:1.5em; line-height:21px !important; margin-right:${marginR}px; margin-left:${marginL}px; opacity:${effectiveOpacity}; ${fontCSS} ${colorCSS} ${strokeCSS} ${shadowCSS} ${originCSS} ${transform}">${char}</span>`;
    },

    /**
     * 【公式内部汉字轮换引擎】：按完全相同的禁忌队列逻辑在 6 套手写汉字字体间随机轮换
     */
    createFormulaChineseSpan: (char, isHighlight = false) => {
      const count = charOccurMap.get(char) || 0;
      charOccurMap.set(char, count + 1);
      const seq = chineseCharSeq++;

      let variantIndex = 0;
      if (K > 0.05) {
        const charTabu = charTabuMap.get(char) || [];
        const allVariants = [0, 1, 2, 3, 4, 5];
        let candidates = allVariants.filter(v => !charTabu.includes(v));
        if (candidates.length === 0) {
          const lastUsed = charTabu[charTabu.length - 1];
          candidates = allVariants.filter(v => v !== lastUsed);
          charTabu.length = 0;
          charTabu.push(lastUsed);
        }
        if (candidates.length > 1 && globalRecentQueue.length > 0) {
          const lastGlobal = globalRecentQueue[globalRecentQueue.length - 1];
          const nonAdjacent = candidates.filter(v => v !== lastGlobal);
          if (nonAdjacent.length > 0) candidates = nonAdjacent;
        }
        if (charTabu.length > 0) {
          const lastUsedForThisChar = charTabu[charTabu.length - 1];
          const strictlyDifferent = candidates.filter(v => v !== lastUsedForThisChar);
          if (strictlyDifferent.length > 0) candidates = strictlyDifferent;
        }
        const randIdx = Math.floor(hash32(char.charCodeAt(0), seq, count, 73) * candidates.length);
        variantIndex = candidates[Math.min(candidates.length - 1, Math.max(0, randIdx))];

        charTabu.push(variantIndex);
        if (charTabu.length > 5) charTabu.shift();
        charTabuMap.set(char, charTabu);

        globalRecentQueue.push(variantIndex);
        if (globalRecentQueue.length > 3) globalRecentQueue.shift();
      }

      const variantStrokeMap = [0.18, 0.0, 0.14, 0.0, 0.0, 0.08];
      const variantScaleMap = [1.01, 0.975, 1.01, 0.975, 1.00, 1.00];
      const vStroke = variantStrokeMap[variantIndex] || 0.0;
      const vScale = variantScaleMap[variantIndex] || 1.0;

      const fontFamilies = [
        "'MyHandwriting', 'KaiTi', '楷体', serif",
        "'MyHandwriting-Var1', 'MyHandwriting', 'KaiTi', '楷体', serif",
        "'MyHandwriting-Var2', 'MyHandwriting', 'KaiTi', '楷体', serif",
        "'MyHandwriting-Var3', 'MyHandwriting', 'KaiTi', '楷体', serif",
        "'MyHandwriting-Var4', 'MyHandwriting', 'KaiTi', '楷体', serif",
        "'MyHandwriting-Var5', 'MyHandwriting', 'KaiTi', '楷体', serif"
      ];

      const rot = ((hash32(char.charCodeAt(0), seq, 11, 19) - 0.5) * 4.5 * K).toFixed(2);
      const dy = ((hash32(char.charCodeAt(0), seq, 23, 31) - 0.5) * 1.1 * K).toFixed(2);
      const sc = (vScale * (1.0 + (hash32(char.charCodeAt(0), seq, 41, 59) - 0.5) * 0.04 * K)).toFixed(3);

      const span = document.createElement('span');
      span.className = `cjk-formula-char glyph-v${variantIndex}`;
      let styleStr = `display:inline-block; font-family:${fontFamilies[variantIndex]} !important; font-style:normal !important; transform:translateY(${dy}px) rotate(${rot}deg) scale(${sc});`;
      if (vStroke > 0.02) {
        styleStr += ` -webkit-text-stroke:${vStroke.toFixed(2)}px currentColor;`;
      }
      if (isHighlight) {
        styleStr += ' text-shadow: 0 0 0.35px rgba(211, 47, 47, 0.25);';
      } else {
        styleStr += ' text-shadow: 0 0 0.35px rgba(18, 20, 24, 0.22);';
      }
      span.setAttribute('style', styleStr);
      span.textContent = char;
      return span;
    }
  };
}

// 兼容别名
const createOrganicChineseCharGenerator = createNonlinearChineseCharGenerator;

/**
 * 【用户亲笔 5 套公式符号变体轮换引擎】(UserFormula 5-Variant Tabu Engine)
 * 将用户 iPad 手写的 125 类符号 (各 5 套变体: UserFormula-Var1 ~ Var5) 按单符号历史禁忌队列动态轮换，
 * 确保同一公式及上下文中重复出现的数字、拉丁字母、希腊字母、运算符、括号绝不雷同。
 */
function createUserFormulaVariantEngine(nonlinearIntensity = 0.60) {
  const K = Math.max(0.0, Math.min(1.0, Number(nonlinearIntensity) ?? 0.60));
  const symbolTabuMap = new Map(); // 每个符号的历史禁忌队列 (容量 4，保证连续 5 次出现 100% 选用不同变体)
  const symbolOccurMap = new Map();
  let symbolSeq = 0;
  let lastGlobalVar = 0;

  // 判断普通文本中的非中文字符是否属于用户手写 125 符号集
  const plainFormulaSymRegex = /^[0-9a-zA-Zα-ωΑ-Ω+−\-=≠≈∼~<>≤≥≪≫±∓×÷·.∝→∞ħ∂⊥∥()[\]{}∑∫∮√′″'°∘%/:,]$/;

  const pickVariant = (ch) => {
    // 统一同义字符键（如 '-' 与 '−' 共享禁忌队列，确保连续减号必定不同）
    const key = (ch === '-' || ch === '–') ? '−' : ch;
    const count = symbolOccurMap.get(key) || 0;
    symbolOccurMap.set(key, count + 1);
    const seq = symbolSeq++;

    const tabu = symbolTabuMap.get(key) || [];
    const allVars = [1, 2, 3, 4, 5];

    // 1. 过滤该符号最近使用过的变体（容量 4，确保连续 5 次出现绝对不重复）
    let candidates = allVars.filter(v => !tabu.includes(v));
    if (candidates.length === 0) {
      const lastUsed = tabu[tabu.length - 1];
      candidates = allVars.filter(v => v !== lastUsed);
      tabu.length = 0;
      if (lastUsed) tabu.push(lastUsed);
    }

    // 2. 在有多个候选时，尽量避免与紧邻的前一个符号使用同一套变体号
    if (candidates.length > 1 && lastGlobalVar > 0) {
      const nonAdj = candidates.filter(v => v !== lastGlobalVar);
      if (nonAdj.length > 0) candidates = nonAdj;
    }

    const r = hash32(key.charCodeAt(0), seq, count, 137);
    const chosen = candidates[Math.min(candidates.length - 1, Math.floor(r * candidates.length))];

    tabu.push(chosen);
    if (tabu.length > 4) tabu.shift();
    symbolTabuMap.set(key, tabu);
    lastGlobalVar = chosen;

    // 计算细微自然手写浮动（对等号/减号等水平关系符收敛幅度，保持公式整洁）
    const isHorizOp = /^[=−\-≈∼≤≥≠→]$/.test(ch);
    const rotAmp = isHorizOp ? 0.65 : 1.35;
    const dyAmp = isHorizOp ? 0.30 : 0.55;
    const scAmp = isHorizOp ? 0.015 : 0.026;

    const rot = ((hash32(key.charCodeAt(0), seq, 17, 29) - 0.5) * 2 * rotAmp * K).toFixed(2);
    const dy = ((hash32(key.charCodeAt(0), seq, 37, 53) - 0.5) * 2 * dyAmp * K).toFixed(2);
    const sc = (1.0 + (hash32(key.charCodeAt(0), seq, 61, 89) - 0.5) * 2 * scAmp * K).toFixed(3);

    return {
      variantIndex: chosen,
      fontFamily: `'UserFormula-Var${chosen}', 'Caveat', 'HandwritingGreek', 'MyHandwriting', cursive`,
      rot,
      dy,
      sc
    };
  };

  return {
    isPlainFormulaSymbol: (ch) => plainFormulaSymRegex.test(ch),

    formatPlainSymbol: (ch, isHighlight = false) => {
      const { variantIndex, fontFamily } = pickVariant(ch);
      const shadowCSS = isHighlight
        ? 'text-shadow: 0 0 0.35px rgba(211, 47, 47, 0.25);'
        : 'text-shadow: 0 0 0.35px rgba(18, 20, 24, 0.22);';
      return `<span class="f1 uf-char uf-var${variantIndex}" style="font-family:${fontFamily} !important; font-style:normal !important; font-size:1.38em; line-height:21px !important; vertical-align:baseline; color:inherit; -webkit-text-stroke:0.15px currentColor; ${shadowCSS}">${ch}</span>`;
    },

    applyToKaTeX: (root, organicEngine) => {
      const katexHtmlList = root.querySelectorAll('.katex-html');
      katexHtmlList.forEach(kHtml => {
        const isHighlight = Boolean(kHtml.closest('.highlight'));

        // Step 1: 将 KaTeX 用私有区斜杠 \uE020 叠加渲染的 \neq 替换为纯净的 ≠ (U+2260)，直接调用用户手写的 5 套 ≠
        kHtml.querySelectorAll('.mrel').forEach(mrel => {
          if (!mrel.querySelector('.mrel') && mrel.textContent.includes('\uE020')) {
            mrel.textContent = '≠';
          } else if (!mrel.querySelector('.mrel') && mrel.querySelector('.rlap') && mrel.textContent.includes('→')) {
            mrel.textContent = '→';
          }
        });

        // Step 2: 收集所有可渲染文本节点（跳过 svg, .vlist-s, .strut, .pstrut, .nulldelimiter, .frac-line 及复合箭头拼接件）
        const textNodes = [];
        const walker = document.createTreeWalker(kHtml, NodeFilter.SHOW_TEXT, null);
        let node;
        while ((node = walker.nextNode())) {
          const parent = node.parentElement;
          if (!parent) continue;
          if (parent.closest('svg, .vlist-s, .nulldelimiter, .strut, .pstrut, .frac-line, .katex-mathml, .relbar')) {
            continue;
          }
          const mrelAncestor = parent.closest('.mrel');
          if (mrelAncestor && mrelAncestor.querySelector('.rlap')) {
            continue;
          }
          if (!node.nodeValue || !node.nodeValue.trim() || node.nodeValue === '\u200b') {
            continue;
          }
          textNodes.push(node);
        }

        // Step 3: 逐字符拆解并注入 5 套符号变体或 6 套汉字变体
        textNodes.forEach(tn => {
          const parent = tn.parentElement;
          const inOpSymbol = Boolean(parent && parent.closest('.op-symbol'));
          const inSupSub = Boolean(parent && parent.closest('.msupsub'));
          // 将连续两个单撇号 ′′ (\u2032\u2032) 合并为用户手写的双撇号 ″ (\u2033)
          const normalizedStr = tn.nodeValue.replace(/\u2032\u2032/g, '\u2033');
          const chars = Array.from(normalizedStr);

          const frag = document.createDocumentFragment();
          chars.forEach(ch => {
            if (!ch.trim() || ch === '\u200b' || ch === '\u00a0') {
              frag.appendChild(document.createTextNode(ch));
              return;
            }
            if (/[\u4e00-\u9fa5]/.test(ch)) {
              frag.appendChild(organicEngine.createFormulaChineseSpan(ch, isHighlight));
              return;
            }

            const { variantIndex, fontFamily, rot, dy, sc } = pickVariant(ch);
            const span = document.createElement('span');
            span.className = `uf-char uf-var${variantIndex}`;
            const shadowCSS = isHighlight
              ? 'text-shadow: 0 0 0.35px rgba(211, 47, 47, 0.25);'
              : 'text-shadow: 0 0 0.35px rgba(18, 20, 24, 0.22);';

            if (inOpSymbol) {
              // 大算子 (\sum, \int, \oint) 保持 inline 以严格遵循 KaTeX .op-symbol 的数学轴垂直居中偏移
              span.setAttribute('style', `font-family:${fontFamily} !important; font-style:normal !important; -webkit-text-stroke:0.15px currentColor; ${shadowCSS}`);
            } else if (inSupSub) {
              // 上下标内字符保持极轻微扰动与适度描边，确保小字号下依然饱满清晰
              const subDy = (parseFloat(dy) * 0.45).toFixed(2);
              const subRot = (parseFloat(rot) * 0.55).toFixed(2);
              span.setAttribute('style', `display:inline-block; font-family:${fontFamily} !important; font-style:normal !important; -webkit-text-stroke:0.12px currentColor; ${shadowCSS} transform:translateY(${subDy}px) rotate(${subRot}deg);`);
            } else {
              span.setAttribute('style', `display:inline-block; font-family:${fontFamily} !important; font-style:normal !important; -webkit-text-stroke:0.16px currentColor; ${shadowCSS} transform:translateY(${dy}px) rotate(${rot}deg) scale(${sc});`);
            }
            span.textContent = ch;
            frag.appendChild(span);
          });

          parent.replaceChild(frag, tn);
        });
      });
    }
  };
}

/**
 * 核心排版引擎 (V2 拟真手写版 - Organic Typesetting Engine)
 */
export async function generateTypesetImages({
  rawText,
  pastedImageSrc = null,
  imageWidth = 250,
  nonlinearIntensity = 0.60,
  pageWriting = 0.75,
  captureZone,
  onProgress = () => {},
  onLayout = null
}) {
  let text = (rawText || '').trim();
  if (!text && !pastedImageSrc) {
    throw new Error('请先粘贴解析文本或上传图片！');
  }

  // 1. 标准化各种 AI 输出的标红语法变体 (\textcolor{red}{...}, \red{...})
  text = text
    .replace(/\\textcolor\{red\}\{([^}]*)\}/g, '<red>$1</red>')
    .replace(/\\red\{([^}]*)\}/g, '<red>$1</red>');

  // 2. 深度解决 <red> 与数学公式 $...$ / $$...$$ 重叠冲突：
  // 将公式内部的 <red> 标签提炼提升到公式外部，确保 KaTeX 永远只接收纯净的标准 LaTeX 代码
  text = text.replace(/(\$\$[\s\S]*?\$\$|\$[^$]*?\$)/g, (formula) => {
    const isDisplay = formula.startsWith('$$');
    const delim = isDisplay ? '$$' : '$';
    const inner = isDisplay ? formula.slice(2, -2) : formula.slice(1, -1);

    if (inner.includes('<red>') || inner.includes('</red>')) {
      const fullMatch = inner.match(/^\s*<red>([\s\S]*?)<\/red>\s*$/);
      if (fullMatch) {
        return `<red>${delim}${fullMatch[1]}${delim}</red>`;
      }
      const parts = inner.split(/(<red>[\s\S]*?<\/red>)/g);
      return parts.map(p => {
        if (p.startsWith('<red>')) {
          const redInner = p.slice(5, -6);
          return `<red>${delim}${redInner}${delim}</red>`;
        }
        return p.trim() ? `${delim}${p}${delim}` : '';
      }).join('');
    }
    return formula;
  });

  // 3. 【核心修复】：防止公式内 < 与 > 破坏 HTML 解析器导致公式被吞噬与乱码
  // 在 HTML 环境下，公式内的形如 $F_{\text{库}}<mg\sin\alpha$ 会被浏览器的 innerHTML 解析器误判为 HTML 标签（如 <mg...），
  // 导致标签闭合失效、后续公式内容被吞噬、闭合 $ 丢失，进而产生乱码。
  // 将数学公式内部所有 < 与 > 转换为标准 LaTeX 宏 \lt 与 \gt，彻底杜绝 HTML 标签误吞！
  text = text.replace(/(\$\$[\s\S]*?\$\$|\$[^$]*?\$)/g, (formula) => {
    return formula.replace(/</g, '\\lt ').replace(/>/g, '\\gt ');
  });

  // 4. 全面支持在普通文本中直接书写的 LaTeX 数学与希腊符号，转义为 Unicode 字符
  // 防止在普通文本中书写 \neq, \alpha 时被当成换行符或损坏
  const plainTextSymbolMap = [
    [/\\neq\b/g, '≠'],
    [/\\ne\b/g, '≠'],
    [/\\leq\b/g, '≤'],
    [/\\le\b/g, '≤'],
    [/\\geq\b/g, '≥'],
    [/\\ge\b/g, '≥'],
    [/\\pm\b/g, '±'],
    [/\\mp\b/g, '∓'],
    [/\\times\b/g, '×'],
    [/\\div\b/g, '÷'],
    [/\\approx\b/g, '≈'],
    [/\\sim\b/g, '∼'],
    [/\\propto\b/g, '∝'],
    [/\\infty\b/g, '∞'],
    [/\\degree\b/g, '°'],
    [/\\circ\b/g, '°'],
    [/\\alpha\b/g, 'α'],
    [/\\beta\b/g, 'β'],
    [/\\gamma\b/g, 'γ'],
    [/\\delta\b/g, 'δ'],
    [/\\theta\b/g, 'θ'],
    [/\\lambda\b/g, 'λ'],
    [/\\mu\b/g, 'μ'],
    [/\\pi\b/g, 'π'],
    [/\\rho\b/g, 'ρ'],
    [/\\sigma\b/g, 'σ'],
    [/\\tau\b/g, 'τ'],
    [/\\phi\b/g, 'ϕ'],
    [/\\omega\b/g, 'ω'],
    [/\\Delta\b/g, 'Δ'],
    [/\\Omega\b/g, 'Ω']
  ];

  let mathParts = text.split(/(\$\$[\s\S]*?\$\$|\$[^$]*?\$)/g);
  for (let i = 0; i < mathParts.length; i++) {
    if (!mathParts[i].startsWith('$')) {
      for (const [reg, sym] of plainTextSymbolMap) {
        mathParts[i] = mathParts[i].replace(reg, sym);
      }
      // 保护 <red> 与 </red>，将普通文本中可能出现的裸写 < 与 > 转义为 HTML 实体，防止注入
      mathParts[i] = mathParts[i]
        .replace(/<red>/g, '【RED_OPEN】')
        .replace(/<\/red>/g, '【RED_CLOSE】')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/【RED_OPEN】/g, '<red>')
        .replace(/【RED_CLOSE】/g, '</red>')
        .replace(/\\\\/g, '【MANUAL_BR】')
        .replace(/\\/g, '【MANUAL_BR】');
    }
  }
  let safeText = mathParts.join('');

  onProgress({ stage: 'preprocessing', message: '正在进行文本预处理与拟真分词...' });

  if (!captureZone) {
    captureZone = document.createElement('div');
    captureZone.id = 'capture-zone';
    document.body.appendChild(captureZone);
  }
  captureZone.innerHTML = '';
  try {
    return await layoutAndRender({
      safeText, pastedImageSrc, imageWidth, nonlinearIntensity, pageWriting, captureZone, onProgress, onLayout
    });
  } finally {
    captureZone.replaceChildren();
  }
}

async function layoutAndRender({
  safeText, pastedImageSrc, imageWidth, nonlinearIntensity, pageWriting, captureZone, onProgress, onLayout
}) {
  compensateTextZoom();

  const masterBox = document.createElement('div');
  masterBox.id = 'master-box';

  let periodCount = 0;
  let htmlText = safeText
    .replace(/【解析】/g, '')
    .replace(/【答案】/g, '')
    .replace(/\n/g, '')
    .replace(/<\/red>\s*([，。、；：？！,.;:?!]+)/g, '$1</red>')
    .replace(/。/g, function(match) {
      periodCount++;
      return periodCount % 3 === 0 ? match + '<br>' : match;
    })
    .replace(/(\${1,2}[^$]+\${1,2})\s*([，。、；：？！,.;:?!]+)/g, '<span style="white-space: nowrap;">$1$2</span>')
    .replace(/<red>/g, '<span class="highlight">')
    .replace(/<\/red>/g, '</span>')
    .replace(/【MANUAL_BR】/g, '<br>')
    .replace(/(<br>)+/g, '<br>')
    .replace(/^<br>|<br>$/g, '');

  // ========== 汉字专属非线性动力学打散引擎 + 用户亲笔 5 套公式符号变体引擎 ==========
  const organicEngine = createNonlinearChineseCharGenerator(nonlinearIntensity);
  const formulaEngine = createUserFormulaVariantEngine(nonlinearIntensity);
  const tokenRegex = /(<[^>]+>)|(\$\$[\s\S]*?\$\$|\$[^$]*?\$)|([\s\S])/g;
  let randomizedText = '';
  let match;
  let isHighlight = false;
  while ((match = tokenRegex.exec(htmlText)) !== null) {
    if (match[1]) {
      const tag = match[1];
      if (/class=["'][^"']*highlight[^"']*["']/.test(tag)) {
        isHighlight = true;
      } else if (/<\/span>/i.test(tag)) {
        isHighlight = false;
      }
      if (/<br\s*\/?>/i.test(tag)) {
        organicEngine.resetClause();
      }
      randomizedText += tag;
    } else if (match[2]) {
      randomizedText += match[2]; // 公式区域交由后续 KaTeX 渲染及 5 套变体逐字符注入
    } else if (match[3]) {
      let char = match[3];
      if (/[，。、；：？！,.;:?!]/.test(char)) {
        organicEngine.resetClause();
      }
      if (char.trim() === '' || char === '\n') {
        randomizedText += char;
      } else {
        if (/[\u4e00-\u9fa5]/.test(char)) {
          // 【核心】：汉字完全保持原有非线性动力学拟真手写设置不变
          randomizedText += organicEngine.formatChar(char, isHighlight);
        } else if (formulaEngine.isPlainFormulaSymbol(char)) {
          // 【核心】：普通文本中直接书写的数字、字母、物理符号同样接入用户亲笔 5 套变体轮换
          randomizedText += formulaEngine.formatPlainSymbol(char, isHighlight);
        } else if (/[≠≤≥≈±×÷∝∞°′″∠△⊥∈∑∫√~]/.test(char)) {
          randomizedText += `<span class="f1 math-sym" style="font-family:'UserFormula-Var1', 'HandwritingGreek', 'Caveat', 'KaTeX_Main', 'MyHandwriting', sans-serif; font-size:1.35em; line-height:21px !important; vertical-align:baseline; color:inherit;">${char}</span>`;
        } else {
          randomizedText += `<span class="f1" style="font-family:'Caveat', 'HandwritingGreek', 'MyHandwriting', sans-serif; font-size:1.35em; line-height:21px !important; color:inherit;">${char}</span>`;
        }
      }
    }
  }
  htmlText = randomizedText;

  masterBox.innerHTML = htmlText;
  if (pastedImageSrc) {
    const image = document.createElement('img');
    image.className = 'uploaded-float';
    image.src = pastedImageSrc;
    masterBox.prepend(image);
  }
  captureZone.appendChild(masterBox);

  // ========== 启动 KaTeX 公式渲染 ==========
  onProgress({ stage: 'math', message: '正在渲染数学与物理公式...' });
  renderMathInElement(masterBox, {
    delimiters: [
      { left: '$$', right: '$$', display: true },
      { left: '$', right: '$', display: false }
    ],
    throwOnError: false
  });

  // ========== 【公式层级自适应】：简单公式/单一物理符号饱满化，复杂公式严格保真 ==========
  masterBox.querySelectorAll('.katex').forEach(k => {
    if (k.querySelector('.mfrac, .sqrt, .mtable, .op-symbol.large-op')) {
      k.classList.add('katex-complex');
    } else {
      k.classList.add('katex-simple');
    }
  });

  // ========== 【核心新特性】：将公式内所有符号接入用户 iPad 亲笔 5 套变体，公式内汉字接入 6 套手写汉字轮换 ==========
  formulaEngine.applyToKaTeX(masterBox, organicEngine);

  // ========== 美化根号为 5 套自然手写笔画 ==========
  beautifyRadicals(masterBox);

  // ========== 【避头尾法则 / 标点防孤行】确保标点符号与前字绑定，绝不出现行首孤点 ==========
  const punctRegex = /^[，。、；：？！,.;:?!’”'”）》〉】〕｝]$/;
  const spans = Array.from(masterBox.querySelectorAll('span.f1'));
  for (let i = 0; i < spans.length; i++) {
    const el = spans[i];
    const text = el.textContent.trim();
    if (punctRegex.test(text)) {
      // 1. 若该标点符号已经被包裹在 nowrap 容器中（例如已与公式在预处理阶段绑定），严禁跨节点挪动位置！
      if (el.closest('.kinsoku-wrap') || el.closest('[style*="nowrap"]')) {
        continue;
      }
      // 2. 获取其在真实 DOM 树中的紧邻前驱兄弟节点（杜绝跨公式跨节点错误错位）
      let prev = el.previousSibling;
      while (prev && prev.nodeType === Node.TEXT_NODE && prev.textContent.trim() === '') {
        prev = prev.previousSibling;
      }
      if (!prev) continue;
      // 避免重复包裹或与换行符错误包裹
      if (prev.nodeType === Node.ELEMENT_NODE && (prev.classList.contains('kinsoku-wrap') || prev.tagName === 'BR')) {
        continue;
      }
      const wrapper = document.createElement('span');
      wrapper.className = 'kinsoku-wrap';
      wrapper.style.cssText = 'white-space: nowrap !important; display: inline !important;';
      prev.parentNode.insertBefore(wrapper, prev);
      wrapper.appendChild(prev);
      wrapper.appendChild(el);
    }
  }

  // ========== 【V4 纸张纤维微洇】：注入微观纸张物理质感 SVG 滤镜 ==========
  ensureInkBleedFilter(captureZone, nonlinearIntensity);

  // 强制显式预加载与解码全部 6 套变体中文字体族、5 套用户手写公式变体字库，杜绝 html2canvas 异步绘制回退
  await Promise.all([
    preloadHandwritingFonts(),
    fitImage(masterBox.querySelector('.uploaded-float'), imageWidth)
  ]);
  let fontWaitCount = 0;
  while (
    (!document.fonts.check('21px MyHandwriting-Var1') ||
     !document.fonts.check('21px MyHandwriting-Var4') ||
     !document.fonts.check('21px UserFormula-Var1') ||
     !document.fonts.check('21px UserFormula-Var5')) &&
    fontWaitCount < 25
  ) {
    await new Promise(r => setTimeout(r, 100));
    fontWaitCount++;
  }
  await document.fonts.ready;

  // ========== 【手写分数线 5 套变体渲染】：在手写公式字体解码完毕后精确测量宽度并生成 5 套手写横画 SVG ==========
  beautifyFractionLines(masterBox, nonlinearIntensity);

  masterBox.querySelectorAll('img').forEach(img => {
    if (!img.classList.contains('uploaded-float')) {
      img.style.verticalAlign = 'middle';
    }
  });

  // ========== 【跨平台行高锁定核心】：行内公式零高度化，杜绝行框被撑高 ==========
  neutralizeInlineMath(masterBox);

  fitDisplayMath(masterBox);
  applyMacroLineDynamics(masterBox, nonlinearIntensity);
  if (onLayout) onLayout(masterBox);
  onProgress({ stage: 'slicing', message: '正在按行分页...' });

  const results = await renderPages(masterBox, captureZone, onProgress, pageWriting);
  onProgress({ stage: 'completed', message: '拟真手写排版全部完成！' });
  return results;
}

const GRID = 60;
const FIRST_ROWS = 13;
const NEXT_ROWS = 17;
const IMAGE_GAP = 10;

// 先确定浮图占用的真实宽高，避免图片解码后再次改变每行的断点。
async function fitImage(img, requestedWidth) {
  if (!img) return;
  try {
    await img.decode();
  } catch {
    throw new Error('配图无法读取，请更换图片后重试。');
  }
  const maxHeight = FIRST_ROWS * GRID - IMAGE_GAP;
  const scale = Math.min(requestedWidth / img.naturalWidth, maxHeight / img.naturalHeight);
  img.style.width = (img.naturalWidth * scale) + 'px';
  img.style.height = (img.naturalHeight * scale) + 'px';
}

// 先集中读尺寸，再写样式。每个独立公式占整数行，超过整页的方程组才按整页缩小。
function fitDisplayMath(root) {
  const blocks = Array.from(root.querySelectorAll('.katex-display'), el => {
    const math = el.querySelector('.katex');
    const html = el.querySelector('.katex-html');
    const height = html.getBoundingClientRect().height || el.offsetHeight || GRID;
    const width = Math.max(1, html.scrollWidth, math.scrollWidth);
    const available = el.clientWidth - parseFloat(getComputedStyle(el).paddingLeft);
    const rows = height <= 78 ? 1 : Math.min(NEXT_ROWS, Math.ceil(height / GRID));
    const scale = Math.min(1, (rows * GRID - 8) / height, available / width);
    return { el, math, rows, scale };
  });
  for (const { el, math, rows, scale } of blocks) {
    el.style.height = rows * GRID + 'px';
    el.style.display = 'flex';
    el.style.alignItems = 'center';
    el.style.justifyContent = 'flex-start';
    if (scale < 1) {
      math.style.transformOrigin = 'left center';
      math.style.transform = 'scale(' + scale + ')';
    }
  }
}

// 从连续排版中读取实际换行位置。公式视为一个整体，不读取其内部的隐藏 MathML、
// SVG 或上下标作为分页依据。读取完成后才移动节点，避免测量途中触发回流。
function measureRows(root) {
  const rows = [];
  let line = null;
  let spaces = '';
  function visit(node, red) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!node.textContent.trim()) {
        spaces += node.textContent;
        return;
      }
      // KaTeX 未能解析的原文也保留下来。
      const span = document.createElement('span');
      node.replaceWith(span);
      span.append(node);
      node = span;
    } else if (node.nodeType !== Node.ELEMENT_NODE) {
      return;
    } else if (node.matches('br')) {
      line = null;
      spaces = '';
      return;
    } else if (node.matches('.uploaded-float')) {
      return;
    } else if (!node.matches('.f1, .kx-wrap, .katex-display, .katex-error')) {
      for (const child of Array.from(node.childNodes)) visit(child, red || node.matches('.highlight'));
      return;
    }
    const rect = node.getBoundingClientRect();
    const display = node.classList.contains('katex-display');
    const y = (rect.top + rect.bottom) / 2;
    // 同一行的倾斜汉字与零高度公式基线会略有不同，不能直接比较 top。
    if (display || !line || Math.abs(line.y - y) > GRID / 2) {
      line = { y, units: display ? Math.round(rect.height / GRID) : 1, items: [] };
      rows.push(line);
    }
    line.items.push({ node, red, spaces });
    spaces = '';
    if (display) line = null;
  }
  for (const child of Array.from(root.childNodes)) visit(child, false);
  return rows;
}

function paginate(rows, hasImage) {
  const pages = [[]];
  let left = FIRST_ROWS;
  for (const row of rows) {
    // 首页首个公式比整个解析区还高时，避免单独生成一张空白首页。
    if (pages.length === 1 && !pages[0].length && !hasImage && row.units > FIRST_ROWS) {
      const el = row.items[0].node;
      const math = el.querySelector('.katex');
      const factor = (FIRST_ROWS * GRID - 8) / (row.units * GRID);
      math.style.transform += ' scale(' + factor + ')';
      row.units = FIRST_ROWS;
      el.style.height = FIRST_ROWS * GRID + 'px';
    }
    if (row.units > left) {
      pages.push([]);
      left = NEXT_ROWS;
    }
    pages[pages.length - 1].push(row);
    left -= row.units;
  }
  return pages;
}

function buildPage(rows, first, image) {
  const page = document.createElement('div');
  page.className = 'page-container';
  if (first) {
    page.innerHTML = '<div class="custom-box ans-box"><div class="custom-legend">答案</div>' +
      '<div class="ans-row"></div><div class="ans-row" style="padding-left:2em">' +
      '<span style="font-size:1.5em">见解析</span></div><div class="ans-row"></div></div>';
  }
  const box = document.createElement('div');
  box.className = 'custom-box exp-box';
  box.style.marginBottom = '0';
  box.innerHTML = '<div class="custom-legend">解析</div><div class="ruled-content ' +
    (first ? 'p1' : 'p2') + '"><div class="sliced-content"></div></div>';
  const content = box.querySelector('.sliced-content');
  if (first && image) content.append(image);
  for (const row of rows) {
    const line = document.createElement('div');
    line.className = 'print-row';
    line.style.height = row.units * GRID + 'px';
    let target = line;
    for (const { node, red, spaces } of row.items) {
      if (red && target === line) {
        target = document.createElement('span');
        target.className = 'highlight';
        line.append(target);
      } else if (!red) {
        target = line;
      }
      if (spaces) target.append(spaces);
      target.append(node);
    }
    content.append(line);
  }
  page.append(box);
  return page;
}

// 在截图副本上调整笔势。此时每行已分配到唯一一页，避免字号与疏密变化触发重新换行。
// 同一页使用连续的笔势，公式整体移动，不拆开上下标、根号与分数线。
function applyPageWriting(page, pageIndex, strength) {
  const lines = page.querySelectorAll('.print-row');
  const changes = [];
  let paragraph = true;
  let equationIndent = null;

  for (const [index, line] of lines.entries()) {
    const rect = line.getBoundingClientRect();
    const display = line.querySelector('.katex-display');
    const seed = line.textContent.charCodeAt(0) || 0;
    const noise = (channel, step = 0) => 2 * hash32(pageIndex + 1, index + 1, seed + step, channel) - 1;
    // 三至六个字共用一次运笔趋势，在锚点之间平滑过渡。
    const curve = (channel, t) => {
      const start = Math.floor(t);
      const f = t - start;
      const a = noise(channel, start);
      return a + (noise(channel, start + 1) - a) * f * f * (3 - 2 * f);
    };
    if (display) {
      const math = display.querySelector('.katex');
      const box = mathBox(math);
      if (box) {
        // 连续推导沿用上一式的缩进，仅微调起笔，长式优先保证完整。
        if (equationIndent === null) equationIndent = 33 + 38 * noise(11);
        const dx = Math.min(Math.max(0, rect.right - box.right - 4),
          Math.max(-10, equationIndent + 11 * noise(12)) * strength);
        const room = Math.max(0, Math.min(box.top - rect.top, rect.bottom - box.bottom) - 2);
        const dy = Math.min(5, room * 0.58) * strength * noise(13);
        const halfWidth = Math.max(1, (box.right - box.left) / 2);
        const angle = Math.min(0.026, (room - Math.abs(dy)) / halfWidth) * strength * noise(14);
        changes.push(() => {
          display.style.transformOrigin = (box.left - rect.left + halfWidth) + 'px center';
          display.style.transform = 'translate(' + dx + 'px,' + dy + 'px) rotate(' + angle + 'rad)';
        });
      }
      paragraph = false;
      continue;
    }
    equationIndent = null;
    // 保留上一阶段给不可断行的超宽公式设置的安全缩放。
    if (line.style.transform) {
      paragraph = false;
      continue;
    }
    const items = Array.from(line.querySelectorAll('.f1, .kx-wrap, .katex-error'));
    if (!items.length) continue;
    const last = items[items.length - 1].getBoundingClientRect();
    const width = Math.max(1, last.right - rect.left);
    const indent = (paragraph ? 29 + 18 * noise(1) : 14 + 12 * noise(1)) * strength;
    const pace = noise(2);
    // 笔速快时字形略收，行尾多留一点空间。行首与行尾均保留防裁切余量。
    const slack = (5 + 22 * Math.max(0, pace)) * strength;
    const scaleX = Math.min(1 - (0.012 + 0.088 * pace) * strength,
      Math.max(0.1, (rect.width - indent - slack) / width));
    const scaleY = 1 + (0.075 * noise(3) - 0.032 * pace) * strength;
    const lift = 4.6 * noise(4);
    const slope = 11 * noise(5);
    const bend = 5.8 * noise(6);
    const stride = 125 + 38 * noise(7);
    changes.push(() => {
      line.style.transformOrigin = 'left center';
      line.style.transform = 'translateX(' + indent + 'px) scale(' + scaleX + ',' + scaleY + ')';
    });

    let pause = 0;
    let previousDx = 0;
    for (const item of items) {
      const r = item.getBoundingClientRect();
      const x = (r.left + r.right) / 2 - rect.left;
      const t = Math.max(0, Math.min(1, x / width));
      const flow = x / stride;
      const local = curve(8, flow);
      const y = lift + slope * (t - 0.5) + bend * 4 * t * (1 - t) + 4.3 * local;
      // 首尾不额外拓宽，在逗号和句号后留出短暂停笔的空隙。
      const offset = Math.sin(Math.PI * t) * (5 * curve(9, flow) + pause) * strength;
      const dx = Math.max(previousDx - 1.8 * strength, Math.min(width - (r.right - rect.left) + slack, offset));
      previousDx = dx;
      let dy = Math.max(-8, Math.min(8, y)) * strength;
      if (item.classList.contains('kx-wrap')) {
        const box = mathBox(item);
        if (box) {
          const inset = 2 + Math.max(0, scaleY - 1) * GRID / 2;
          dy = Math.sign(dy) * Math.min(Math.abs(dy),
            Math.max(0, (dy > 0 ? rect.bottom - box.bottom : box.top - rect.top) - inset));
        }
      }
      const pressure = (curve(10, flow) + 1) / 2;
      changes.push(() => {
        item.style.position = 'relative';
        item.style.left = dx.toFixed(2) + 'px';
        item.style.top = dy.toFixed(2) + 'px';
        if (item.classList.contains('organic-char')) {
          item.style.opacity = (1 - 0.12 * pressure * strength).toFixed(3);
          const size = 1 + 0.058 * curve(15, flow) * strength;
          item.style.transform += ' scale(' + size.toFixed(3) + ')';
        }
      });
      pause = /^[，。；：！？]$/.test(item.textContent) ? 5 : pause * 0.58;
    }
    paragraph = /[。！？]$/.test(line.textContent.trim());
  }
  // 合并写入，避免逐字交替测量与回流。
  for (const apply of changes) apply();
}


// WebKit 有时在克隆文档首次布局之前就返回 fonts.ready。先触发布局，
// 再等该文档实际用到的字体加载完毕，避免导出时字宽变化导致行尾裁切。
async function preparePrintClone(doc, page) {
  page.getBoundingClientRect();
  await doc.fonts.ready;
  const adjustments = [];
  for (const row of page.querySelectorAll('.print-row')) {
    const bounds = row.getBoundingClientRect();
    const display = row.querySelector('.katex-display');
    if (display) {
      // 浮图旁的可用宽度可能比主排版盒窄。以最后实际落入的行宽为准。
      const math = display.querySelector('.katex');
      const box = mathBox(math);
      if (box && box.right > bounds.right && box.right > box.left) {
        const scale = (bounds.right - box.left) / (box.right - box.left);
        adjustments.push(() => {
          math.style.transformOrigin = 'left center';
          math.style.transform += ' scale(' + scale + ')';
        });
      }
      continue;
    }
    if (row.scrollWidth > row.clientWidth + 1) {
      // 例如不可断开的行内长公式紧邻浮图。只压缩确实超宽的行。
      const scale = row.clientWidth / row.scrollWidth;
      adjustments.push(() => {
        row.style.transformOrigin = 'left center';
        row.style.transform = 'scaleX(' + scale + ')';
      });
    }
    for (const formula of row.querySelectorAll('.kx-wrap > .katex')) {
      const box = mathBox(formula);
      if (!box || (box.top >= bounds.top && box.bottom <= bounds.bottom)) continue;
      const height = box.bottom - box.top;
      const scale = Math.min(1, (bounds.height - 4) / height);
      const dy = (bounds.top + bounds.bottom - box.top - box.bottom) / 2;
      adjustments.push(() => {
        formula.style.transformOrigin = 'left center';
        formula.style.transform = 'translateY(' + dy + 'px) scale(' + scale + ')';
      });
    }
  }
  for (const adjust of adjustments) adjust();
}

async function renderPages(master, captureZone, onProgress, pageWriting) {
  const image = master.querySelector('.uploaded-float');
  const rows = measureRows(master);
  if (!rows.length && !image) throw new Error('没有可排版的内容。');
  const pages = paginate(rows, Boolean(image));
  master.remove();
  const results = [];
  // html2canvas 每次都会克隆文档。其他页留在脱离文档的树中，不参与本页截图。
  for (let i = 0; i < pages.length; i++) {
    const page = buildPage(pages[i], i === 0, image);
    captureZone.append(page);
    onProgress({
      stage: 'rendering', current: i + 1, total: pages.length,
      message: '正在生成拟真手写 A4 视网膜图片 (第 ' + (i + 1) + ' / ' + pages.length + ' 页)...'
    });
    const canvas = await html2canvas(page, {
      scale: 2, backgroundColor: '#fdfdfe', useCORS: true, logging: false,
      ignoreElements: el => el.parentElement === document.body && !el.contains(captureZone),
      onclone: async (doc, clone) => {
        await preparePrintClone(doc, clone);
        if (pageWriting > 0) applyPageWriting(clone, i, Math.min(1, pageWriting));
      }
    });
    try {
      const dataUrl = canvas.toDataURL('image/jpeg', 0.98);
      if (dataUrl === 'data:,') throw new Error('图片生成失败，请检查可用内存。');
      results.push({ dataUrl, pageIndex: i + 1, width: canvas.width, height: canvas.height });
    } finally {
      canvas.width = canvas.height = 0;
      page.remove();
      pages[i] = null;
    }
  }
  return results;
}
