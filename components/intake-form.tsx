'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { COUNTRIES } from '@/lib/domain/countries'
import type { GeoScope, IntakeForm, Language } from '@/lib/domain/run'
import type { ProjectStage } from '@/lib/domain/rubric'

/**
 * The intake form.
 *
 * Every field maps to something an equity parameter needs. Booleans default to
 * the answer that produces the least flattering assessment (no offline support,
 * no devices provided) so an untouched form is not read as a well-designed
 * programme — the tool's whole purpose is to resist that assumption.
 */

const STAGES: Array<{ value: ProjectStage; label: string; hint: string }> = [
  { value: 'design', label: 'Design', hint: 'Not yet built — recommendations can change the design' },
  { value: 'pilot', label: 'Pilot', hint: 'Testing with a small group' },
  { value: 'running', label: 'Running', hint: 'Operating with participants' },
  { value: 'scaling', label: 'Scaling up', hint: 'Expanding reach' },
]

const SCOPES: Array<{ value: GeoScope; label: string }> = [
  { value: 'national', label: 'Nationwide' },
  { value: 'subnational', label: 'Province / state / region' },
  { value: 'city', label: 'City' },
  { value: 'rural_area', label: 'Rural area' },
]

const EMPTY: IntakeForm = {
  projectName: '',
  iso3: 'KEN',
  regionName: '',
  geoScope: 'subnational',
  diseaseFocus: [],
  monitoringScenario: '',
  targetPopulation: '',
  targetsOlderAdults: false,
  targetsRuralPopulation: false,
  targetsLowIncomePopulation: false,
  expectedCoverage: '',
  devicesRequired: [],
  requiresSmartphone: false,
  requiresHomeInternet: false,
  offlineCapable: false,
  devicesProvided: false,
  trainingProvided: false,
  technicalSupportProvided: false,
  dataUploadWorkflow: '',
  clinicalResponseWorkflow: '',
  participantsCanAccessOwnData: null,
  languagesSupported: [],
  stage: 'design',
}

/** A worked example, so the tool can be tried without inventing a programme. */
const EXAMPLE: Partial<IntakeForm> & { pastedText: string } = {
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
  offlineCapable: false,
  devicesProvided: true,
  trainingProvided: true,
  technicalSupportProvided: true,
  dataUploadWorkflow: 'Readings sync over mobile data; the app needs a live connection.',
  clinicalResponseWorkflow:
    'Readings above 160/100 alert the duty nurse, who calls the patient within 48 hours.',
  participantsCanAccessOwnData: false,
  languagesSupported: ['English', 'Swahili'],
  stage: 'design',
  pastedText:
    'Pregnant women are excluded. Patients with more than two comorbid conditions are ' +
    'excluded to simplify the clinical protocol. A single 30-minute onboarding session ' +
    'is delivered at enrolment. A telephone helpline operates weekdays 9am-5pm.',
}

type UploadState = {
  enabled: boolean
  region: string
  maxBytes: number
}

type AttachedDocument = {
  providerFileId: string
  filename: string
  byteSize: number
}

