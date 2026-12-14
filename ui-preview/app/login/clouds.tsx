'use client'

/*
  10 种轮廓差异明显的云朵 SVG，静态布局，运行时不跳位。
  形状分类：
    A  极扁长平铺云（宽高比 ~5:1）
    B  蓬松塔型积云（高耸，多峰）
    C  不对称双核云（左高右低）
    D  碎片棉花糖（散点圆）
    E  超宽云堡（城垛轮廓）
    F  卷积薄羽云（超扁，边缘锯齿）
    G  孤云小朵（近圆，独立）
    H  三叶并排云（三个独立鼓包）
    I  低伏碎层云（多段短椭圆水平排布）
    J  重叠晕染云（两层，下层扩散）
*/

type CloudShape = {
  viewBox: string
  path: React.ReactNode
}

// 每个 shape 独立 gradient id，避免 SVG 全局污染
const SHAPES: CloudShape[] = [

  // A — 极扁长平铺云（宽高比约 5:1，边缘柔和波浪）
  {
    viewBox: '0 0 320 64',
    path: (
      <>
        <defs>
          <linearGradient id="lcA" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#ffffff" />
            <stop offset="1" stopColor="#e4f1ff" stopOpacity="0.9" />
          </linearGradient>
        </defs>
        <ellipse cx="160" cy="52" rx="154" ry="11" fill="url(#lcA)" />
        <ellipse cx="72"  cy="40" rx="60"  ry="20" fill="url(#lcA)" />
        <ellipse cx="160" cy="36" rx="70"  ry="22" fill="url(#lcA)" />
        <ellipse cx="258" cy="42" rx="54"  ry="18" fill="url(#lcA)" />
        <ellipse cx="36"  cy="48" rx="32"  ry="12" fill="url(#lcA)" />
        <ellipse cx="296" cy="48" rx="24"  ry="10" fill="url(#lcA)" />
      </>
    ),
  },

  // B — 蓬松塔型积云（明显高耸，三个主峰叠加）
  {
    viewBox: '0 0 180 140',
    path: (
      <>
        <defs>
          <linearGradient id="lcB" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#ffffff" />
            <stop offset="1" stopColor="#dceeff" />
          </linearGradient>
        </defs>
        <ellipse cx="90"  cy="120" rx="82" ry="18" fill="url(#lcB)" />
        <ellipse cx="54"  cy="94"  rx="40" ry="34" fill="url(#lcB)" />
        <ellipse cx="110" cy="86"  rx="48" ry="42" fill="url(#lcB)" />
        <ellipse cx="76"  cy="58"  rx="32" ry="30" fill="url(#lcB)" />
        <ellipse cx="114" cy="48"  rx="34" ry="32" fill="url(#lcB)" />
        <ellipse cx="90"  cy="26"  rx="22" ry="24" fill="url(#lcB)" />
      </>
    ),
  },

  // C — 不对称双核云（左侧高耸，右侧扁矮，整体向右延伸）
  {
    viewBox: '0 0 260 110',
    path: (
      <>
        <defs>
          <linearGradient id="lcC" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#ffffff" />
            <stop offset="1" stopColor="#e0edfb" />
          </linearGradient>
        </defs>
        <ellipse cx="130" cy="90" rx="124" ry="18" fill="url(#lcC)" />
        <ellipse cx="62"  cy="70" rx="50"  ry="36" fill="url(#lcC)" />
        <ellipse cx="48"  cy="44" rx="34"  ry="30" fill="url(#lcC)" />
        <ellipse cx="78"  cy="28" rx="22"  ry="20" fill="url(#lcC)" />
        <ellipse cx="160" cy="74" rx="64"  ry="26" fill="url(#lcC)" />
        <ellipse cx="210" cy="66" rx="36"  ry="20" fill="url(#lcC)" />
        <ellipse cx="148" cy="58" rx="28"  ry="20" fill="url(#lcC)" />
      </>
    ),
  },

  // D — 碎片棉花糖（5 个大小不一的圆形散开，不用椭圆）
  {
    viewBox: '0 0 200 90',
    path: (
      <>
        <defs>
          <linearGradient id="lcD" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#ffffff" />
            <stop offset="1" stopColor="#eaf5ff" />
          </linearGradient>
        </defs>
        <circle cx="38"  cy="54" r="24"          fill="url(#lcD)" />
        <circle cx="80"  cy="44" r="32"          fill="url(#lcD)" />
        <circle cx="128" cy="46" r="28"          fill="url(#lcD)" />
        <circle cx="166" cy="55" r="20"          fill="url(#lcD)" />
        <circle cx="104" cy="66" r="16"          fill="url(#lcD)" />
        <ellipse cx="100" cy="72" rx="78" ry="14" fill="url(#lcD)" />
      </>
    ),
  },

  // E — 超宽云堡（类城垛：5 个大鼓包并排，底部连贯）
  {
    viewBox: '0 0 400 100',
    path: (
      <>
        <defs>
          <linearGradient id="lcE" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#ffffff" />
            <stop offset="1" stopColor="#e2eefa" />
          </linearGradient>
        </defs>
        <ellipse cx="200" cy="82" rx="196" ry="16" fill="url(#lcE)" />
        <ellipse cx="50"  cy="62" rx="44"  ry="30" fill="url(#lcE)" />
        <ellipse cx="130" cy="56" rx="50"  ry="36" fill="url(#lcE)" />
        <ellipse cx="200" cy="52" rx="46"  ry="38" fill="url(#lcE)" />
        <ellipse cx="272" cy="56" rx="50"  ry="36" fill="url(#lcE)" />
        <ellipse cx="352" cy="62" rx="44"  ry="30" fill="url(#lcE)" />
        <ellipse cx="130" cy="36" rx="28"  ry="20" fill="url(#lcE)" />
        <ellipse cx="200" cy="28" rx="30"  ry="22" fill="url(#lcE)" />
        <ellipse cx="272" cy="34" rx="28"  ry="20" fill="url(#lcE)" />
      </>
    ),
  },

  // F — 卷积薄羽云（极扁，高度极低，顶部有不规则小突起）
  {
    viewBox: '0 0 300 48',
    path: (
      <>
        <defs>
          <linearGradient id="lcF" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#ffffff" stopOpacity="0.88" />
            <stop offset="1" stopColor="#d8ecff" stopOpacity="0.7" />
          </linearGradient>
        </defs>
        <ellipse cx="150" cy="38" rx="146" ry="9"  fill="url(#lcF)" />
        <ellipse cx="56"  cy="30" rx="44"  ry="14" fill="url(#lcF)" />
        <ellipse cx="130" cy="26" rx="52"  ry="16" fill="url(#lcF)" />
        <ellipse cx="218" cy="28" rx="48"  ry="14" fill="url(#lcF)" />
        <ellipse cx="40"  cy="22" rx="18"  ry="10" fill="url(#lcF)" />
        <ellipse cx="148" cy="16" rx="22"  ry="10" fill="url(#lcF)" />
        <ellipse cx="244" cy="20" rx="16"  ry="8"  fill="url(#lcF)" />
      </>
    ),
  },

  // G — 孤云小朵（接近正圆，单独小朵，轮廓简洁）
  {
    viewBox: '0 0 110 80',
    path: (
      <>
        <defs>
          <linearGradient id="lcG" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#ffffff" />
            <stop offset="1" stopColor="#edf5ff" />
          </linearGradient>
        </defs>
        <ellipse cx="55" cy="66" rx="48" ry="12" fill="url(#lcG)" />
        <circle  cx="40" cy="48" r="22"          fill="url(#lcG)" />
        <circle  cx="64" cy="42" r="26"          fill="url(#lcG)" />
        <circle  cx="82" cy="52" r="18"          fill="url(#lcG)" />
        <circle  cx="48" cy="34" r="14"          fill="url(#lcG)" />
      </>
    ),
  },

  // H — 三叶并排云（三簇独立鼓包，中间略高，视觉感强）
  {
    viewBox: '0 0 280 90',
    path: (
      <>
        <defs>
          <linearGradient id="lcH" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#ffffff" />
            <stop offset="1" stopColor="#e6f2fc" />
          </linearGradient>
        </defs>
        <ellipse cx="140" cy="76" rx="134" ry="13" fill="url(#lcH)" />
        {/* 左簇 */}
        <ellipse cx="48"  cy="58" rx="38"  ry="26" fill="url(#lcH)" />
        <ellipse cx="48"  cy="38" rx="24"  ry="20" fill="url(#lcH)" />
        {/* 中簇（最高） */}
        <ellipse cx="140" cy="50" rx="44"  ry="32" fill="url(#lcH)" />
        <ellipse cx="140" cy="28" rx="28"  ry="24" fill="url(#lcH)" />
        <ellipse cx="140" cy="12" rx="16"  ry="14" fill="url(#lcH)" />
        {/* 右簇 */}
        <ellipse cx="234" cy="58" rx="38"  ry="26" fill="url(#lcH)" />
        <ellipse cx="234" cy="38" rx="22"  ry="18" fill="url(#lcH)" />
      </>
    ),
  },

  // I — 低伏碎层云（多段短椭圆，水平拉开，高度很低）
  {
    viewBox: '0 0 340 44',
    path: (
      <>
        <defs>
          <linearGradient id="lcI" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#ffffff" stopOpacity="0.82" />
            <stop offset="1" stopColor="#dce8f5" stopOpacity="0.6" />
          </linearGradient>
        </defs>
        <ellipse cx="42"  cy="32" rx="38" ry="11" fill="url(#lcI)" />
        <ellipse cx="40"  cy="22" rx="22" ry="12" fill="url(#lcI)" />
        <ellipse cx="110" cy="30" rx="44" ry="10" fill="url(#lcI)" />
        <ellipse cx="112" cy="20" rx="26" ry="12" fill="url(#lcI)" />
        <ellipse cx="186" cy="34" rx="36" ry="9"  fill="url(#lcI)" />
        <ellipse cx="260" cy="30" rx="48" ry="11" fill="url(#lcI)" />
        <ellipse cx="264" cy="20" rx="28" ry="12" fill="url(#lcI)" />
        <ellipse cx="316" cy="32" rx="24" ry="9"  fill="url(#lcI)" />
      </>
    ),
  },

  // J — 重叠晕染云（前后两层，下层淡化扩散，有景深感）
  {
    viewBox: '0 0 220 100',
    path: (
      <>
        <defs>
          <linearGradient id="lcJ-back" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#e8f4ff" stopOpacity="0.7" />
            <stop offset="1" stopColor="#c8dfff" stopOpacity="0.3" />
          </linearGradient>
          <linearGradient id="lcJ-front" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#ffffff" />
            <stop offset="1" stopColor="#ddeeff" />
          </linearGradient>
        </defs>
        {/* 后层：扩散晕 */}
        <ellipse cx="110" cy="74" rx="104" ry="24" fill="url(#lcJ-back)" />
        <ellipse cx="78"  cy="52" rx="66"  ry="40" fill="url(#lcJ-back)" />
        <ellipse cx="148" cy="48" rx="58"  ry="36" fill="url(#lcJ-back)" />
        {/* 前层：清晰主体 */}
        <ellipse cx="110" cy="82" rx="92"  ry="16" fill="url(#lcJ-front)" />
        <ellipse cx="70"  cy="64" rx="52"  ry="30" fill="url(#lcJ-front)" />
        <ellipse cx="144" cy="60" rx="50"  ry="28" fill="url(#lcJ-front)" />
        <ellipse cx="96"  cy="44" rx="36"  ry="26" fill="url(#lcJ-front)" />
        <ellipse cx="140" cy="38" rx="32"  ry="22" fill="url(#lcJ-front)" />
      </>
    ),
  },
]

