import type { Benchmark, RubricConfig } from '@/lib/domain/rubric'
import { RubricConfigSchema } from '@/lib/domain/rubric'
import { isKnownIndicator } from '@/lib/evidence/catalogue'

/**
 * The default rubric: the 11 equity parameters of Abejirinde et al. (2025),
 * npj Digital Medicine 8:320, DOI 10.1038/s41746-025-01731-x.
 *
 * `paperWording` and every benchmark are transcribed verbatim from Table 1 of
 * the PDF in this repository. Do not paraphrase the wording and do not round
 * the counts — the credibility of the whole tool rests on these being exact.
 *
 * Table 1 note, transcribed: "Parameter total count was 119 for 9 of 11
 * parameters. Due to the inclusion of multiple groups included within a single
 * study, geographical region had a total count of 128 and inclusive of older
 * adults had a total count of 187."
 *
 * Framework mappings for the 11 source parameters are `verified`: each is
 * assigned to its DDoH level(s) and PROGRESS/PLUS class per the source figure.
 * The assignment is self-checking — exactly 5 parameters sit in the digital
 * environment at one specific level, 6 are cross-cutting across all four levels,
 * and exactly 9 carry a PROGRESS or PLUS label. The two without a label are
 * participant data access and offline capability, both properties of the
 * technology rather than of a person.
 *
 * Locally added parameters are not in the source figure, so their mappings stay
 * `unverified` and reports must not present them as sourced.
 */

/** Table 1 rows, verbatim. n differs per parameter — see the note above. */
function bench(
  n: number,
  yesCount: number,
  yesPct: number,
  noCount: number,
  noPct: number,
  unknownCount: number,
  unknownPct: number,
): Benchmark {
  return { n, yesCount, yesPct, noCount, noPct, unknownCount, unknownPct }
}

