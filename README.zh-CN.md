# GovWriter（稿主任）

[English](README.md) · **简体中文**

稿主任是一个采用 LangGraph 编排的体制内写作智能体。它将活动材料与机构写作规则结合，生成有据可查、可按同一版本交付 Word 的中文通讯稿。

[快速开始](#快速开始) · [工作流](#工作流) · [写作方法](#写作方法) · [知识接入](#知识接入) · [界面预览](#界面预览)

## 快速开始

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

打开[本地工作台](http://127.0.0.1:8765)，输入 `"$demo/data/local.token"` 中的令牌。新工作台从空历史启动。真实写稿需要已发布的规则与知识包，以及单独批准的模型调用合同。现有试跑的入单窗口截止到上海时间 2026 年 12 月 31 日 23:59。

34 项回归使用独立数据目录、两套最小模拟知识材料及确定性的模拟传输，覆盖正常 HTTP 入口、证据优先级、澄清续办、重启恢复，以及同一版本的正文、纯文本与可编辑 DOCX 取件。可以单独运行 `test_legacy_answer_read_only_and_synthetic_source_projection` 查看完整受控流程。

## 工作流

```mermaid
flowchart LR
    A[FastAPI 入单] --> P[写前准备]
    P -->|缺必要事实| Q[定点澄清]
    Q -. 补料形成关联任务 .-> A
    P -->|事实及出处通过核验| S[选材]
    S --> W[写稿]
    W --> D[交付]
    D --> V[保存正式版本]
    V --> B[页面正文、纯文本、DOCX]
```

| 节点 | 职责 |
| --- | --- |
| 写前准备 | 读取表单和附件，检索授权范围内的知识，核对逐字出处并区分计划与实绩。确缺必要事实才定点澄清。 |
| 选材 | 将可用原段及出处冻结为证据清单。发现遗漏时，依原规则有界恢复已入单的材料。 |
| 写稿 | 根据有效证据清单及获批规则组装实际请求。交付前先保存完整写手原稿。 |
| 交付 | 根据原证核定唯一位置的局部改文，在同一个事务内保存终态回复和不可变版本。 |

[LangGraph 工作流](app/workflows/news.py)将阶段结果写入业务 SQLite，用独立的 SQLite 检查点存储决定续跑位置。[证据处理](app/workflows/news_evidence.py)和已保存答卷支持原任务恢复。[FastAPI 工作台](app/app.py)从同一保存版本提供各取件格式。

## 写作方法

- 普通通讯用第三方报道视角体现委托机构立场，写具体服务，把领导顺序、称谓、拟办计划、已审批、已签约和已放款分清。
- 稿件指南和稿型规则分别供写前和写手使用，保留披露、范例、篇幅、出处和必要补问的判断尺度。
- [写作 Ruler](rules/RULER.zh-CN.md)保留普通通讯、主持、致辞和跨稿型审修共 45 条方法。[普通通讯规则](rules/ordinary-news/)供代码实际使用。示例中的上海科技银行为模拟机构。

## 知识接入

SimBank KB 和 Politics Policy KB 是独立的文件系统发布包。在工作台数据目录配置两个 `FINAL` 绝对路径及评审确认的清单摘要。获批机构包固定不可变知识版本，任务入单时固定机构包版本，检索前按共享与部门范围检查权限。[知识接入契约](docs/knowledge.md)提供目录结构和配置示例。

## 界面预览

[独立高保真预览](ui-preview/)使用虚构案例展示主持稿面板，包括版本差异、称谓标记、选区依据和无格式复制。修改留在浏览器内存，预览可脱离 FastAPI 工作台运行。

```sh
cd ui-preview
pnpm install --frozen-lockfile
NEXT_TELEMETRY_DISABLED=1 pnpm build
NEXT_TELEMETRY_DISABLED=1 pnpm start
```

使用 Node.js 24 和 pnpm 10，打开[本地预览](http://127.0.0.1:3000)。

## 实现状态

| 部分 | 范围 |
| --- | --- |
| 实际实现 | 普通通讯工作流、本地材料接入、按权限检索、持久化恢复和同版取件。本地工作台以令牌识别账号，访问权限由证书记录约束。 |
| 受控演示 | 自动化测试用模拟答卷跑通取件。最近一次真实模型试跑停在写前答卷接收，未产生稿件。 |
| 设计预览 | 主持稿面板用本地模拟数据演示编辑交互。 |
| 独立参考 | [mTLS 身份适配器](examples/mtls/)供受信入口之后的服务从已验证的客户端证书识别身份。 |
| 后续验证 | 用获批真实试跑验证普通通讯自主成稿。Ruler 另覆盖主持及致辞，当前可运行的图为普通通讯。 |
