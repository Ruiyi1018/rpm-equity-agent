# HANDOVER — 接手开发指南

写给下一个开发会话。**先读 `README.md`**（架构与已验证的技术事实），再读这份（还剩什么、怎么做、以及不要重新发明什么）。

---

## 项目现状

一个评估数字健康 / 远程患者监测（RPM）项目公平性风险的网站。核心不是审阅用户提交的材料，而是**主动检索实施地的真实情境数据**（人口、连通性、卫生系统、政策），再用这些数据检验项目设计的假设。

**已能端到端工作**：填表 → 检索证据 → 逐维度评估 → 生成八章节报告 → 人工修订留痕 → 导出单文件 HTML。实测约 90 秒、约 4,600 output token（¥0.03–0.05）。

```bash
npm run dev          # http://localhost:3000
npm test             # 82 项，零 API 成本，0.3 秒
npm run typecheck
npm run build
```

三个真实调用探针（花 token，不在 `npm test` 里）：
```bash
npx tsx --env-file=.env.local scripts/probe-evidence.mts KEN rural_area   # 只测数据源，不花 token
npx tsx --env-file=.env.local scripts/probe-pipeline.mts                  # 评估流水线
npx tsx --env-file=.env.local scripts/probe-report.mts                    # 完整报告
```

---

## 待办事项（按建议顺序）

### 1. 访问密码 + 速率限制 —— 部署前必做

**为什么排第一**：网站用项目所有者自己的 API key，公开部署等于让任何人烧他的钱。

- 单一共享密码，比对后签一个 HMAC cookie（用 `node:crypto`，**不要引入 `jose` 或 `bcrypt`**；密码哈希用 `scryptSync`）
- 中间件保护所有 `/api/*` 和页面，放行登录页与静态资源。⚠️ **Next 16 把 `middleware` 约定改成了 `proxy`**，先读 `node_modules/next/dist/docs/01-app/02-guides/upgrading/version-16.md`
- 速率限制：按 session 和全局各一个桶，超限返回 429
- 每日 token 预算上限，超出返回 402（`lib/pipeline/run.ts` 已经返回 `inputTokens`/`outputTokens`，接上即可）
- 环境变量：`ACCESS_PASSWORD_HASH`、`ADMIN_PASSWORD_HASH`、`DAILY_TOKEN_BUDGET`

### 2. Supabase 持久化

**现状**：`lib/repo/runs.ts` 是内存实现，服务器重启历史清空（页面已明确告知用户，不是隐藏缺陷）。

- `RunRepository` 接口已经抽象好，**照着实现一个 supabase 版本即可，不要改路由或流水线**
- 表：`runs` / `run_events` / `reports`（report 可以整体存 JSONB，它已经是自洽的快照）
- 无 per-user 鉴权 → RLS 关闭，**service-role key 只在服务端用**
- 不要引入 ORM。`@supabase/supabase-js` + 手写 SQL 迁移就够，13 张表以下 ORM 只增加 codegen 步骤
- 需要用户提供：Project URL、anon key、service-role key

### 3. 中文报告正文

**现状**：表单能选 `reportLanguage`，值一路传到了 `Report.language`，但 prompt 只用英文写，所以选中文也出英文。

- 在 `lib/llm/prompts/` 里为 `assess.ts` / `synthesise.ts` / `parse.ts` 增加中文版本，按 `language` 选择
- `lib/report/build.ts` 里那些**代码生成**的句子（不确定性章节、`describeBenchmark`）也要双语——它们不经过模型
- 参数标签已有 `label.zh` / `question.zh`，直接用
- UI 字典 `lib/i18n/messages.ts` 已完整（typed Record 强制两种语言都有），但**还没接进任何组件**——顺手接掉

### 4. rubric 网页后台编辑

**现状**：`validateRubric()` 已写好并有测试（会拒绝引用不存在的指标、重复 id、未知分组）。缺编辑界面。

- `/admin/rubric`，用 admin cookie 保护
- 保存时必须走 `validateRubric()`，失败返回 422 带 issue 列表
- 版本化：存草稿与已发布，运行时锁定版本（`Run.rubricVersion` 字段已存在），这样历史评估可复现
- ⚠️ **参数 `id` 是稳定引用**，改 id 会切断历史评估的关联——UI 要禁止改 id，或改时警告

### 5. Vercel 部署

- 环境变量照 `.env.example` 填
- ⚠️ **函数超时**：一次运行 90 秒，Vercel 免费版上限 10 秒/Hobby 60 秒。路由已声明 `maxDuration = 300`，但**免费版拿不到**。两个选择：升级 Pro，或把流水线改成 `run_steps` 表当队列（README 里描述过这个设计）
- ⚠️ `lib/repo/runs.ts` 用 `globalThis` 存状态，**serverless 多实例下不可靠** → 必须先做第 2 项

---

## 三个必须知道的约束

**1. Qwen 没有 strict JSON schema。** 只支持 `response_format: {type:'json_object'}`，不支持 OpenAI 的 `json_schema`。所以 **Zod 是唯一契约**，`lib/llm/json.ts` 的三级修复阶梯是必需品不是保险。另外：prompt 里必须出现 "JSON" 字样，且**绝不能设 `max_tokens`**（会截断 JSON，且只能事后通过 `finish_reason` 发现，钱已付）。

**2. API key 分区域绑定。** 当前 key 只在北京端点有效，新加坡端点返回 `invalid_api_key`。换区域要重新签发 key。⚠️ **当前 key 已明文出现在开发对话中，上线前应重新生成。**