export function IntakeFormView() {
  const router = useRouter()
  const [form, setForm] = useState<IntakeForm>(EMPTY)
  const [pastedText, setPastedText] = useState('')
  const [language, setLanguage] = useState<Language>('en')
  const [documents, setDocuments] = useState<AttachedDocument[]>([])
  const [uploadState, setUploadState] = useState<UploadState | null>(null)
  const [consent, setConsent] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void fetch('/api/documents')
      .then((r) => r.json())
      .then((data: UploadState) => setUploadState(data))
      .catch(() => setUploadState({ enabled: false, region: 'unknown', maxBytes: 0 }))
  }, [])

  const set = <K extends keyof IntakeForm>(key: K, value: IntakeForm[K]) =>
    setForm((previous) => ({ ...previous, [key]: value }))

  const loadExample = () => {
    setForm({ ...EMPTY, ...EXAMPLE })
    setPastedText(EXAMPLE.pastedText)
    setError(null)
  }

  const uploadFile = async (file: File) => {
    if (!consent) {
      setError('Tick the processing consent box before attaching a document.')
      return
    }
    setUploading(true)
    setError(null)
    try {
      const body = new FormData()
      body.set('file', file)
      body.set('consent', 'true')
      const response = await fetch('/api/documents', { method: 'POST', body })
      const data = await response.json()
      if (!response.ok) {
        setError(data.message ?? 'Upload failed.')
        return
      }
      setDocuments((previous) => [...previous, data])
    } catch {
      setError('Upload failed. Check the server is reachable.')
    } finally {
      setUploading(false)
    }
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)

    /** Validate the few fields the pipeline cannot proceed without. */
    if (form.projectName.trim() === '') {
      setError('Give the programme a name.')
      return
    }
    if (form.diseaseFocus.length === 0) {
      setError('Name at least one condition being monitored.')
      return
    }
    if (form.monitoringScenario.trim() === '') {
      setError('Describe what is measured and how.')
      return
    }
    if (form.targetPopulation.trim() === '') {
      setError('Describe the target population.')
      return
    }

    setSubmitting(true)
    try {
      const response = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          form,
          language,
          pastedText: pastedText.trim() === '' ? undefined : pastedText,
          documentFileIds: documents.map((d) => d.providerFileId),
          documentUploadConsent: consent,
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        setError(
          data.message ??
            (data.issues
              ? data.issues.map((i: { path: string; message: string }) => `${i.path}: ${i.message}`).join('; ')
              : 'Could not start the assessment.'),
        )
        setSubmitting(false)
        return
      }
      router.push(`/runs/${data.runId}`)
    } catch {
      setError('Could not reach the server.')
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-slate-600">
          Describe the programme. Blank fields are treated as unstated, which is itself
          a finding — not as an absence of risk.
        </p>
        <button
          type="button"
          onClick={loadExample}
          className="shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
        >
          Load example
        </button>
      </div>

      <Section title="Programme and setting">
        <Field label="Programme name" required>
          <input
            value={form.projectName}
            onChange={(e) => set('projectName', e.target.value)}
            className={inputClass}
            placeholder="e.g. Rural Hypertension Remote Monitoring Pilot"
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Country of implementation" required>
            <select
              value={form.iso3}
              onChange={(e) => set('iso3', e.target.value)}
              className={inputClass}
            >
              {COUNTRIES.map((c) => (
                <option key={c.iso3} value={c.iso3}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>

          <Field
            label="Region, province or city"
            hint="Sub-national data is available for many low- and middle-income countries."
          >
            <input
              value={form.regionName}
              onChange={(e) => set('regionName', e.target.value)}
              className={inputClass}
              placeholder="e.g. Turkana County"
            />
          </Field>
        </div>

        <Field label="Geographic scope">
          <select
            value={form.geoScope}
            onChange={(e) => set('geoScope', e.target.value as GeoScope)}
            className={inputClass}
          >
            {SCOPES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
      </Section>

      <Section title="Clinical scope">
        <Field label="Conditions monitored" required hint="Comma separated.">
          <input
            value={form.diseaseFocus.join(', ')}
            onChange={(e) => set('diseaseFocus', splitList(e.target.value))}
            className={inputClass}
            placeholder="e.g. Hypertension, Type 2 diabetes"
          />
        </Field>

        <Field label="Monitoring scenario" required hint="What is measured, how often, with what device.">
          <textarea
            value={form.monitoringScenario}
            onChange={(e) => set('monitoringScenario', e.target.value)}
            rows={2}
            className={inputClass}
          />
        </Field>

        <Field label="Target population" required>
          <textarea
            value={form.targetPopulation}
            onChange={(e) => set('targetPopulation', e.target.value)}
            rows={2}
            className={inputClass}
            placeholder="Age range, condition, location, any eligibility criteria"
          />
        </Field>

        <div className="space-y-2">
          <Check
            checked={form.targetsOlderAdults}
            onChange={(v) => set('targetsOlderAdults', v)}
            label="Includes adults aged 65 and over"
          />
          <Check
            checked={form.targetsRuralPopulation}
            onChange={(v) => set('targetsRuralPopulation', v)}
            label="Includes rural residents"
          />
          <Check
            checked={form.targetsLowIncomePopulation}
            onChange={(v) => set('targetsLowIncomePopulation', v)}
            label="Includes low-income households"
          />
        </div>

        <Field label="Expected coverage" hint="Number of participants, or share of the population.">
          <input
            value={form.expectedCoverage}
            onChange={(e) => set('expectedCoverage', e.target.value)}
            className={inputClass}
            placeholder="e.g. 400 participants over 12 months"
          />
        </Field>
      </Section>

      <Section title="Devices and connectivity">
        <Field label="Devices required" hint="Comma separated. Include anything the participant must supply.">
          <input
            value={form.devicesRequired.join(', ')}
            onChange={(e) => set('devicesRequired', splitList(e.target.value))}
            className={inputClass}
            placeholder="e.g. Bluetooth BP cuff, participant-owned smartphone"
          />
        </Field>

        <div className="grid gap-2 sm:grid-cols-2">
          <Check
            checked={form.requiresSmartphone}
            onChange={(v) => set('requiresSmartphone', v)}
            label="Requires a smartphone"
          />
          <Check
            checked={form.requiresHomeInternet}
            onChange={(v) => set('requiresHomeInternet', v)}
            label="Requires home internet"
          />
          <Check
            checked={form.offlineCapable}
            onChange={(v) => set('offlineCapable', v)}
            label="Works offline (syncs later)"
          />
          <Check
            checked={form.devicesProvided}
            onChange={(v) => set('devicesProvided', v)}
            label="Devices provided free of charge"
          />
          <Check
            checked={form.trainingProvided}
            onChange={(v) => set('trainingProvided', v)}
            label="Training provided"
          />
          <Check
            checked={form.technicalSupportProvided}
            onChange={(v) => set('technicalSupportProvided', v)}
            label="Ongoing technical support"
          />
        </div>
      </Section>

      <Section title="Data and clinical workflow">
        <Field label="How data reaches the care team">
          <textarea
            value={form.dataUploadWorkflow}
            onChange={(e) => set('dataUploadWorkflow', e.target.value)}
            rows={2}
            className={inputClass}
          />
        </Field>

        <Field label="How abnormal readings are acted on">
          <textarea
            value={form.clinicalResponseWorkflow}
            onChange={(e) => set('clinicalResponseWorkflow', e.target.value)}
            rows={2}
            className={inputClass}
            placeholder="Thresholds, who responds, within what time"
          />
        </Field>

        <Field label="Participants can view their own data">
          <select
            value={
              form.participantsCanAccessOwnData === null
                ? 'unstated'
                : form.participantsCanAccessOwnData
                  ? 'yes'
                  : 'no'
            }
            onChange={(e) =>
              set(
                'participantsCanAccessOwnData',
                e.target.value === 'unstated' ? null : e.target.value === 'yes',
              )
            }
            className={inputClass}
          >
            <option value="unstated">Not stated</option>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </Field>

        <Field label="Languages supported" hint="Comma separated. Leave blank if not decided.">
          <input
            value={form.languagesSupported.join(', ')}
            onChange={(e) => set('languagesSupported', splitList(e.target.value))}
            className={inputClass}
            placeholder="e.g. English, Swahili"
          />
        </Field>
      </Section>

      <Section title="Stage and supporting material">
        <Field label="Current stage" hint="Determines whether the assessment emphasises design choices, monitoring, or risks at scale.">
          <div className="space-y-1.5">
            {STAGES.map((stage) => (
              <label key={stage.value} className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="stage"
                  checked={form.stage === stage.value}
                  onChange={() => set('stage', stage.value)}
                  className="mt-1"
                />
                <span>
                  <span className="font-medium text-slate-800">{stage.label}</span>
                  <span className="ml-2 text-slate-500">{stage.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </Field>

        <Field
          label="Additional detail"
          hint="Paste eligibility criteria, protocol extracts, participant information — anything the form does not capture."
        >
          <textarea
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
            rows={5}
            className={inputClass}
          />
        </Field>

        {uploadState?.enabled ? (
          <div className="rounded-md border border-slate-300 bg-slate-50 p-3">
            <p className="text-sm font-medium text-slate-800">Attach documents</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              PDF, Word, text or spreadsheet. Files are sent to{' '}
              <strong className="font-semibold">{uploadState.region}</strong> for text
              extraction. Only attach material you are permitted to share with a
              third-party provider — do not upload unpublished documents you do not
              control.
            </p>
            <label className="mt-2 flex items-start gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5"
              />
              <span>I may share these documents with this provider.</span>
            </label>

            <input
              type="file"
              accept=".pdf,.docx,.doc,.txt,.md,.csv,.xlsx"
              disabled={!consent || uploading}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void uploadFile(file)
                e.target.value = ''
              }}
              className="mt-2 block w-full text-xs text-slate-600 file:mr-3 file:rounded file:border-0 file:bg-slate-200 file:px-3 file:py-1.5 file:text-xs file:font-medium disabled:opacity-50"
            />
            {uploading ? <p className="mt-1 text-xs text-slate-500">Uploading…</p> : null}

            {documents.length > 0 ? (
              <ul className="mt-2 space-y-1">
                {documents.map((doc) => (
                  <li
                    key={doc.providerFileId}
                    className="flex items-center justify-between rounded bg-white px-2 py-1 text-xs"
                  >
                    <span className="truncate text-slate-700">{doc.filename}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setDocuments((previous) =>
                          previous.filter((d) => d.providerFileId !== doc.providerFileId),
                        )
                      }
                      className="ml-2 shrink-0 text-slate-500 hover:text-red-600"
                    >
                      remove
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : uploadState ? (
          <p className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
            Document upload is unavailable. Paste the relevant text above instead.
          </p>
        ) : null}

        <Field label="Report language" hint="The interface is bilingual; the report prose is written in one language.">
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as Language)}
            className={inputClass}
          >
            <option value="en">English</option>
            <option value="zh">中文</option>
          </select>
        </Field>
      </Section>

      {error ? (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}

      <div className="flex items-center gap-4 border-t border-slate-200 pt-6">
        <button
          type="submit"
          disabled={submitting}
          className="rounded-md bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-60"
        >
          {submitting ? 'Starting…' : 'Run assessment'}
        </button>
        <p className="text-xs text-slate-500">
          Takes 60–90 seconds. Retrieves contextual data, then assesses each equity
          parameter against it.
        </p>
      </div>
    </form>
  )
}

const inputClass =
  'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-slate-500 focus:outline-none'

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4">
      <legend className="mb-1 text-sm font-semibold uppercase tracking-wide text-slate-700">
        {title}
      </legend>
      {children}
    </fieldset>
  )
}

function Field({
  label,
  hint,
  required,
  children,
}: {
  label: string
  hint?: string
  required?: boolean
  children: React.ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">
        {label}
        {required ? <span className="ml-1 text-red-600">*</span> : null}
      </span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-slate-500">{hint}</span> : null}
    </label>
  )
}

function Check({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label: string
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-slate-700">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  )
}

function splitList(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '')
}
