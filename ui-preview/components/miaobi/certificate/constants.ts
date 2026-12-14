export {
  ACTIVE_TAB_SHADOW_CLASS,
  INACTIVE_TAB_SHADOW_CLASS,
  TABLE_HEADER_FONT_CLASS,
  TACTILE_BTN_CLASS,
  REMOVE_BTN_CLASS,
} from '@/components/miaobi/whitelist/constants'

/** 八列：昵称 12｜邮箱 22｜管理员 8｜状态 10｜编号 14｜签发 12｜最近使用 12｜操作 10 */
export const CERT_TABLE_COLUMN_TEMPLATE = '12fr 22fr 8fr 10fr 14fr 12fr 12fr 10fr'

/** 前五列占比 66fr；表格总宽 = 100/66 × 容器，使后三列落入横向滚动区 */
export const CERT_TABLE_SCROLL_WIDTH = `${(100 / 66) * 100}%`
