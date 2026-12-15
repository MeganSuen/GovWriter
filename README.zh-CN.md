<p align="center">
  <img src="docs/images/brand/govwriter-wordmark.en.png" width="34%" alt="GovWriter English wordmark">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="app/static/govwriter-wordmark.png" width="22%" alt="稿主任中文标识">
</p>

<p align="center">
  <img src="docs/images/badges/python.svg" alt="Python 3.12">
  <img src="docs/images/badges/langgraph.svg" alt="LangGraph · Agent">
  <img src="docs/images/badges/fastapi.svg" alt="FastAPI · Backend">
  <img src="docs/images/badges/nextjs.svg" alt="Next.js · Frontend">
  <img src="docs/images/badges/sqlite.svg" alt="SQLite · Storage">
  <a href="LICENSE"><img src="docs/images/badges/apache-2.0.svg" alt="Apache-2.0 许可证"></a>
  <br>
  <img src="docs/images/badges/institutional-writing.zh-CN.svg" alt="体制内写作">
  <img src="docs/images/badges/domain-rules.zh-CN.svg" alt="45 条写作规则">
</p>

<p align="center">
  <a href="README.md" lang="en">English</a> · <strong>简体中文</strong>
</p>

## 产品概述

稿主任是一个采用 LangGraph 编排的体制内写作智能体，面向中国党政机关、事业单位和国有企业的正式文稿写作。它把体制内写作智慧融入智能体工作流，让稿件用语符合发言权限和机构站位，让礼宾称谓经过核对，让专业业务判断和重要表述有据可查。

**设计原则**

- 优先保障完整文稿交付，任务中断后可续办。
- 前置必要澄清，避免无谓中断。
- 明确各环节的输入、判断、依据和交接。
- 工作流、知识治理与审计证据各自独立、可追溯。

