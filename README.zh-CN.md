# GovWriter（稿主任）

[English](README.md) · **简体中文**

<img src="app/static/govwriter-wordmark.png" width="220" alt="稿主任中文标识">

[项目概述](#项目概述) · [产品预览](#产品预览) · [体制内写作方法](#体制内写作方法) · [系统架构](#系统架构) · [快速开始](#快速开始) · [安全与知识接入](#安全与知识接入) · [项目状态](#项目状态)

## 项目概述

稿主任是一个采用 LangGraph 编排的体制内写作智能体。

它面向中国党政机关、事业单位和国有企业的正式文稿写作，把体制内写作经验融入智能体的判断过程。从核定谁可以代表机构发言、哪些事实有据可用，到确定行文分寸、修稿时保住已核实的内容，各环节都有对应规则。

现有工作流支持普通通讯，从填写要求、上传材料到冻结证据、保存稿件和交付可编辑 Word。写作规则还覆盖主持稿和致辞稿。

## 产品预览

![高保真主持稿工作区](docs/images/manuscript-workspace.png)

*高保真设计预览。主持稿工作区使用模拟案例。*

| 普通通讯填写 | 稿件核对 |
| --- | --- |
| [![FastAPI 任务表单与两份已上传的材料](docs/images/news-intake.png)](docs/images/news-intake.png) | [![稿件版本差异、称谓标注及依据浮窗](docs/images/manuscript-review.png)](docs/images/manuscript-review.png) |
| *实际运行的 FastAPI 工作台，已填写任务并上传两份材料。* | *设计预览中的版本差异、称谓标注及依据浮窗。* |

## 体制内写作方法

| 写作判断 | 稿主任的处理 |
| --- | --- |
| 机构站位与行文分寸 | 按委托机构、发言人身份、受众和场合确定口吻。礼节表达和后续意向以发言权限为界。 |
| 礼宾与称谓 | 依据已核实的出席情况、机构职级和议程顺序列名。人名、职务和称谓与实际角色一致。 |
| 计划与实绩 | 分清拟出席和实到、备稿和实讲。已发生的事项以会后原证为准。 |
| 银行业务判断 | 写清机构实际提供的服务，例如协助企业梳理订单现金流。区分业务咨询、授信审批、合同签署和放款。示例采用上海科技银行模拟材料。 |
| 稿型差异 | 普通通讯写活动价值和机构的具体行动，主持稿负责串联台上流程，致辞稿把握发言权限、现场对象和口播时长。 |
| 有据纠错 | 核对逐字出处，收窄无据表述，只对会改变稿件的必要缺口追问。先保存完整原稿，再按原证定点改文。 |

可继续阅读[写作 Ruler 的 45 条规则](rules/RULER.zh-CN.md)，以及实际使用的[写作指南](rules/ordinary-news/writing_guide.json)、[普通通讯规则](rules/ordinary-news/product_rule_govwriter_news.json)和[交付规则](rules/ordinary-news/delivery_gate.json)。

## 系统架构

```mermaid
flowchart LR
    A[FastAPI 入单] --> P[写前准备]
    P -->|缺必要事实| Q[定点澄清]
    Q -. 补料形成关联任务 .-> A
    P -->|证据通过核验| S[选材]
    S --> W[写稿]
    W --> D[交付]
    D --> V[保存正式版本]
    V --> B[页面正文、纯文本、DOCX]
```

| LangGraph 节点 | 职责 |
| --- | --- |
| 写前准备 | 读取表单和解析后的附件，检索授权知识并核对逐字出处。确缺必要事实才定点澄清。 |
| 选材 | 把选中的原段及出处冻结为证据清单。 |
| 写稿 | 根据获批规则和冻结的证据组装实际请求，先保存完整原稿。 |
| 交付 | 按唯一位置采纳有原证的改文，在同一个事务中保存终态回复和不可变版本。页面正文、纯文本复制和 DOCX 共用该版本。 |

[工作流](app/workflows/news.py)将阶段结果写入[业务 SQLite](app/core/store.py)，通过单独的 SQLite 检查点续跑。[证据处理](app/workflows/news_evidence.py)和已保存的[模型答卷](app/core/provider.py)支持从原任务恢复。

## 快速开始

### FastAPI 工作台

在 macOS 或 Linux 上安装 Python 3.12，从仓库根目录运行。

```sh
demo="$(mktemp -d)"
python3.12 -m venv "$demo/venv"
"$demo/venv/bin/python" -m pip install -r requirements.lock
"$demo/venv/bin/python" -m pip check
LANGSMITH_TRACING=false LANGCHAIN_TRACING_V2=false \
  "$demo/venv/bin/python" -B -m pytest -p no:cacheprovider --basetemp="$demo/tests"
mkdir "$demo/data"
"$demo/venv/bin/python" -B -m app --data "$demo/data" issue --output "$demo/data/local.token"
"$demo/venv/bin/python" -B -m app --data "$demo/data" serve
```

打开本机工作台 `localhost:8765`，输入 `"$demo/data/local.token"` 中的令牌。新工作台从空历史启动，可用[模拟议程和会后记录](tests/fixtures/order-workshop/)体验材料上传。真实写稿需要已发布的规则与知识包及单独批准的模型调用合同。当前试跑入单截止至上海时间 2026 年 12 月 31 日 23:59。

### 独立设计预览

使用 Node.js 24 和 pnpm 10。预览在 `localhost:3000` 独立运行，使用模拟数据，编辑只保存在浏览器内存。

```sh
cd ui-preview
pnpm install --frozen-lockfile
NEXT_TELEMETRY_DISABLED=1 pnpm build
NEXT_TELEMETRY_DISABLED=1 pnpm start
```

## 安全与知识接入

- 本地 FastAPI 工作台用令牌识别用户，读取资料前校验资源归属和访问范围。[mTLS 身份适配器](examples/mtls/README.md)可独立参考，面向通过受信入口访问的部署。
- SimBank KB 和 Politics Policy KB 是独立的文件系统发布包。适配器读取获准的 `FINAL` 根路径和评审确认的清单摘要。任务入单后固定获批包版本，检索时检查共享和部门权限。仓库提供[目录与配置契约](docs/knowledge.md)及测试用的最小模拟材料。

## 项目状态

已实现普通通讯工作流、本地材料接入、按权限检索、持久化恢复和同版交付。34 项受控回归使用确定性模拟答卷验证这些机制。真实模型写作仍在研发，主持稿工作区为独立的高保真设计预览。
