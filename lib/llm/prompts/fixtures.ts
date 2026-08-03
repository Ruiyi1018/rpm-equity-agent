import type { IntakeForm } from '@/lib/domain/run'
import type { ProjectStage } from '@/lib/domain/rubric'

/** Shared test fixtures. */

export const PROJECT_STAGES_FOR_TEST: ProjectStage[] = [
  'design',
  'pilot',
  'running',
  'scaling',
]

/**
 * A realistic programme: rural, older, low-income participants in a setting where
 * the retrieved evidence contradicts the design's assumptions. Chosen because it
 * exercises every parameter rather than producing uniformly good verdicts.
 */
export const SAMPLE_FORM: IntakeForm = {
  projectName: 'Turkana Remote Hypertension Monitoring Pilot',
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
  devicesRequired: ['Omron Bluetooth cuff', 'participant-owned Android smartphone'],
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
}

export const SAMPLE_PASTED_TEXT = `Pregnant women are excluded from the pilot. Patients with
more than two comorbid conditions are excluded to simplify the clinical protocol. A single
30-minute onboarding session is delivered at enrolment. A telephone helpline operates
weekdays 9am-5pm. This programme will improve access to care for underserved rural
populations.`
