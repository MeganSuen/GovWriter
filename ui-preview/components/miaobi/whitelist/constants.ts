export const TACTILE_BTN_CLASS =
  'shrink-0 whitespace-nowrap rounded-md border border-hairline-strong bg-white px-4 py-1.5 text-[13px] font-medium text-ink shadow-raise transition-all duration-150 hover:border-ink-faint hover:bg-paper active:scale-[0.98] active:bg-paper-sink'

/** 表格列头（含「操作」）font-family，与 body 默认 sans 一致 */
export const TABLE_HEADER_FONT_CLASS = 'font-sans'

/** 激活主页签：上/左/右方向阴影，底部无阴影 */
export const ACTIVE_TAB_SHADOW_CLASS =
  'shadow-[-2px_0_5px_-2px_rgba(30,50,90,0.07),2px_0_5px_-2px_rgba(30,50,90,0.07),0_-2px_6px_-2px_rgba(30,50,90,0.06)]'

/** 未激活主页签：底部克制阴影，视觉上被压在后面 */
export const INACTIVE_TAB_SHADOW_CLASS = 'shadow-[0_2px_5px_-1px_rgba(30,50,90,0.06)]'

/** 已通过「移除」单按钮：同质感，略宽于批准/拒绝 */
export const REMOVE_BTN_CLASS =
  'shrink-0 whitespace-nowrap rounded-md border border-hairline-strong bg-white px-6 py-1.5 text-[13px] font-medium text-ink shadow-raise transition-all duration-150 hover:border-ink-faint hover:bg-paper active:scale-[0.98] active:bg-paper-sink'

export const ACTION_BTN_CLASS =
  'brand-btn w-[128px] shrink-0 rounded-lg px-4 py-2 text-center text-[13px] font-medium'

/** 七列比例：姓名 10｜工号 9｜邮箱 25｜电话 15｜操作 15｜添加方式 11｜时间 15 */
export const TABLE_COLUMN_TEMPLATE = '10fr 9fr 25fr 15fr 15fr 11fr 15fr'

/** 前五列占比 74fr；表格总宽 = 100/74 × 容器，使后两列落入横向滚动区 */
export const TABLE_SCROLL_WIDTH = `${(100 / 74) * 100}%`