/*
  静态布局参数——永不在运行时随机化。
  每行：[shapeIndex, top%, widthPx, opacity, durationSec, delayNegSec, blurPx]

  分层原则：
  - 近景 (blur 0–1)：大尺寸，高不透明，速度较快（duration 短）
  - 中景 (blur 2–4)：中等，opacity 0.55–0.75
  - 远景 (blur 6–12)：小或细，opacity 0.25–0.45，速度慢
  - delay 负值让云朵在页面打开时就已进入视野
  - 同类形状分配在不同 top、不同速度，避免叠影同步
*/
type CloudSpec = [
  shapeIndex: number,
  top: number,
  width: number,
  opacity: number,
  duration: number,
  delay: number,
  blur: number,
]

const SPECS: CloudSpec[] = [
  // 近景
  [3,   6,  240, 0.88, 40,  -11,  0],   // D 碎片棉花糖，左上近景
  [6,  18,  150, 0.82, 48,  -20,  0],   // G 孤云小朵，中左近景
  [0,   3,  350, 0.78, 36,   -6,  1],   // A 极扁长，顶部近景
  // 中景
  [1,  10,  260, 0.62, 56,  -24,  2],   // B 蓬松塔型
  [7,  14,  300, 0.55, 62,  -30,  2],   // H 三叶并排
  [9,  21,  280, 0.50, 58,  -15,  3],   // J 重叠晕染
  [2,   1,  360, 0.45, 43,   -9,  3],   // C 不对称双核，顶部
  // 远景
  [4,   8,  480, 0.32, 34,   -4,  7],   // E 超宽云堡，高处淡
  [8,  25,  380, 0.28, 74,  -38,  9],   // I 低伏碎层云，极远底部
  [5,  12,  320, 0.22, 80,  -42, 12],   // F 卷积薄羽云，最远
  // 补充：再来两朵填补右侧空白感
  [6,   4,  110, 0.70, 52,  -18,  0],   // G 孤云，右侧顶部
  [3,  16,  180, 0.60, 66,  -33,  1],   // D 碎片，中部补位
]

export function CloudLayer() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {SPECS.map(([shapeIdx, top, width, opacity, duration, delay, blur], i) => {
        const shape = SHAPES[shapeIdx]
        const filterParts: string[] = [
          'drop-shadow(0 8px 18px rgba(60,120,200,0.08))',
        ]
        if (blur > 0) filterParts.push(`blur(${blur}px)`)

        return (
          <div
            key={i}
            className="absolute cloud-float"
            style={{
              top: `${top}%`,
              width: `${width}px`,
              opacity,
              animationDuration: `${duration}s`,
              animationDelay: `${delay}s`,
              filter: filterParts.join(' '),
            }}
          >
            <svg
              viewBox={shape.viewBox}
              style={{ display: 'block', width: '100%', height: 'auto' }}
            >
              {shape.path}
            </svg>
          </div>
        )
      })}
    </div>
  )
}
