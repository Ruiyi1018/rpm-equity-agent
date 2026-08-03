import type { IntakeForm } from '@/lib/domain/run'

/**
 * Worked examples, so the tool can be tried without inventing a programme.
 *
 * Each one deliberately exercises a different path, because a set of similar
 * examples would hide whole classes of behaviour:
 *
 * 1. Turkana — LMIC with DHS sub-national data, a design that contradicts local
 *    conditions. Should produce many adverse verdicts and surfaced assumptions.
 * 2. Netherlands — high-income, so DHS has no coverage. Tests that the report
 *    states the sub-national gap honestly instead of implying it analysed one.
 * 3. Kerala — a carefully designed programme at scaling stage. Tests that the
 *    tool credits good design rather than scoring everything badly, and that
 *    stage framing shifts recommendations toward risks that grow with size.
 */

export type Example = {
  id: string
  label: string
  /** What this example is for — shown in the picker. */
  note: string
  form: Omit<IntakeForm, 'projectName'> & { projectName: string }
  pastedText: string
}

const BASE: Pick<IntakeForm, 'devicesRequired' | 'languagesSupported' | 'diseaseFocus'> = {
  devicesRequired: [],
  languagesSupported: [],
  diseaseFocus: [],
}

export const EXAMPLES: Example[] = [
  {
    id: 'turkana',
    label: 'Rural hypertension pilot (Kenya)',
    note: 'Design stage, rural, requires a participant-owned smartphone. Expect adverse findings — local data contradicts the design.',
    form: {
      ...BASE,
      projectName: 'Rural Hypertension Remote Monitoring Pilot',
      iso3: 'KEN',
      regionName: 'Turkana County',
      geoScope: 'rural_area',
      diseaseFocus: ['Hypertension'],
      monitoringScenario:
        'Bluetooth blood-pressure cuff, twice-daily readings synced to a clinic dashboard.',
      targetPopulation: 'Adults aged 50 and over with diagnosed stage 1 or 2 hypertension.',
      targetsOlderAdults: true,
      targetsRuralPopulation: true,
      targetsLowIncomePopulation: true,
      expectedCoverage: '400 participants over 12 months',
      devicesRequired: ['Bluetooth BP cuff', 'participant-owned Android smartphone'],
      requiresSmartphone: true,
      requiresHomeInternet: false,
      offlineCapable: false,
      devicesProvided: true,
      trainingProvided: true,
      technicalSupportProvided: true,
      dataUploadWorkflow:
        'Readings sync over mobile data; the app needs a live connection to submit.',
      clinicalResponseWorkflow:
        'Readings above 160/100 alert the duty nurse, who calls the patient within 48 hours.',
      participantsCanAccessOwnData: false,
      languagesSupported: ['English', 'Swahili'],
      stage: 'design',
    },
    pastedText:
      'Pregnant women are excluded. Patients with more than two comorbid conditions are ' +
      'excluded to simplify the clinical protocol. A single 30-minute onboarding session ' +
      'is delivered at enrolment. A telephone helpline operates weekdays 9am-5pm. This ' +
      'programme will improve access to care for underserved rural populations.',
  },

  {
    id: 'netherlands',
    label: 'Heart failure telemonitoring (Netherlands)',
    note: 'High-income country, so no sub-national survey data exists. Tests whether the report admits that limitation rather than glossing over it.',
    form: {
      ...BASE,
      projectName: 'Regional Heart Failure Telemonitoring Service',
      iso3: 'NLD',
      regionName: 'Groningen province',
      geoScope: 'subnational',
      diseaseFocus: ['Heart failure'],
      monitoringScenario:
        'Daily weight, blood pressure and symptom questionnaire via a tablet issued to ' +
        'the patient; automatic upload to the cardiology team.',
      targetPopulation:
        'Patients discharged after a heart failure admission, NYHA class II-III, all ages.',
      targetsOlderAdults: true,
      targetsRuralPopulation: true,
      targetsLowIncomePopulation: false,
      expectedCoverage: '1,200 patients across three hospitals',
      devicesRequired: ['Programme-issued tablet', 'weighing scale', 'BP cuff'],
      requiresSmartphone: false,
      requiresHomeInternet: false,
      offlineCapable: true,
      devicesProvided: true,
      trainingProvided: true,
      technicalSupportProvided: true,
      dataUploadWorkflow:
        'Tablet uploads over a bundled 4G SIM; readings queue locally if offline and sync ' +
        'when a connection returns.',
      clinicalResponseWorkflow:
        'A specialist heart failure nurse reviews flagged readings each weekday morning ' +
        'and telephones the patient the same day. Out-of-hours alerts route to the ' +
        'cardiology on-call.',
      participantsCanAccessOwnData: true,
      languagesSupported: ['Dutch', 'English'],
      stage: 'running',
    },
    pastedText:
      'The tablet interface uses large type and a simplified three-button layout designed ' +
      'with input from a patient panel. Patients can see their own trend graphs and are ' +
      'given a printed card explaining what each reading means and when to call. ' +
      'Interpreters are available for consultations. No accessibility testing with ' +
      'visually impaired users has been carried out. The service has no funding ' +
      'commitment beyond the current two-year regional grant.',
  },

  {
    id: 'kerala',
    label: 'Diabetes monitoring at scale (India)',
    note: 'Carefully designed and scaling up. Tests that good design is credited, and that recommendations shift toward risks that grow with size.',
    form: {
      ...BASE,
      projectName: 'State Diabetes Remote Monitoring Programme',
      iso3: 'IND',
      regionName: 'Kerala',
      geoScope: 'subnational',
      diseaseFocus: ['Diabetes (type 2)', 'Hypertension'],
      monitoringScenario:
        'Glucometer readings and monthly symptom checks, entered by the patient or by a ' +
        'community health worker during a home visit; works on a basic feature phone via ' +
        'SMS, or on a smartphone app.',
      targetPopulation:
        'Adults aged 30 and over with type 2 diabetes, including those with hypertension, ' +
        'kidney disease or other comorbidities. Pregnant women with gestational diabetes ' +
        'are enrolled on an adapted pathway.',
      targetsOlderAdults: true,
      targetsRuralPopulation: true,
      targetsLowIncomePopulation: true,
      expectedCoverage: 'Scaling from 8,000 to 120,000 patients across 14 districts',
      devicesRequired: ['Glucometer and strips (provided)', 'any mobile phone'],
      requiresSmartphone: false,
      requiresHomeInternet: false,
      offlineCapable: true,
      devicesProvided: true,
      trainingProvided: true,
      technicalSupportProvided: true,
      dataUploadWorkflow:
        'Patients send readings by SMS at no cost, or a community health worker records ' +
        'them during a monthly visit for anyone who prefers not to use a phone.',
      clinicalResponseWorkflow:
        'Readings outside agreed thresholds generate a task for the assigned community ' +
        'health worker within 24 hours and escalate to the primary health centre medical ' +
        'officer if unresolved after 72 hours. Referral pathways to district hospitals are ' +
        'documented.',
      participantsCanAccessOwnData: true,
      languagesSupported: ['Malayalam', 'Tamil', 'English'],
      stage: 'scaling',
    },
    pastedText:
      'The programme was co-designed over 18 months with patient groups and ASHA workers. ' +
      'Participants receive their readings back by SMS in Malayalam with plain-language ' +
      'guidance, and can request deletion of their data or withdraw at any point without ' +
      'affecting their care. Audio guidance is available for people who cannot read, and ' +
      'a proxy-reporting option lets a family member submit readings for patients with ' +
      'visual or motor impairments. Strips are supplied free. Staffing has been costed at ' +
      'one additional health worker per 400 enrolled patients, and the state has committed ' +
      'recurrent budget. Scale-up sequencing has not yet been decided, and the three ' +
      'districts with the weakest primary care staffing are also those with the highest ' +
      'diabetes prevalence.',
  },
]

export const DEFAULT_EXAMPLE_ID = EXAMPLES[0].id
