const TIME_ONLY = /^(?:(?:[01]?\d|2[0-3])[:：][0-5]\d)(?:\s*[-—–至~～]\s*(?:[01]?\d|2[0-3])[:：][0-5]\d)?$/
const LAYOUT_ONLY = /^(?:(?:活动|会议)?议程(?:安排)?|具体议程(?:安排)?如下|时间|内容|环节|发言人)\s*[：:]?$/
const NON_AGENDA_SECTION = /^(?:[一二三四五六七八九十百]+[、.]|\d+[、.])\s*(?:活动名称|活动时间|活动地点|活动性质|活动主题|主办单位|承办单位|协办单位|支持单位|出席人员|出席单位|嘉宾名单|人员名单|仪式安排)$/
const FORM_FIELD = /^(?:活动名称|活动时间|活动地点|活动性质|活动主题|主办单位|承办单位|协办单位|支持单位)\s*[：:]/
const TIME_MARKER = /(?:[01]?\d|2[0-3])[:：][0-5]\d/
const AGENDA_ACTION = /(?:报到|签到|入场|开场|开幕|主持|介绍|致辞|讲话|发言|演讲|分享|汇报|报告|发布|启动|揭牌|签约|授牌|颁奖|宣誓|合影|参观|调研|座谈|交流|研讨|讨论|对话|访谈|问答|答疑|互动|展示|演示|推介|路演|观看|播放|宣读|总结|闭幕|结束|茶歇|休息|用餐|退场|离场|串场|\bregistration\b|\bcheck[ -]?in\b|\bopening\b|\bwelcome\b|\bremarks?\b|\bintroductions?\b|\bkeynote\b|\bspeeches?\b|\bpresentations?\b|\bsharing\b|\breports?\b|\blaunch\b|\bunveiling\b|\bsigning\b|\bawards?\b|\bpledge\b|\bphotos?\b|\btours?\b|\bvisits?\b|\bpanel\b|\broundtable\b|\bdiscussion\b|\bdialogue\b|\bq\s*&\s*a\b|\bworkshop\b|\bseminar\b|\bnetworking\b|\bsummary\b|\bclosing\b|\bbreak\b|\blunch\b|\bdinner\b)/iu

function effectiveAgendaText(line: string): string {
  return line
    .trim()
    .replace(/^(?:[-•·]|[（(][一二三四五六七八九十百\d]+[）)]|[一二三四五六七八九十百\d]+[、.])\s*/, '')
    .replace(/^(?:(?:[01]?\d|2[0-3])[:：][0-5]\d)(?:\s*[-—–至~～]\s*(?:[01]?\d|2[0-3])[:：][0-5]\d)?\s*/, '')
    .trim()
}

export function hasEffectiveAgendaItem(value: string): boolean {
  return value.split(/\r?\n/).some((raw) => {
    const line = raw.trim()
    if (!line || TIME_ONLY.test(line) || LAYOUT_ONLY.test(line) || NON_AGENDA_SECTION.test(line) || FORM_FIELD.test(line)) return false
    const effective = effectiveAgendaText(line)
    if (!effective || TIME_ONLY.test(effective) || LAYOUT_ONLY.test(effective)) return false
    const candidate = effective.replace(/[\s：:，,。；;、.!！?？()（）[\]【】_-]/g, '')
    return /[\p{L}\p{N}]/u.test(candidate) && candidate.length >= 2 &&
      (TIME_MARKER.test(line) || AGENDA_ACTION.test(effective))
  })
}
