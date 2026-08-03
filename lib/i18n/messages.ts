import type { Language } from '@/lib/domain/run'

/**
 * UI strings in Chinese and English.
 *
 * Scope note: the interface is bilingual, but a generated report's prose is
 * produced in ONE language (the run's `reportLanguage`). These keys cover the
 * chrome — labels, headings, buttons, quality flags — not model output.
 *
 * Two locales and a few hundred flat keys do not justify an i18n framework, so
 * this is a plain object with a compile-time completeness check: every locale
 * must supply every key or the build fails.
 */

const en = {
  'app.title': 'RPM Equity Intelligence Agent',
  'app.subtitle': 'Context-aware equity assessment for remote patient monitoring',
  'app.tagline':
    'Equity is not a by-product of technology — it requires intentional action.',

  'nav.newAssessment': 'New assessment',
  'nav.history': 'History',
  'nav.rubric': 'Rubric',
  'nav.about': 'About',

  'common.loading': 'Loading…',
  'common.save': 'Save',
  'common.cancel': 'Cancel',
  'common.edit': 'Edit',
  'common.export': 'Export',
  'common.retry': 'Retry',
  'common.optional': 'optional',
  'common.required': 'required',
  'common.yes': 'Yes',
  'common.no': 'No',
  'common.unknown': 'Unknown',
  'common.notApplicable': 'Not applicable',
  'common.source': 'Source',
  'common.year': 'Year',
  'common.viewSource': 'View source',

  // Intake form
  'form.heading': 'Project details',
  'form.projectName': 'Project name',
  'form.country': 'Country of implementation',
  'form.countryPlaceholder': 'Select a country',
  'form.regionName': 'Region, province or city',
  'form.regionHint':
    'Used to interpret national figures. Subnational data is only available for some countries.',
  'form.geoScope': 'Geographic scope',
  'form.geoScope.national': 'Nationwide',
  'form.geoScope.subnational': 'Province / state / region',
  'form.geoScope.city': 'City',
  'form.geoScope.rural_area': 'Rural area',
  'form.diseaseFocus': 'Condition(s) monitored',
  'form.monitoringScenario': 'Monitoring scenario',
  'form.monitoringScenarioHint':
    'What is measured, how often, and by what device.',
  'form.targetPopulation': 'Target population',
  'form.targetsOlderAdults': 'Includes adults aged 65 and over',
  'form.targetsRuralPopulation': 'Includes rural residents',
  'form.targetsLowIncomePopulation': 'Includes low-income households',
  'form.expectedCoverage': 'Expected coverage',
  'form.expectedCoverageHint': 'Number of participants, or population share.',

  'form.section.technology': 'Devices & connectivity',
  'form.devicesRequired': 'Devices required',
  'form.requiresSmartphone': 'Requires a smartphone',
  'form.requiresHomeInternet': 'Requires home internet',
  'form.offlineCapable': 'Works offline (data syncs later)',
  'form.devicesProvided': 'Devices provided to participants at no cost',
  'form.trainingProvided': 'Training provided',
  'form.technicalSupportProvided': 'Ongoing technical support provided',

  'form.section.workflow': 'Data & clinical workflow',
  'form.dataUploadWorkflow': 'How data reaches the care team',
  'form.clinicalResponseWorkflow': 'How abnormal readings are acted on',
  'form.participantsCanAccessOwnData': 'Participants can view their own data',
  'form.languagesSupported': 'Languages supported',

  'form.section.stage': 'Project stage',
  'form.stage': 'Current stage',
  'form.stage.design': 'Design',
  'form.stage.pilot': 'Pilot',
  'form.stage.running': 'Running',
  'form.stage.scaling': 'Scaling up',
  'form.stageHint':
    'Determines whether the assessment emphasises design choices, monitoring, or risks at scale.',

  'form.section.documents': 'Supporting material',
  'form.uploadDocuments': 'Upload documents',
  'form.uploadHint':
    'Project proposals, protocols, implementation manuals, recruitment criteria, participant information sheets.',
  'form.pastedText': 'Or paste text',
  'form.reportLanguage': 'Report language',
  'form.submit': 'Run assessment',

  // Document upload consent
  'consent.heading': 'Document processing consent',
  'consent.body':
    'Uploaded documents are sent to Alibaba Cloud Model Studio for text extraction. Do not upload material you are not authorised to share with a third-party provider.',
  'consent.region': 'Processing region',
  'consent.checkbox': 'I confirm I may share these documents with this provider.',

  // Run progress
  'run.status.queued': 'Queued',
  'run.status.running': 'Running',
  'run.status.complete': 'Complete',
  'run.status.failed': 'Failed',
  'run.status.cancelled': 'Cancelled',
  'step.ingest_inputs': 'Reading submitted material',
  'step.parse_project': 'Interpreting project design',
  'step.plan_evidence': 'Determining what contextual data is needed',
  'step.fetch_evidence': 'Retrieving data from official sources',
  'step.assess_evidence_quality': 'Checking data currency and applicability',
  'step.assess_parameters': 'Assessing equity parameters',
  'step.synthesise': 'Synthesising findings and recommendations',
  'step.assemble_report': 'Assembling report',

  // Report sections
  'report.section.summary': 'Project design summary',
  'report.section.context': 'Local population & digital environment',
  'report.section.healthSystem': 'Health system & policy environment',
  'report.section.riskAnalysis': 'Equity risk analysis',
  'report.section.parameters': 'Parameter-by-parameter assessment',
  'report.section.evidence': 'Evidence sources & data quality',
  'report.section.recommendations': 'Prioritised recommendations',
  'report.section.uncertainty': 'Uncertainty & limitations',

  // Verdicts
  'verdict.adequate': 'Adequate',
  'verdict.partial': 'Partial',
  'verdict.inadequate': 'Inadequate',
  'verdict.not_reported': 'Not reported',
  'verdict.not_reported.explainer':
    'Not reported is a finding, not a blank. It indicates an assumption that has not been examined.',

  'risk.low': 'Low risk',
  'risk.moderate': 'Moderate risk',
  'risk.high': 'High risk',
  'risk.critical': 'Critical risk',

  'confidence.high': 'High confidence',
  'confidence.moderate': 'Moderate confidence',
  'confidence.low': 'Low confidence',

  // Benchmarks
  'benchmark.heading': 'Compared with published practice',
  'benchmark.reportedBy': 'Reported by {pct}% of {n} reviewed studies',
  'benchmark.none': 'No published benchmark — this parameter is a local addition',
  'benchmark.completeness': 'Reporting completeness',
  'benchmark.completenessHint':
    'Share of assessed parameters where the project reported something. Across the 119 reviewed studies the average was 28% reported, 24% explicitly not inclusive, 48% unreported.',

  // Recommendations
  'rec.priority.immediate': 'Immediate',
  'rec.priority.before_launch': 'Before launch',
  'rec.priority.monitor_during_implementation': 'Monitor during implementation',
  'rec.priority.later_optimisation': 'Later optimisation',
  'rec.risk': 'Risk addressed',
  'rec.affectedGroups': 'Affected groups',
  'rec.measure': 'Proposed measure',
  'rec.informationNeeded': 'Information needed',
  'rec.evidenceBasis': 'Evidence basis',

  // Evidence table
  'evidence.heading': 'Evidence table',
  'evidence.indicator': 'Indicator',
  'evidence.value': 'Value',
  'evidence.geoLevel': 'Geographic level',
  'evidence.applicability': 'Applicability',
  'evidence.limitations': 'Limitations',
  'evidence.link': 'Link',
  'geoLevel.national': 'National',
  'geoLevel.subnational': 'Subnational',
  'geoLevel.regional': 'Regional',
  'geoLevel.global': 'Global',

  // Data quality flags
  'quality.stale': 'Dated',
  'quality.stale.detail': 'Reference year is {years} years old.',
  'quality.proxy': 'Proxy',
  'quality.proxy.detail': 'Stands in for {target}, which is not directly measured.',
  'quality.national_proxy_for_subnational': 'National figure',
  'quality.national_proxy_for_subnational.detail':
    'National average used for a subnational target area; local conditions may differ substantially.',
  'quality.non_response': 'No response',
  'quality.non_response.detail': 'The source recorded no response for this country.',
  'quality.imprecise': 'Imprecise',
  'quality.imprecise.detail': 'Wide confidence interval relative to the estimate.',

  // Subnational
  'subnational.heading': 'Variation within {country}',
  'subnational.survey': 'Source survey',
  'subnational.range': '{min}% in {minArea} to {max}% in {maxArea}',
  'subnational.ratio': '{ratio}× difference between highest and lowest area',
  'subnational.unavailable': 'Subnational data unavailable',
  'subnational.unavailableHint':
    'The DHS Program, the only openly accessible source of subnational data, does not cover this country. All findings below rest on national averages.',

  // Human revision
  'revision.heading': 'Revision history',
  'revision.humanEdited': 'Edited by a reviewer',
  'revision.notePrompt': 'Reason for this change',
  'revision.noteRequired': 'A reason is required so the change is auditable.',
  'revision.by': 'Revised by',
  'revision.at': 'Revised at',

  // Errors
  'error.generic': 'Something went wrong.',
  'error.rateLimited': 'Too many requests. Try again shortly.',
  'error.budgetExceeded': 'The daily usage budget has been reached.',
  'error.unauthorised': 'Enter the access password to continue.',
  'error.assessmentFailed':
    'This parameter could not be assessed automatically. It is recorded in the limitations section and needs manual review.',

  // Auth
  'auth.heading': 'Access',
  'auth.password': 'Access password',
  'auth.submit': 'Continue',

  // Generated report — chrome, labels and short bridging text. The prose the
  // model writes is already in the run's language; these are the fixed strings
  // the report assembler and renderers place around it.
  'report.docTitle': '{name} — equity assessment',
  'report.export': 'Export HTML',
  'report.exporting': 'Preparing…',
  'report.projectStage': '{stage} stage',
  'report.assessedOn': 'assessed {date}',

  'report.stat.completenessDetail':
    '{reported} of {assessed} parameters addressed. Across the reviewed literature the average was {field}%.',
  'report.stat.highestRisk': 'Highest risk',
  'report.stat.assumptions': 'Assumptions surfaced',
  'report.stat.assumptionsDetail': 'Design decisions the material leaves unexamined.',

  'report.def.monitoring': 'Monitoring',
  'report.def.targetPopulation': 'Target population',
  'report.def.explicitlyExcluded': 'Explicitly excluded',
  'report.def.requiredOfParticipants': 'Required of participants',
  'report.def.providedByProgramme': 'Provided by the programme',
  'report.unsupportedClaims': 'Claims made without supporting evidence',

  'report.context.intro':
    'Sub-national figures from a single survey. Where the spread is wide, the national average is not a safe basis for judging whether the programme reaches its intended participants.',
  'report.context.restOnNational': 'All findings below rest on national averages.',

  'report.healthSystem.policy': 'Digital health policy',
  'report.healthSystem.noRecord': 'no record for this country',

  'report.risk.spans': 'Spans',
  'report.risk.unexaminedHeading': 'Unexamined assumptions',
  'report.risk.unexaminedIntro':
    'Where the material says nothing, it assumes something. These are the assumptions this programme is making without stating them.',

  'report.param.assumption': 'Assumption',
  'report.param.affects': 'Affects',
  'report.param.cites': 'Cites',
  'report.param.reviewed': 'reviewed',
  'report.param.untraceable': 'Untraceable figures in this assessment: {figures}',
  'report.param.originally':
    'Originally assessed as {verdict} by the model; changed by a reviewer.',

  'report.evidence.retrievedFrom': '{count} indicators retrieved from {sources}.',
  'report.evidence.couldNotEstablish': 'Could not be established',
  'report.evidence.noneRetrieved': 'No indicators retrieved.',
  'report.evidence.directMeasure': 'Direct measure, current.',
  'evidence.level': 'Level',

  'report.uncertainty.needsReview': 'Needs manual review:',
  'report.uncertainty.needsReviewDetail':
    '{ids} could not be assessed automatically and were not given a substituted verdict.',
  'report.uncertainty.untraceableHeading': 'Figures that could not be traced to a source',
  'report.uncertainty.inLocation': 'in {where}',
  'report.uncertainty.allChecked':
    'Every figure cited in this report was checked against the source it came from.',
  'report.uncertainty.boundaries': 'Boundaries of this analysis',

  'report.footer.rubric': 'Rubric {version}',
  'report.footer.generated': 'generated {time}',
  'report.footer.tokens': '{input} input / {output} output tokens',
  'report.footer.attribution':
    'Contextual indicators from the World Bank, the WHO Global Health Observatory and The DHS Program. The equity framework adapts the 11 parameters of Abejirinde et al., npj Digital Medicine 8:320 (2025), derived from PROGRESS-Plus and the digital determinants of health.',

  'report.spread.areasCount': '{count} areas',
  'report.spread.moreAreas': '… {count} more areas (median {median}) …',
  'report.spread.ratioValue': '{ratio}× spread',
  'report.spread.restNeutral': ' across areas. A national average would conceal this.',
  'report.spread.restWorst':
    ' across areas. {worst} is worst placed at {worstVal} against {bestVal} in {best} — a national average would conceal this.',
} as const