const rawConfig = {
  version: 'paper-11-v1',
  source: {
    citation:
      'Abejirinde, I.-O.O. et al. An equity analysis of remote patient monitoring programs unveils assumptions on digital health equity. npj Digital Medicine 8, 320 (2025).',
    doi: '10.1038/s41746-025-01731-x',
    studiesReviewed: 119,
  },

  groups: [
    {
      id: 'access',
      label: { en: 'Access & Affordability', zh: '可及性与可负担性' },
      order: 1,
    },
    {
      id: 'usability',
      label: { en: 'Usability & Inclusive Design', zh: '可用性与包容性设计' },
      order: 2,
    },
    {
      id: 'population',
      label: {
        en: 'Inclusion of Structurally Marginalised Groups',
        zh: '结构性边缘群体的纳入',
      },
      order: 3,
    },
    {
      id: 'participation',
      label: {
        en: 'Participation, Empowerment & Data Rights',
        zh: '参与、赋权与数据权利',
      },
      order: 4,
    },
  ],

  parameters: [
    /* ---- Parameter 1 ---- */
    {
      id: 'race_ethnicity_culture',
      paperNumber: 1,
      label: { en: 'Race, ethnicity & culture', zh: '种族、族裔与文化' },
      paperWording: 'Race, ethnicity, or culturally inclusive?',
      question: {
        en: 'Is the programme designed to be inclusive of the racial, ethnic and cultural groups present in the target area?',
        zh: '项目设计是否纳入了目标地区存在的种族、族裔与文化群体？',
      },
      group: 'population',
      mapping: {
        progressPlus: ['race_ethnicity_culture_language'],
        progressPlusClass: 'PROGRESS',
        ddohLevels: ['individual', 'interpersonal', 'community', 'societal'],
        ddohEnvironment: 'cross_cutting',
        verificationStatus: 'verified',
      },
      benchmark: bench(119, 46, 39, 1, 1, 72, 61),
      evidenceNeeds: [
        {
          indicatorKey: 'adult_literacy_pct',
          rationale:
            'Educational attainment differs across ethnic and linguistic groups and shapes who can engage with written materials.',
          required: false,
        },
      ],
      criteria: {
        adequate:
          'Named racial/ethnic/cultural groups in the target area, with concrete adaptations (materials, staffing, outreach) for each.',
        partial:
          'Acknowledges diversity in the target population but describes no specific adaptation.',
        inadequate:
          'Recruitment or design excludes groups present in the target area, or assumes cultural homogeneity that local data contradicts.',
        not_reported:
          'No mention of racial, ethnic or cultural composition — implying an assumption that the intervention works identically across all groups.',
      },
      priorityStages: ['design', 'pilot', 'running', 'scaling'],
      enabled: true,
    },

    /* ---- Parameter 2 ---- */
    {
      id: 'language',
      paperNumber: 2,
      label: { en: 'Language', zh: '语言' },
      paperWording: 'Language inclusive?',
      question: {
        en: 'Does the programme accommodate the languages spoken by the target population, including low-literacy users?',
        zh: '项目是否适配目标人群使用的语言，包括低识字水平的用户？',
      },
      group: 'usability',
      mapping: {
        progressPlus: ['race_ethnicity_culture_language'],
        progressPlusClass: 'PROGRESS',
        ddohLevels: ['societal'],
        ddohEnvironment: 'digital',
        verificationStatus: 'verified',
      },
      benchmark: bench(119, 39, 33, 29, 24, 51, 43),
      evidenceNeeds: [
        {
          indicatorKey: 'adult_literacy_pct',
          rationale:
            'Sets an upper bound on how much of the population any text-based interface can reach.',
          required: true,
        },
      ],
      criteria: {
        adequate:
          'Interface and support materials available in the languages actually spoken locally, with non-text options for low-literacy users.',
        partial:
          'More than one language offered, but gaps remain against the local language profile, or literacy is not addressed.',
        inadequate:
          'Single language only, where local data shows a substantial population does not use it.',
        not_reported:
          'Languages supported are unstated — implying an assumption that participants read the implementers’ language.',
      },
      priorityStages: ['design', 'pilot', 'running', 'scaling'],
      enabled: true,
    },

    /* ---- Parameter 3: lowest in the literature at 4% ---- */
    {
      id: 'disability',
      paperNumber: 3,
      label: { en: 'Physical & mental disability', zh: '身体与精神残障' },
      paperWording: 'Physical or mental disability inclusive?',
      question: {
        en: 'Can people with physical, sensory, cognitive or mental health disabilities use the programme?',
        zh: '有身体、感官、认知或精神健康障碍的人能否使用本项目？',
      },
      group: 'usability',
      mapping: {
        progressPlus: ['plus_personal_characteristics'],
        progressPlusClass: 'PLUS',
        ddohLevels: ['individual', 'interpersonal', 'community', 'societal'],
        ddohEnvironment: 'cross_cutting',
        verificationStatus: 'verified',
      },
      benchmark: bench(119, 5, 4, 39, 33, 75, 63),
      evidenceNeeds: [],
      criteria: {
        adequate:
          'Accessibility explicitly designed for (screen reader support, large text, alternatives to fine motor interaction, assisted use) and tested with disabled users.',
        partial:
          'Some accessibility features present but no evidence of testing, or only one impairment type considered.',
        inadequate:
          'The device or workflow requires abilities that exclude disabled participants, with no alternative offered.',
        not_reported:
          'Accessibility is unmentioned — the weakest-reported parameter in the literature at 4%, so silence here is the norm rather than the exception.',
      },
      priorityStages: ['design', 'pilot', 'running', 'scaling'],
      enabled: true,
    },

    /* ---- Parameter 4 ---- */
    {
      id: 'comorbidity',
      paperNumber: 4,
      label: { en: 'Co-morbidity', zh: '共病' },
      paperWording: 'Co-morbidity inclusive?',
      question: {
        en: 'Are people with multiple concurrent conditions eligible and supported, rather than excluded to simplify the cohort?',
        zh: '患有多种并发疾病的人是否被纳入并得到支持，而非为简化队列而被排除？',
      },
      group: 'population',
      mapping: {
        progressPlus: ['plus_personal_characteristics'],
        progressPlusClass: 'PLUS',
        ddohLevels: ['individual', 'interpersonal', 'community', 'societal'],
        ddohEnvironment: 'cross_cutting',
        verificationStatus: 'verified',
      },
      benchmark: bench(119, 45, 38, 18, 15, 56, 47),
      evidenceNeeds: [
        {
          indicatorKey: 'ncd_mortality_30_70_pct',
          rationale:
            'Indicates the local burden of overlapping non-communicable conditions in the eligible age range.',
          required: false,
        },
      ],
      criteria: {
        adequate:
          'People with co-morbidities are eligible, and the monitoring and escalation workflow accounts for interacting conditions.',
        partial: 'Not excluded, but the workflow assumes a single condition.',
        inadequate:
          'Co-morbidities are an exclusion criterion — the "cream skimming" pattern the paper warns of, where patients with complex needs are disadvantaged.',
        not_reported: 'Eligibility with respect to co-morbidity is unstated.',
      },
      priorityStages: ['design', 'pilot', 'running', 'scaling'],
      enabled: true,
    },

    /* ---- Parameter 5: the only parameter where exclusion exceeded inclusion ---- */
    {
      id: 'pregnancy',
      paperNumber: 5,
      label: { en: 'Pregnancy', zh: '妊娠' },
      paperWording: 'Pregnancy inclusive?',
      question: {
        en: 'Are pregnant people included, and is the clinical pathway adapted for pregnancy where relevant?',
        zh: '孕妇是否被纳入？在相关情况下临床路径是否针对妊娠做了调整？',
      },
      group: 'population',
      mapping: {
        progressPlus: ['plus_personal_characteristics'],
        progressPlusClass: 'PLUS',
        ddohLevels: ['individual', 'interpersonal', 'community', 'societal'],
        ddohEnvironment: 'cross_cutting',
        verificationStatus: 'verified',
      },
      benchmark: bench(119, 14, 12, 21, 18, 84, 70),
      evidenceNeeds: [],
      criteria: {
        adequate:
          'Pregnant people are eligible where clinically appropriate, with an adapted pathway (e.g. gestational thresholds, obstetric escalation).',
        partial: 'Included without any pregnancy-specific adaptation.',
        inadequate:
          'Pregnancy is an exclusion criterion without clinical justification. Note this is the one parameter where the literature excluded (18%) more often than it included (12%).',
        not_reported: 'Pregnancy status is not addressed in eligibility or workflow.',
      },
      priorityStages: ['design', 'pilot', 'running', 'scaling'],
      enabled: true,
    },

    /* ---- Parameter 6: 7% yes, 86% unknown — the paper's most striking gap ---- */
    {
      id: 'digital_literacy',
      paperNumber: 6,
      label: { en: 'Digital literacy', zh: '数字素养' },
      paperWording: 'Digital literacy inclusive?',
      question: {
        en: 'Does the programme accommodate participants with low or no prior digital skills?',
        zh: '项目是否照顾到数字技能较低或完全没有数字经验的参与者？',
      },
      group: 'usability',
      mapping: {
        progressPlus: ['education', 'socioeconomic_status'],
        progressPlusClass: 'PROGRESS',
        ddohLevels: ['individual'],
        ddohEnvironment: 'digital',
        verificationStatus: 'verified',
      },
      benchmark: bench(119, 8, 7, 8, 7, 103, 86),
      evidenceNeeds: [
        {
          indicatorKey: 'adult_literacy_pct',
          rationale:
            'The closest openly available proxy for digital literacy, which no keyless global source measures directly.',
          required: true,
        },
        {
          indicatorKey: 'dhs_no_education_pct',
          rationale:
            'Subnational share with no formal education — exposes within-country variation that a national literacy figure conceals.',
          required: false,
        },
        {
          indicatorKey: 'internet_use_pct',
          rationale:
            'Population-level internet use bounds how many people have any prior digital experience at all.',
          required: true,
        },
      ],
      criteria: {
        adequate:
          'Training, assisted setup and ongoing support are provided and matched to participants with no prior digital experience.',
        partial:
          'One-off training or a manual is provided, with no ongoing support or accommodation for those who struggle.',
        inadequate:
          'The programme presumes digital fluency that local data contradicts.',
        not_reported:
          'Digital literacy is unaddressed — reported by only 7% of 119 studies, with 86% not reporting at all. The paper singles this out as a fundamental gap, especially for programmes serving older adults.',
      },
      priorityStages: ['design', 'pilot', 'running', 'scaling'],
      enabled: true,
    },

    /* ---- Parameter 7: best-reported at 75% ---- */
    {
      id: 'technology_provision',
      paperNumber: 7,
      label: { en: 'Technology provision', zh: '设备提供' },
      paperWording: 'Technology provision inclusive?',
      question: {
        en: 'Does the programme supply the required devices, or must participants bring their own?',
        zh: '项目是否提供所需设备，还是要求参与者自备？',
      },
      group: 'access',
      mapping: {
        progressPlus: ['socioeconomic_status'],
        progressPlusClass: 'PROGRESS',
        ddohLevels: ['individual'],
        ddohEnvironment: 'digital',
        verificationStatus: 'verified',
      },
      benchmark: bench(119, 89, 75, 17, 14, 13, 11),
      evidenceNeeds: [
        {
          indicatorKey: 'gni_per_capita_usd',
          rationale:
            'Indicates whether participants could plausibly fund devices themselves.',
          required: true,
        },
        {
          indicatorKey: 'dhs_household_mobile_phone_pct',
          rationale:
            'Subnational household phone ownership — the direct test of whether a bring-your-own-device model reaches the target area.',
          required: false,
        },
        {
          indicatorKey: 'mobile_subscriptions_per_100',
          rationale:
            'National subscription rate. Note it counts SIMs, not people, so it overstates individual ownership.',
          required: false,
        },
      ],
      criteria: {
        adequate:
          'All required hardware is provided at no cost to the participant, including replacement and consumables.',
        partial:
          'Some equipment is provided, but participants must supply a smartphone, connectivity or consumables.',
        inadequate:
          'Participants must supply all equipment, in a setting where ownership data shows this excludes much of the target population.',
        not_reported:
          'Who pays for the hardware is unstated. This is the best-reported parameter in the literature (75%), so silence here is unusual.',
      },
      priorityStages: ['design', 'pilot', 'running', 'scaling'],
      enabled: true,
    },

    /* ---- Parameter 8: 50% explicitly did NOT include ---- */
    {
      id: 'internet_access',
      paperNumber: 8,
      label: { en: 'Internet access', zh: '网络接入' },
      paperWording: 'Internet access inclusive?',
      question: {
        en: 'Does the programme work for people with intermittent, expensive or no internet — is there offline capability?',
        zh: '对于网络不稳定、昂贵或完全没有网络的人，项目是否可用？是否具备离线能力？',
      },
      group: 'access',
      mapping: {
        progressPlus: [],
        progressPlusClass: null,
        ddohLevels: ['community'],
        ddohEnvironment: 'digital',
        verificationStatus: 'verified',
      },
      benchmark: bench(119, 25, 21, 59, 50, 35, 29),
      evidenceNeeds: [
        {
          indicatorKey: 'internet_use_pct',
          rationale: 'Share of the population using the internet at all.',
          required: true,
        },
        {
          indicatorKey: 'fixed_broadband_per_100',
          rationale: 'Proxy for reliable home connectivity.',
          required: false,
        },
        {
          indicatorKey: 'electricity_access_pct',
          rationale:
            'Connectivity is moot where devices cannot be charged reliably.',
          required: true,
        },
        {
          indicatorKey: 'gni_per_capita_usd',
          rationale: 'Bears on whether mobile data is affordable for participants.',
          required: false,
        },
      ],
      criteria: {
        adequate:
          'Works offline with deferred sync, or connectivity/data costs are covered, matched to local infrastructure.',
        partial:
          'Connectivity requirements are acknowledged with partial mitigation (e.g. low-bandwidth mode but no offline capability).',
        inadequate:
          'Requires continuous connectivity that local data shows is unavailable or unaffordable for the target population.',
        not_reported:
          'Connectivity requirements are unstated. Half of the 119 studies explicitly did NOT accommodate limited internet access.',
      },
      priorityStages: ['design', 'pilot', 'running', 'scaling'],
      enabled: true,
    },

    /* ---- Parameter 9 ---- */
    {
      id: 'personal_data_access',
      paperNumber: 9,
      label: { en: 'Personal data accessibility', zh: '个人数据可访问性' },
      paperWording: 'Personal data accessibility?',
      question: {
        en: 'Can participants see their own health data, understand it, know what to do about an abnormal reading, control sharing, and withdraw?',
        zh: '参与者能否查看自己的健康数据、理解数据、知道异常时如何行动、控制数据共享并退出项目？',
      },
      group: 'participation',
      mapping: {
        progressPlus: [],
        progressPlusClass: null,
        ddohLevels: ['interpersonal'],
        ddohEnvironment: 'digital',
        verificationStatus: 'verified',
      },
      benchmark: bench(119, 36, 30, 6, 5, 77, 65),
      evidenceNeeds: [
        {
          indicatorKey: 'policy_health_data_privacy',
          rationale:
            'Whether national legislation protects electronic health data privacy.',
          required: false,
        },
        {
          indicatorKey: 'policy_ehr_legislation',
          rationale: 'Whether EHR use is governed by legislation.',
          required: false,
        },
      ],
      criteria: {
        adequate:
          'Participants can view and understand their own data, are told what to do about abnormal readings, control sharing, have a feedback channel, and can withdraw.',
        partial:
          'Data is viewable but not explained, or withdrawal and sharing controls are unclear.',
        inadequate:
          'Participants are data providers only, with no access to their own readings.',
        not_reported:
          'Participant data access is unstated. Only 30% of 119 studies allowed users to access their own health data — the paper treats this as central to whether RPM empowers patients or merely extracts from them.',
      },
      priorityStages: ['design', 'pilot', 'running', 'scaling'],
      enabled: true,
    },

    /* ---- Parameter 10: 58% urban-only, 10% rural ---- */
    {
      id: 'geographic_region',
      paperNumber: 10,
      label: { en: 'Geographic inclusion (rural)', zh: '地理纳入（农村）' },
      paperWording: 'Geographical region inclusive (e.g., rural)',
      question: {
        en: 'Does the programme reach rural and remote areas, or only urban centres?',
        zh: '项目是否覆盖农村和偏远地区，还是仅限城市中心？',
      },
      group: 'access',
      mapping: {
        progressPlus: ['place_of_residence'],
        progressPlusClass: 'PROGRESS',
        ddohLevels: ['individual', 'interpersonal', 'community', 'societal'],
        ddohEnvironment: 'cross_cutting',
        verificationStatus: 'verified',
      },
      /** n = 128, not 119: some studies reported multiple regions. */
      benchmark: bench(128, 13, 10, 74, 58, 41, 32),
      evidenceNeeds: [
        {
          indicatorKey: 'rural_population_pct',
          rationale: 'Share of the national population living rurally.',
          required: true,
        },
        {
          indicatorKey: 'urban_population_pct',
          rationale: 'Complements the rural share.',
          required: false,
        },
        {
          indicatorKey: 'dhs_household_mobile_phone_pct',
          rationale:
            'Subnational spread reveals whether the specific target area diverges from the national average.',
          required: false,
        },
        {
          indicatorKey: 'dhs_household_electricity_pct',
          rationale: 'Subnational electrification, typically far lower rurally.',
          required: false,
        },
      ],
      criteria: {
        adequate:
          'Rural and remote areas are explicitly served, with infrastructure constraints designed around.',
        partial: 'Rural inclusion is intended but delivery assumes urban infrastructure.',
        inadequate:
          'Urban-only by design or by effect, where a substantial share of the target population is rural.',
        not_reported:
          'Geographic reach is unstated. Only 10% of studies included rural locations while 58% took place in urban areas.',
      },
      priorityStages: ['design', 'pilot', 'running', 'scaling'],
      enabled: true,
    },

    /* ---- Parameter 11 ---- */
    {
      id: 'older_adults',
      paperNumber: 11,
      label: { en: 'Older adults (65+)', zh: '老年人（65岁以上）' },
      paperWording: 'Inclusive of older adults (e.g., 65+)',
      question: {
        en: 'Is the programme available to and usable by people aged 65 and over?',
        zh: '65岁及以上的人群能否获得并顺利使用本项目？',
      },
      group: 'population',
      mapping: {
        progressPlus: ['plus_personal_characteristics'],
        progressPlusClass: 'PLUS',
        ddohLevels: ['individual', 'interpersonal', 'community', 'societal'],
        ddohEnvironment: 'cross_cutting',
        verificationStatus: 'verified',
      },
      /** n = 187, not 119: many studies spanned several age bands. */
      benchmark: bench(187, 67, 36, 76, 41, 44, 23),
      evidenceNeeds: [
        {
          indicatorKey: 'population_65plus_pct',
          rationale: 'Size of the older-adult population in the country.',
          required: true,
        },
        {
          indicatorKey: 'life_expectancy_years',
          rationale: 'Contextualises what "older adult" means in this setting.',
          required: false,
        },
      ],
      criteria: {
        adequate:
          'Older adults are eligible and the design follows accessibility principles for them — assisted setup, offline capability, no assumption of digital fluency.',
        partial:
          'Older adults are eligible but the design does not accommodate age-related barriers.',
        inadequate:
          'An upper age limit, or a design that in practice excludes older adults.',
        not_reported:
          'Age eligibility is unstated. The paper found ~36% catered to older adults, yet the AgeTech accessibility principles that should follow — digital literacy support and offline capability — were not prioritised.',
      },
      priorityStages: ['design', 'pilot', 'running', 'scaling'],
      enabled: true,
    },

    /* ---------------------------------------------------------------
     * Local extensions. Not from the paper's Table 1, so benchmark is
     * null — the report must not imply a published comparison exists.
     * These cover the participation/empowerment and implementation
     * sustainability dimensions requested for this tool.
     * --------------------------------------------------------------- */
    {
      id: 'participatory_design',
      paperNumber: null,
      label: { en: 'Participatory design', zh: '参与式设计' },
      paperWording: null,
      question: {
        en: 'Were members of the target population involved in designing the programme, and is there a channel for feedback or complaints?',
        zh: '目标人群是否参与了项目设计？是否有反馈或投诉渠道？',
      },
      group: 'participation',
      mapping: {
        progressPlus: ['social_capital'],
        progressPlusClass: null,
        ddohLevels: ['community', 'interpersonal'],
        ddohEnvironment: 'cross_cutting',
        verificationStatus: 'unverified',
      },
      benchmark: null,
      evidenceNeeds: [],
      criteria: {
        adequate:
          'Target-population members participated in design decisions, and an active feedback and complaints channel exists.',
        partial:
          'Consultation happened but did not influence design, or a feedback channel exists without a response process.',
        inadequate: 'Designed entirely for, not with, the target population.',
        not_reported:
          'Participation in design is unstated. The paper notes its categorical yes/no/unknown approach could not capture whether users were engaged across design, development, implementation and evaluation — and calls for exactly this to be examined.',
      },
      priorityStages: ['design', 'pilot'],
      enabled: true,
    },
    {
      id: 'clinical_response_capacity',
      paperNumber: null,
      label: { en: 'Clinical response capacity', zh: '临床响应能力' },
      paperWording: null,
      question: {
        en: 'Is there capacity to act on abnormal readings — defined escalation, referral pathways, and named clinical responsibility?',
        zh: '是否有能力对异常读数采取行动？是否有明确的升级机制、转诊路径和临床责任人？',
      },
      group: 'participation',
      mapping: {
        progressPlus: ['plus_time_dependent'],
        progressPlusClass: null,
        ddohLevels: ['community', 'societal'],
        ddohEnvironment: 'cross_cutting',
        verificationStatus: 'unverified',
      },
      benchmark: null,
      evidenceNeeds: [
        {
          indicatorKey: 'physicians_per_1000',
          rationale:
            'Monitoring that generates alerts no one can act on shifts burden onto patients without benefit.',
          required: true,
        },
        {
          indicatorKey: 'doctors_per_10000',
          rationale: 'WHO health-workforce density, cross-checking the World Bank figure.',
          required: false,
        },
        {
          indicatorKey: 'uhc_service_coverage_index',
          rationale: 'Whether the surrounding health system can absorb referrals.',
          required: false,
        },
      ],
      criteria: {
        adequate:
          'Defined escalation thresholds, a named responsible clinician, a referral pathway, and staffing matched to expected alert volume.',
        partial: 'An escalation process exists but responsibility or capacity is unclear.',
        inadequate:
          'Data is collected with no defined clinical response, or alert volume exceeds plausible local capacity.',
        not_reported: 'The clinical response workflow is unstated.',
      },
      priorityStages: ['pilot', 'running', 'scaling'],
      enabled: true,
    },
    {
      id: 'sustainability_governance',
      paperNumber: null,
      label: {
        en: 'Sustainability & data governance',
        zh: '可持续性与数据治理',
      },
      paperWording: null,
      question: {
        en: 'Is there funding, local technical support and policy compliance to run beyond a pilot — and what are the equity risks at scale?',
        zh: '是否有资金、本地技术支持和政策合规性以支撑项目超越试点阶段？扩大规模后的公平风险是什么？',
      },
      group: 'participation',
      mapping: {
        progressPlus: ['plus_time_dependent', 'socioeconomic_status'],
        progressPlusClass: null,
        ddohLevels: ['societal'],
        ddohEnvironment: 'cross_cutting',
        verificationStatus: 'unverified',
      },
      benchmark: null,
      evidenceNeeds: [
        {
          indicatorKey: 'policy_telehealth',
          rationale: 'Whether a national telehealth policy or strategy exists to align with.',
          required: false,
        },
        {
          indicatorKey: 'policy_ehealth_strategy',
          rationale: 'Whether a national eHealth strategy exists.',
          required: false,
        },
        {
          indicatorKey: 'policy_ehealth_funding',
          rationale: 'Whether national eHealth implementation funding is available.',
          required: false,
        },
        {
          indicatorKey: 'health_expenditure_pct_gdp',
          rationale: 'Fiscal space in the health system for ongoing operation.',
          required: false,
        },
      ],
      criteria: {
        adequate:
          'Funding beyond the pilot is identified, local technical support exists, the programme aligns with national policy, and equity risks at scale are analysed.',
        partial: 'Some elements addressed; long-term operation or scale-up equity risk is not.',
        inadequate:
          'Pilot funding only, no local support capacity, or a scale-up plan that would widen existing gaps.',
        not_reported:
          'Sustainability and governance are unstated. The paper stresses community partnerships for sustainable technology access beyond the duration of pilot studies.',
      },
      priorityStages: ['running', 'scaling'],
      enabled: true,
    },
  ],
} as const

/**
 * Validated at module load: a malformed default rubric is a programming error
 * that should surface immediately, not at first request.
 */
export const DEFAULT_RUBRIC: RubricConfig = RubricConfigSchema.parse(rawConfig)

/**
 * Full rubric validation, including that every evidence need resolves against
 * the indicator catalogue. Used by the admin save path; the schema alone cannot
 * express this cross-module reference.
 */
export function validateRubric(
  input: unknown,
): { ok: true; config: RubricConfig } | { ok: false; issues: Array<{ path: string; message: string }> } {
  const parsed = RubricConfigSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    }
  }

  const issues: Array<{ path: string; message: string }> = []
  for (const [pi, p] of parsed.data.parameters.entries()) {
    for (const [ni, need] of p.evidenceNeeds.entries()) {
      if (!isKnownIndicator(need.indicatorKey)) {
        issues.push({
          path: `parameters.${pi}.evidenceNeeds.${ni}.indicatorKey`,
          message: `unknown indicator "${need.indicatorKey}" — not in the indicator catalogue`,
        })
      }
    }
  }

  return issues.length > 0 ? { ok: false, issues } : { ok: true, config: parsed.data }
}