**3. 模型只能引用证据，不能生成数字。** `lib/llm/numeric-guard.ts` 用代码强制这一点。**改它时务必跑测试**——它曾经完全失效过：标识符豁免规则检查了匹配串及其邻居字符，而 `62.4` 自己的小数点就满足条件，导致所有小数被静默豁免，报告"0 个问题"却什么都没检查。

---

## 刻意不引入的依赖（别加回来）

| 不用 | 用什么 | 为什么 |
|---|---|---|
| `pdf-parse` / `mammoth` | qwen-long Files API | 原生读 PDF/DOCX，10M 上下文，省掉一整类解析 bug |
| `recharts` / `d3` | 纯 CSS div 条形图 | **会让单文件 HTML 导出变巨大或直接坏掉** |
| `next-intl` / `i18next` | 手写 typed Record | 两个语种 ~300 条，typed Record 让漏翻译变成编译错误 |
| `bullmq` + Redis | Postgres 表当队列 | 少一个基础设施 |
| `prisma` / `drizzle` | supabase-js + 手写 SQL | 13 表以下 ORM 只增加 codegen |
| `jose` / `bcrypt` | `node:crypto` | cookie 是 `{authed, exp}` 不是联邦 JWT；scrypt 无需原生编译 |

---

## 改 prompt 的正确方式

**全部 prompt 在 `lib/llm/prompts/`，先读那里的 `README.md`。**

| 文件 | 控制什么 |
|---|---|
| `assess.ts` | 逐维度判定、风险等级、假设识别 —— **最关键** |
| `parse.ts` | 材料解析；如何区分「明确排除」与「沉默」 |
| `synthesise.ts` | 跨维度综合与分级建议 |
| `repair.ts` | JSON 修复（很少要改） |

按「稳定前缀在前、变化内容在后」组织，因为 Qwen 有自动前缀缓存（实测 1013 token 中命中 896）。**把项目描述塞进 system message 会破坏前缀、丧失折扣。**

改完后跑 `probe-pipeline.mts` 读真实输出，检查三件事：
1. `assumptionSurfaced` 是否点出**具体**假设，而不是重复"信息缺失"
2. 正文是否用指标名而非内部 key（曾经泄漏过 `dhs_household_electricity_pct = 16.3`）
3. 数字防伪是否仍为零未追溯项

`prompts.test.ts` 锁死了那些「改错不报错但会静默变差」的不变量。

---

## 数据源的六个静默错误坑

每个都会返回**看似合理的错误答案**而不是报错。`lib/evidence/sources.test.ts` 用真实抓包做了 fixture 测试，**不要在没读测试的情况下改这些文件**：

- World Bank 用 **HTTP 200 + 错误体** 报错；多指标查询隐式要求 `source=2`；单指标响应带 **UTF-8 BOM**；`mrv=1` 最新年份可能是 null
- WHO GHO 性别码是 `SEX_BTSX` 不是 `BTSX`（写错返回空数组，**不报错**）；行**不按年份排序**；`GOE_*` 是分类值且 `NumericValue: null`
- DHS 跨所有调查**按年份升序**返回，所以省际对比必须锁定单一 `surveyId`（Coast 省 2008 年 63.8%，2022 年 94.1%——混用会凭空造出「不平等」）；返回**层级数据**，用 `LevelRank` 区分父子而非 `..` 前缀（内罗毕是子级但没前缀）；国家码常与 ISO-2 不同（博茨瓦纳 `BT`、萨尔瓦多 `ES`、印度 `IA`）
- 指标带 **polarity**（`higher_is_better` / `higher_is_worse` / `neutral`），否则图表会把「无教育率 57.6%」涂成绿色

---

## 三个内置示例

`lib/domain/examples.ts`，覆盖不同代码路径：

| 示例 | 覆盖什么 |
|---|---|
| **Turkana 高血压（肯尼亚）** | LMIC + 有 DHS 次国家级数据；设计与当地条件矛盾 → 应出大量不利判定与假设 |
| **心衰远程监测（荷兰）** | 高收入国家，**DHS 无覆盖** → 验证报告是否诚实声明局限而非假装做了次国家级分析 |
| **糖尿病规模化（印度喀拉拉）** | 设计良好 + `scaling` 阶段 → 验证工具会**认可好设计**（不是无脑打低分），且建议口径转向随规模增长的风险 |

**荷兰和印度两个示例还没实际跑过评估。** 跑一次，特别确认：荷兰的报告有没有明说「无次国家级数据」；印度的报告有没有给出 `adequate` 判定（如果一个精心设计的项目也全是 `inadequate`，说明 prompt 过于严苛，需要调）。

---

## 已知遗留问题

- **`lib/i18n/messages.ts` 写好但没接进 UI** —— 界面目前是硬编码英文。做第 3 项时一起接。
- **`lib/domain/assessment.ts` 和 `lib/domain/run.ts` 里部分类型未被使用**（`ParameterAssessment`、`RunStep`、`nextSteps()` 等）。它们是为「Postgres 当队列」的持久化流水线准备的，做第 2/5 项时会用上。现在不要删。
- **`Report` 里的 `language` 字段目前不影响输出**（见第 3 项）。
- 三个 npm audit 警告来自 next 自身的传递依赖（postcss/sharp），"修复"会把 next 降到 9.x。**忽略即可**。

---

## 给下一个会话的开场建议

为省 token，建议这样开场：

> 读 `README.md` 和 `HANDOVER.md`。我要做 [第 N 项]。先只读相关文件，不要全库扫描。

如果只是想调 prompt：

> 读 `lib/llm/prompts/README.md`。我跑了示例，[具体问题]。改 prompt 后跑 probe-pipeline 验证。