export type MessageKey = keyof typeof en

const zh: Record<MessageKey, string> = {
  'app.title': 'RPM 公平性智能评估 Agent',
  'app.subtitle': '远程患者监测的情境化公平性评估',
  'app.tagline': '公平不是技术的副产品，而需要有意识的行动。',

  'nav.newAssessment': '新建评估',
  'nav.history': '历史记录',
  'nav.rubric': '评估框架',
  'nav.about': '关于',

  'common.loading': '加载中…',
  'common.save': '保存',
  'common.cancel': '取消',
  'common.edit': '编辑',
  'common.export': '导出',
  'common.retry': '重试',
  'common.optional': '选填',
  'common.required': '必填',
  'common.yes': '是',
  'common.no': '否',
  'common.unknown': '未知',
  'common.notApplicable': '不适用',
  'common.source': '来源',
  'common.year': '年份',
  'common.viewSource': '查看来源',

  'form.heading': '项目信息',
  'form.projectName': '项目名称',
  'form.country': '实施国家',
  'form.countryPlaceholder': '请选择国家',
  'form.regionName': '地区、省份或城市',
  'form.regionHint': '用于解读国家层面数据。次国家级数据仅部分国家可获得。',
  'form.geoScope': '地理范围',
  'form.geoScope.national': '全国',
  'form.geoScope.subnational': '省 / 州 / 地区',
  'form.geoScope.city': '城市',
  'form.geoScope.rural_area': '农村地区',
  'form.diseaseFocus': '监测的疾病',
  'form.monitoringScenario': '监测场景',
  'form.monitoringScenarioHint': '测量什么指标、频率如何、使用什么设备。',
  'form.targetPopulation': '目标人群',
  'form.targetsOlderAdults': '包含65岁及以上人群',
  'form.targetsRuralPopulation': '包含农村居民',
  'form.targetsLowIncomePopulation': '包含低收入家庭',
  'form.expectedCoverage': '预计覆盖规模',
  'form.expectedCoverageHint': '参与人数，或占目标人群的比例。',

  'form.section.technology': '设备与网络',
  'form.devicesRequired': '所需设备',
  'form.requiresSmartphone': '需要智能手机',
  'form.requiresHomeInternet': '需要家庭网络',
  'form.offlineCapable': '支持离线使用（稍后同步数据）',
  'form.devicesProvided': '免费向参与者提供设备',
  'form.trainingProvided': '提供培训',
  'form.technicalSupportProvided': '提供持续技术支持',

  'form.section.workflow': '数据与临床流程',
  'form.dataUploadWorkflow': '数据如何传递给医疗团队',
  'form.clinicalResponseWorkflow': '异常读数如何响应',
  'form.participantsCanAccessOwnData': '参与者可以查看自己的数据',
  'form.languagesSupported': '支持的语言',

  'form.section.stage': '项目阶段',
  'form.stage': '当前阶段',
  'form.stage.design': '设计阶段',
  'form.stage.pilot': '试点阶段',
  'form.stage.running': '运行中',
  'form.stage.scaling': '扩大规模',
  'form.stageHint': '决定评估侧重于设计决策、运行监测，还是规模化风险。',

  'form.section.documents': '补充材料',
  'form.uploadDocuments': '上传文档',
  'form.uploadHint': '项目方案、研究方案、实施手册、招募标准、参与者说明材料。',
  'form.pastedText': '或粘贴文本',
  'form.reportLanguage': '报告语言',
  'form.submit': '开始评估',

  'consent.heading': '文档处理知情同意',
  'consent.body':
    '上传的文档将发送至阿里云百炼平台进行文本提取。请勿上传你无权与第三方服务商共享的材料。',
  'consent.region': '处理区域',
  'consent.checkbox': '我确认有权将这些文档共享给该服务商。',

  'run.status.queued': '排队中',
  'run.status.running': '进行中',
  'run.status.complete': '已完成',
  'run.status.failed': '失败',
  'run.status.cancelled': '已取消',
  'step.ingest_inputs': '读取提交的材料',
  'step.parse_project': '解析项目设计',
  'step.plan_evidence': '确定所需的情境数据',
  'step.fetch_evidence': '从官方来源获取数据',
  'step.assess_evidence_quality': '检查数据时效性与适用性',
  'step.assess_parameters': '评估公平性参数',
  'step.synthesise': '综合分析并生成建议',
  'step.assemble_report': '组装报告',

  'report.section.summary': '项目设计摘要',
  'report.section.context': '当地人口与数字环境',
  'report.section.healthSystem': '卫生系统与政策环境',
  'report.section.riskAnalysis': '公平风险分析',
  'report.section.parameters': '分维度评估结果',
  'report.section.evidence': '证据来源与数据质量',
  'report.section.recommendations': '优先改进建议',
  'report.section.uncertainty': '不确定性与局限',

  'verdict.adequate': '充分',
  'verdict.partial': '部分满足',
  'verdict.inadequate': '不充分',
  'verdict.not_reported': '未报告',
  'verdict.not_reported.explainer':
    '「未报告」是一项发现，而非空白。它表明存在一个尚未经过检验的假设。',

  'risk.low': '低风险',
  'risk.moderate': '中等风险',
  'risk.high': '高风险',
  'risk.critical': '极高风险',

  'confidence.high': '高置信度',
  'confidence.moderate': '中等置信度',
  'confidence.low': '低置信度',

  'benchmark.heading': '与已发表实践的对比',
  'benchmark.reportedBy': '在 {n} 项已评审研究中，有 {pct}% 报告了此项',
  'benchmark.none': '无已发表基准 —— 此参数为本地新增',
  'benchmark.completeness': '报告完整度',
  'benchmark.completenessHint':
    '项目对所评估参数作出说明的比例。在 119 项已评审研究中，平均 28% 有报告、24% 明确不纳入、48% 未报告。',

  'rec.priority.immediate': '立即处理',
  'rec.priority.before_launch': '启动前处理',
  'rec.priority.monitor_during_implementation': '实施过程中监测',
  'rec.priority.later_optimisation': '后续优化',
  'rec.risk': '对应风险',
  'rec.affectedGroups': '受影响群体',
  'rec.measure': '建议措施',
  'rec.informationNeeded': '所需补充信息',
  'rec.evidenceBasis': '证据依据',

  'evidence.heading': '证据表',
  'evidence.indicator': '指标',
  'evidence.value': '数值',
  'evidence.geoLevel': '地理层级',
  'evidence.applicability': '适用性',
  'evidence.limitations': '局限',
  'evidence.link': '链接',
  'geoLevel.national': '国家级',
  'geoLevel.subnational': '次国家级',
  'geoLevel.regional': '区域级',
  'geoLevel.global': '全球',

  'quality.stale': '数据陈旧',
  'quality.stale.detail': '参考年份距今已 {years} 年。',
  'quality.proxy': '代理指标',
  'quality.proxy.detail': '用于替代无法直接测量的「{target}」。',
  'quality.national_proxy_for_subnational': '国家层面数据',
  'quality.national_proxy_for_subnational.detail':
    '以全国平均值代表次国家级目标区域，当地实际条件可能有显著差异。',
  'quality.non_response': '无应答',
  'quality.non_response.detail': '数据源记录该国未作应答。',
  'quality.imprecise': '精度不足',
  'quality.imprecise.detail': '置信区间相对估计值过宽。',

  'subnational.heading': '{country}内部差异',
  'subnational.survey': '来源调查',
  'subnational.range': '从 {minArea} 的 {min}% 到 {maxArea} 的 {max}%',
  'subnational.ratio': '最高与最低地区相差 {ratio} 倍',
  'subnational.unavailable': '无次国家级数据',
  'subnational.unavailableHint':
    'DHS Program 是唯一可公开获取的次国家级数据源，但不覆盖该国。以下所有结论均基于全国平均值。',

  'revision.heading': '修订记录',
  'revision.humanEdited': '已由评审人修订',
  'revision.notePrompt': '本次修改的理由',
  'revision.noteRequired': '必须填写理由，以便修改可被追溯。',
  'revision.by': '修订人',
  'revision.at': '修订时间',

  'error.generic': '出现错误。',
  'error.rateLimited': '请求过于频繁，请稍后再试。',
  'error.budgetExceeded': '已达到每日用量预算上限。',
  'error.unauthorised': '请输入访问密码以继续。',
  'error.assessmentFailed':
    '此参数无法自动评估，已记入局限章节，需人工复核。',

  'auth.heading': '访问',
  'auth.password': '访问密码',
  'auth.submit': '继续',

  'report.docTitle': '{name} — 公平性评估',
  'report.export': '导出 HTML',
  'report.exporting': '正在准备…',
  'report.projectStage': '{stage}',
  'report.assessedOn': '评估于 {date}',

  'report.stat.completenessDetail':
    '{assessed} 项参数中有 {reported} 项得到说明。在已评审文献中平均为 {field}%。',
  'report.stat.highestRisk': '最高风险',
  'report.stat.assumptions': '揭示的假设',
  'report.stat.assumptionsDetail': '材料未加检验的设计决策。',

  'report.def.monitoring': '监测方式',
  'report.def.targetPopulation': '目标人群',
  'report.def.explicitlyExcluded': '明确排除',
  'report.def.requiredOfParticipants': '对参与者的要求',
  'report.def.providedByProgramme': '项目提供',
  'report.unsupportedClaims': '缺乏支撑证据的表述',

  'report.context.intro':
    '次国家级数据来自单一调查。当地区间差距较大时，全国平均值不足以判断项目能否触及其目标参与者。',
  'report.context.restOnNational': '以下所有结论均基于全国平均值。',

  'report.healthSystem.policy': '数字健康政策',
  'report.healthSystem.noRecord': '无该国记录',

  'report.risk.spans': '涉及',
  'report.risk.unexaminedHeading': '未经检验的假设',
  'report.risk.unexaminedIntro':
    '材料未提及之处，即隐含了某种假设。以下是本项目未加说明却已作出的假设。',

  'report.param.assumption': '假设',
  'report.param.affects': '影响群体',
  'report.param.cites': '引用指标',
  'report.param.reviewed': '已复核',
  'report.param.untraceable': '本次评估中无法追溯的数字：{figures}',
  'report.param.originally': '模型最初评为「{verdict}」，已由评审人修改。',

  'report.evidence.retrievedFrom': '共从 {sources} 获取 {count} 项指标。',
  'report.evidence.couldNotEstablish': '无法确定的指标',
  'report.evidence.noneRetrieved': '未获取到指标。',
  'report.evidence.directMeasure': '直接测量，且为最新。',
  'evidence.level': '层级',

  'report.uncertainty.needsReview': '需人工复核：',
  'report.uncertainty.needsReviewDetail': '{ids} 无法自动评估，未作替代判定。',
  'report.uncertainty.untraceableHeading': '无法追溯到来源的数字',
  'report.uncertainty.inLocation': '出现于{where}',
  'report.uncertainty.allChecked': '本报告引用的每一个数字都已与其来源核对。',
  'report.uncertainty.boundaries': '本分析的边界',

  'report.footer.rubric': '评估框架 {version}',
  'report.footer.generated': '生成于 {time}',
  'report.footer.tokens': '{input} 输入 / {output} 输出 tokens',
  'report.footer.attribution':
    '情境指标来自世界银行、世卫组织全球卫生观察站（WHO GHO）与 DHS Program。公平性框架改编自 Abejirinde 等人的 11 项参数（npj Digital Medicine 8:320 (2025)），源自 PROGRESS-Plus 与健康的数字决定因素。',

  'report.spread.areasCount': '{count} 个地区',
  'report.spread.moreAreas': '… 另有 {count} 个地区（中位数 {median}）…',
  'report.spread.ratioValue': '{ratio}× 的差距',
  'report.spread.restNeutral': '（各地区间）。全国平均值会掩盖这一点。',
  'report.spread.restWorst':
    '（各地区间）。{worst} 处境最差，为 {worstVal}，而 {best} 为 {bestVal}——全国平均值会掩盖这一点。',
}

const DICTIONARIES: Record<Language, Record<MessageKey, string>> = { en, zh }

export const LANGUAGE_NAMES: Record<Language, string> = { en: 'English', zh: '中文' }

/**
 * Looks up a message and substitutes {placeholders}. Unknown keys return the
 * key itself rather than throwing, so a missing string degrades to something
 * visible in the UI instead of a blank page.
 */
export function translate(
  lang: Language,
  key: MessageKey,
  vars?: Record<string, string | number>,
): string {
  const template = DICTIONARIES[lang][key] ?? key
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  )
}

export function dictionary(lang: Language): Record<MessageKey, string> {
  return DICTIONARIES[lang]
}
