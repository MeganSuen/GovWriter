# GovWriter（稿主任）

[English](README.md) · **简体中文**

<img src="app/static/govwriter-wordmark.png" width="190" alt="稿主任中文标识">

稿主任是一个采用 LangGraph 编排的体制内写作智能体。

它面向中国党政机关、事业单位和国有企业的正式文稿写作，把机构站位、礼宾称谓、事实尺度、定点修改和交付规范变成智能体可以执行的判断。从活动原件、稿型准备到编辑核稿，同一条事实可以回到来源，也能随修订保留每一版的依据。

![包含活动侧栏、会务更正消息、主持稿版本及书签的文稿工作台](docs/images/manuscript-workspace.png)

*原高保真工作台本地实拍。使用模拟科技金融活动，按会务更正处理嘉宾正式职务和本场称谓。*

[产品功能图册](docs/showcase.zh-CN.md) · [可编辑 Word 样例](ui-preview/public/demo/host-v2.docx) · [45 条写作 Ruler](rules/RULER.zh-CN.md) · [快速开始](#快速开始)

## 正式文稿工作台

- **从活动材料准备写作。** 活动表单分开维护议程、讲话材料、会后记录和党建口吻等风格要求。主持稿准备卡核主持人身份，致辞稿核发言时间或可比范例，通讯稿核篇幅和栏目体例，避免不同稿型共用一张写作委托。[活动表单](ui-preview/components/miaobi/activity-form.tsx) · [准备卡](ui-preview/components/miaobi/workspace.tsx)
- **在稿件里查看一处修改。** 版本书签定位首稿和修订稿。改动虚线与称谓标注各有作用。选中文字可查看对应的议程或会务更正，也能引用到修改输入框。首稿原文仍可调阅对照。[稿件面板](ui-preview/components/miaobi/host-draft-panel.tsx) · [版本书签](ui-preview/components/miaobi/host-version-bookmarks.tsx)
- **交付可编辑的清洁稿。** 旧版公文格式生成器输出可编辑段落，设定中文字体、A4 页边距、固定行距、首行缩进和动态页码。下载样稿与工作台中的清洁正文取自同一份示例。[Word 生成器](govwriter_legacy/runtime/host_docx.py) · [Word 成品预览](docs/images/word-host-v2.png)
- **核对证书身份与权限。** 原管理界面展示证书登记和状态。独立签发模块登记设备认领，验证持钥证明，签发 X.509 客户端证书，并保持同设备重试的身份绑定。[证书管理页](ui-preview/app/whitelist-management/page.tsx) · [证书签发模块](govwriter_legacy/enrollment/service.py)

## 体制内写作智慧

| 判断 | 实际做法 |
| --- | --- |
| 机构站位 | 区分礼貌承接与代表机构表态。主持人可以按议程递话、介绍和致谢，由获授权的发言人表达政策或业务承诺。 |
| 礼宾与称谓 | 分开核对到场名单和发言安排。开场用机构、完整职务和姓名，转场用合宜的现场短称。涉及党内职务时沿原材料和场合确定党职、行政职务的表达顺序。 |
| 排定、实讲和业务实绩 | 议程证明安排，备稿证明准备内容，会后记录证明实到和实绩。示例中的融资需求交流在通讯稿中按咨询写，咨询、受理、审批、签约和放款分别判断。 |
| 事实继承 | 旧版本提供文字和结构底稿。新事实由本场有效更正及其原证承担。修订模块继承已核事实，局部文字改动可用原段哈希绑定，保护范围外原文。 |
| 稿型差异 | 主持稿服务现场和议程，致辞稿服从发言身份和分寸，通讯稿交代发生的事情和机构做过的具体工作。 |

可直接阅读 [45 条 Ruler](rules/RULER.zh-CN.md)、[写作指南](rules/ordinary-news/writing_guide.json)、[普通通讯规则](rules/ordinary-news/product_rule_govwriter_news.json)及[交付规则](rules/ordinary-news/delivery_gate.json)。

## 工程如何配合

```mermaid
flowchart LR
    I[准备卡、材料与授权知识] --> P[写前核证]
    P -->|缺必要事实| Q[澄清续办]
    Q -. 补料 .-> I
    P --> S[选材并冻结证据清单]
    S --> W[写稿并持久保存原稿]
    W --> D[交付不可变版本]
    D --> V[页面、清洁复制与 DOCX]
```

[普通通讯 LangGraph 主干](app/workflows/news.py)结合业务 SQLite、独立图检查点及已保存的实际答卷，从已完成环节恢复。[证据处理](app/workflows/news_evidence.py)与[交付事务](app/core/store.py)让原段、修订和取件始终对应保存版本。[知识接入契约](docs/knowledge.md)校验清单摘要及取用范围，两套知识库独立发布。

[文字稿工作台](ui-preview/)使用原高保真组件和独立模拟数据，历史版本是用于说明取舍的示例稿。[已提取的旧版文字稿模块](govwriter_legacy/README.md)可独立运行，包括排版、礼宾名单与称谓、事实继承和局部改文、证书登记及签发。

## 快速开始

### 文字稿工作台

使用 Node.js 24 和 pnpm 10。打开 `localhost:3000`，在主持稿工作区返回稿型选择可查看三种准备卡，点击活动标题可查议程、写作风格和参考材料。

```sh
cd ui-preview
pnpm install --frozen-lockfile
NEXT_TELEMETRY_DISABLED=1 pnpm build
NEXT_TELEMETRY_DISABLED=1 pnpm start
```

### 普通通讯运行时和可编辑 Word

在 macOS 或 Linux 上使用 Python 3.12，从仓库根目录运行。

```sh
demo="$(mktemp -d)"
python3.12 -m venv "$demo/venv"
"$demo/venv/bin/python" -m pip install -r requirements.lock
"$demo/venv/bin/python" -m govwriter_legacy ui-preview/public/demo/host-v2.txt "$demo/host.docx"
mkdir "$demo/data"
"$demo/venv/bin/python" -m app --data "$demo/data" issue --output "$demo/data/local.token"
"$demo/venv/bin/python" -m app --data "$demo/data" serve
```

FastAPI 工作台地址为 `localhost:8765`，令牌位于 `"$demo/data/local.token"`。真实写稿需要已发布的规则与知识包以及单独批准的模型调用合同，当前试跑入单截止至上海时间 2026 年 12 月 31 日 23:59。证书可选依赖及权限说明见[独立模块验证](govwriter_legacy/README.md)和[mTLS 参考适配器](examples/mtls/README.md)。

普通通讯沿用已验收的 34 项受控回归。三种稿型的工作台独立预览，旧版模块可单独验证。真实模型写作仍在研发。