[工作流总览](#工作流总览) · [文稿工作台](#身份核验与正式文稿工作台) · [礼宾称谓](#礼宾称谓与身份核验) · [有据修订](#逐版核稿与有据修订) · [领域知识](#机构职务体系与领域知识) · [LangGraph 架构](#agent-工作流与工程架构) · [快速开始](#快速开始)

## 工作流总览

<p align="center">
  <img src="docs/images/workflow-architecture.zh-CN.png" width="1000" alt="稿主任产品架构，含四个 LangGraph 节点、澄清续办分支与工程保障">
</p>

*图为产品架构全景，当前实现见下方各模块说明。*

## 身份核验与正式文稿工作台

证书身份是机构内部工作台的一项设计。编辑进入后，以活动为单位组织文稿、议程、讲话稿和会后记录。下方产品画面采用虚构的科技金融交流会，身份入口使用模拟账号。[证书登记与签发](govwriter_legacy/enrollment/service.py) · [mTLS 身份适配器](examples/mtls/README.md)

<img src="docs/images/product/workspace-overview/verified-entry.png" width="860" alt="证书身份验证成功界面">

*工作台入口展示已核验的身份。*

<img src="docs/images/product/workspace-overview/workspace-welcome.png" width="860" alt="带有活动侧栏的政企文稿写作工作台">

*通过活动侧栏进入同一场活动的文稿与原始材料。*

## 议程取材与写作口径

从上传议程文件开始。编辑对照原件复核活动主题、时间、地点、出席人员和议程顺序，分别确认谁出席、谁发言。[活动表单](ui-preview/components/miaobi/activity-form.tsx)

<img src="docs/images/product/preparation-cards/agenda-upload.png" width="740" alt="上传议程文件并复核提取出的活动信息">

*议程原件与可编辑的活动信息可以对照核验。*

<img src="docs/images/product/preparation-cards/agenda-and-activity.png" width="740" alt="待核对的活动主题、时间、地点和分项议程">

*逐项核对主持人、发言人和环节衔接。*

结合机构身份和活动场合确定写作口径。语气、党建口吻、专业度、内容风格和活动性质共同决定稿件的重点及表述分寸。

<img src="docs/images/product/style-and-guidance/writing-controls.png" width="740" alt="语气、党建口吻、专业度、内容风格和活动性质设置">

*把场合与机构职责转化为具体的写作要求。*

## 稿型适配与专属写作准备

**主持稿**先核主持人身份和议程衔接。**致辞稿**先核发言人的职务、代表机构发言的权限及发言时长。**通讯稿**先核实际出席、活动过程和有记录支持的成果，再确定篇幅与报道体例。[稿型准备卡](ui-preview/components/miaobi/workspace.tsx)

<p align="center">
  <img src="docs/images/product/preparation-cards/multi-genre-brief.png" width="520" alt="填写发言人完整职务、姓名、发言时长与发言范例的致辞稿准备卡">
</p>

*致辞稿准备卡把发言人的完整职务和发言时长放在起草之前。*

PPT 准备卡以配套讲话稿定稿为主要依据，并设置模板、页数、目录页和页面文字密度。PPT 生成仍在开发中。

<p align="center">
  <img src="docs/images/product/preparation-cards/presentation-template.png" width="440" alt="展示讲话稿定稿、页数、目录、模板和页面文字密度设置的 PPT 准备卡">
</p>

*准备卡展示了由定稿讲话形成演示文稿的产品设计。*

## 逐版核稿与有据修订

版本书签帮助编辑回到底稿、比对历次版本，并在原文上下文中复核改动。图中的修订用于展示编辑流程。[版本书签](ui-preview/components/miaobi/host-version-bookmarks.tsx) · [稿件核对面板](ui-preview/components/miaobi/host-draft-panel.tsx)

<img src="docs/images/product/review-and-evidence/versioned-manuscript-workspace.png" width="860" alt="含正文、改动标记和七个示例版本书签的完整工作台">

*在同一工作区查看正文、版本历史和待人工核对的表述。*

### 礼宾称谓与身份核验

以本场名单和会务更正核对机构、党内职务、行政或业务职务及姓名。开场介绍使用经核对的正式称谓，议程衔接采用合宜的现场短称。存疑的称谓会标记为待人工复核。

<img src="docs/images/product/review-and-evidence/guest-honorific-verification.png" width="840" alt="嘉宾待确认称谓及出席确认单依据">

*悬停待确认称谓，可对照会务组确认的出席名单。*

### 选区依据与事实边界

选中稿件文字，可以查看与本版表述对应的议程项或上传材料。

<img src="docs/images/product/review-and-evidence/selection-actions-and-sources.png" width="840" alt="选中文稿文字并查看对应的原始议程条目">

*依据浮窗定位嘉宾介绍所引用的议程项。*

议程衔接语用于交接环节。涉及出席、审批或业务成果的表述，需要由能够支持该事实的材料承担。

<img src="docs/images/product/review-and-evidence/unsupported-claim-boundary.png" width="860" alt="依据浮窗将选中文字识别为议程衔接语">

*浮窗明确所选文字的作用是衔接议程。*

公开政策图展示了如何把政策表述定位到公开原文的具体条款。这是政策依据在工作台中的呈现示例。[中国政府网《国务院办公厅关于做好金融“五篇大文章”的指导意见》](https://app.www.gov.cn/govdata/gov/202503/05/525163/article.html)

<img src="docs/images/product/review-and-evidence/online-policy-evidence.png" width="840" alt="选中科技金融政策表述并查看中国政府网原文依据">

*政策依据卡标明了文件出处及相应条款。*

### 定点询问与有据改稿

「询问主任」把选中的文字引用到修订请求中，编辑可以明确要核对或改写的具体表述。以企业融资需求交流为例，修订时分别核对咨询、受理、审批、签约和投放，按会务材料能够支持的业务状态落笔。[有据修订模块](govwriter_legacy/runtime/host_revision.py)

<img src="docs/images/product/review-and-evidence/quote-to-revision.png" width="860" alt="引用稿件选区并要求区分融资咨询、审批与放款的修改指令">

*引用选区把修订要求落到具体文字及其事实判断上。*

## 清洁文稿与正式交付

交付前由编辑复核待确认表述。工作台保留核稿标记和提示，导出使用该保存版本的清洁正文，并保留段落顺序。旧版 Word 生成器输出可编辑的 A4 文档，设置中文字体、固定 28 磅行距、32 磅首行缩进和页码字段。下方链接提供独立生成的主持稿样例。[Word 生成器](govwriter_legacy/runtime/host_docx.py) · [可编辑 DOCX 样例](ui-preview/public/demo/host-v2.docx)

<img src="docs/images/product/word-output/review-status-and-clean-word.png" width="560" alt="待人工确认的表述数量和公文格式 Word 下载操作">

*同一稿件面板可查看剩余核对项并导出 Word。*

## 机构职务体系与领域知识

以关键岗位为入口维护在任人员、党内职务、行政或业务职务、正式称谓与短称。这些记录服务于发言角色分配、机构站位及礼宾人物判断。[职务登记模块](govwriter_legacy/runtime/person_registry.py)

<img src="docs/images/product/authority-and-roles/leadership-title-registry.png" width="860" alt="关键岗位、在任人员、党内及行政职务、正式称谓和短称的示例台账">

*台账为模拟 CSV 的节选示意。*

两套知识库独立维护。稿主任按稿型和任务权限取材，并保留引用出处。统计口径为各自发布版中供阅读的手册、专题目录、案例及来源材料。[知识库接入契约](docs/knowledge.md)

### 机构战略与业务政策

**23 份知识材料，其中 15 章专业手册**

- **机构定位与经营战略**　银行功能定位、经营重点、机构分工、部门协同和能力建设。
- **科技产业与企业研究**　产业链环节、技术路线、科创企业评价和分阶段尽调要点。
- **全生命周期服务**　概念验证、种子期和初创期服务、成长期融资、成熟期资本市场衔接。
- **成果转化与孵化**　高校和科研院所成果转化、原理样机验证、孵化器服务及转化里程碑。
- **科技金融产品组合**　科创信用与政策增信、股债联动、研发投入与长期资本支出、知识产权和数据融资。
- **行业与综合金融服务**　产业和园区专项、供应链融资、科技保险、综合金融及非金融服务。
- **客户经营与风险管理**　渠道获客、批量筛选、金融需求识别、贷前核验、贷后跟踪与复盘。
- **政策索引与案例**　科技金融监管政策、概念验证政策、政府性融资担保、知识产权与技术交易、典型案例和模拟推演。

### 党建与政治政策

**14 份知识材料，其中 9 章主题手册**

- **党的重要会议与理论**　党的重要会议公报、理论学习、文件层级及政策沿革。
- **党建工作**　组织制度职责、正确政绩观学习教育、集中教育与常态化工作。
- **党建与业务融合**　机关党建与业务协同、党组织职责、国企公司治理和改革中的党的建设。
- **国家经济战略**　中央经济工作会议、五年规划、政府工作报告和年度部署。
- **金融工作部署**　金融“五篇大文章”、政策部署与实施文件、金融服务实体经济。
- **科技创新战略**　研发与成果转化、未来产业、人工智能与智能经济。
- **上海地方战略与政策**　地方规划、国际金融中心、科创中心和重点产业发展。
- **权威表述与出处**　公开政策核验、文件和事件时间线、权威表述摘引及适用语境。

## Agent 工作流与工程架构

三个模块沉淀同一体制内写作产品的不同能力，可分别运行。

- [`app/`](app/) 运行普通通讯的写前核证、选材、写稿与交付四个节点。持久化图检查点和 SQLite 事务保存证据清单、模型答卷及不可变稿件版本。运行时用带权限范围的证书记录核验本地令牌。[工作流](app/workflows/news.py) · [证据判断](app/workflows/news_evidence.py) · [事务存储](app/core/store.py)
- [`ui-preview/`](ui-preview/) 用独立示例数据运行原有高保真文稿工作台，展示准备卡、选区依据、修订及核稿。
- [`govwriter_legacy/`](govwriter_legacy/README.md) 提供可独立复用的礼宾称谓、事实继承、定点修订、公文排版和证书签发。另有独立的 [mTLS 参考适配器](examples/mtls/README.md)，从已核验的私有入口获取客户端证书身份。

[45 条写作规则](rules/RULER.zh-CN.md) · [写作指南](rules/ordinary-news/writing_guide.json) · [普通通讯规则](rules/ordinary-news/product_rule_govwriter_news.json) · [交付规则](rules/ordinary-news/delivery_gate.json) · [规则适用与核稿分工](docs/news-workflow.md)

**模拟订单履约服务工作坊。** [议程](tests/fixtures/order-workshop/AGENDA.md)、[会后记录](tests/fixtures/order-workshop/ACTIVITY_RECORD.md)及[证据回归](tests/test_news_evidence.py)展示了事实如何进入写稿输入。下表给出示例写法。

| 原始材料 | 专业判断 | 写作表达 |
| --- | --- | --- |
| 议程安排预约企业分桌交流。会后记录载明 11 家企业到场，其中 4 家参加分桌交流。 | 以会后记录核准实际参与范围，4 家计入到场总数。 | 11 家企业参加工作坊，其中 4 家参加分桌交流。 |
| 两家企业分别收到针对各自业务的补充材料清单。现场未受理正式贷款申请，未办理授信审批、合同签署或资金发放。 | 据实写服务动作，区分材料辅导、受理、审批、签约与投放。 | 支行结合订单履约节点演示现金流梳理方法，并向两家企业分别提供补充材料清单。 |

## 快速开始

### 文字稿工作台

使用 Node.js 24 和 pnpm 10。打开 `http://localhost:3000`，在稿型选择中查看三种文字稿准备卡，点击活动标题查看议程、写作口径及参考材料。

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
```

需要查看运行界面时，启动本地服务。

```sh
"$demo/venv/bin/python" -m app --data "$demo/data" serve
```

打开 `http://localhost:8765`，使用 `"$demo/data/local.token"` 中的本地令牌登录。外发模型请求需要已发布的规则与知识包，以及经批准且试跑和调用期限均有效的合同。[试跑期限配置](docs/news-workflow.md#trial-window-and-offline-verification) · [知识库配置](docs/knowledge.md) · [证书可选依赖及配置](examples/mtls/README.md)

### 测试与开发状态

在仓库根目录使用上述 Python 环境执行离线验证。测试用确定性提供器、临时数据库及模拟知识材料，覆盖 LangGraph 工作流、SQLite 持久化、恢复和交付。无需凭据、私有知识库或启动本地服务。

```sh
"$demo/venv/bin/python" -B -m pytest tests/test_news_evidence.py tests/test_news_lifecycle.py
```

旧版模块的测试使用可选证书依赖。工作台测试使用上面已安装的前端依赖。

```sh
"$demo/venv/bin/python" -m pip install -r examples/mtls/requirements.txt
"$demo/venv/bin/python" -B -m pytest tests/legacy
(cd ui-preview && node --test tests/*.test.cjs)
```

普通通讯工作流已有受控回归覆盖。高保真工作台预览和旧版模块可分别运行。真实模型写稿和 PPT 生成仍在开发。
