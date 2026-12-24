// Preact 11 no longer adds "px" to numbers in inline styles, so `style={{ marginTop: 8 }}` did nothing, without a warning.
// Restores it for elements (as preact/compat does, which this app does not use – see ui.tsx).
import { options } from 'preact';

const UNITLESS = /^(-|--)|opacity|zIndex|flex|order|lineHeight|fontWeight|columnCount|orphans|widows|zoom|scale|tabSize|aspectRatio|gridRow|gridColumn|gridArea|lineClamp|animationIterationCount|fillOpacity|strokeOpacity|strokeDash|strokeWidth/i;
export function withPx(style: Record<string, unknown>): Record<string, unknown> {
  let out = style;
  for (const k in style) if (typeof style[k] === 'number' && style[k] !== 0 && !UNITLESS.test(k)) { if (out === style) out = { ...style }; out[k] = style[k] + 'px'; }
  return out;
}
const prev = options.vnode;
options.vnode = (v: any) => {
  if (typeof v.type === 'string' && v.props?.style && typeof v.props.style === 'object') v.props.style = withPx(v.props.style);
  prev?.(v);
};
