// Minimal DOM builder. Text is always inserted as text nodes (no HTML injection).
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export const hex = (color) => `#${color.toString(16).padStart(6, '0')}`;

export function button(label, onclick, props = {}) {
  return h('button', { type: 'button', onclick, ...props, class: `btn ${props.class ?? ''}` }, label);
}
