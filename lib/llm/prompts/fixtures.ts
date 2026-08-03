import type { IntakeForm } from '@/lib/domain/run'
import type { ProjectStage } from '@/lib/domain/rubric'
import { EXAMPLES } from '@/lib/domain/examples'

/** Shared test fixtures. */

export const PROJECT_STAGES_FOR_TEST: ProjectStage[] = [
  'design',
  'pilot',
  'running',
  'scaling',
]

/**
 * Reuses the Turkana example rather than duplicating it, so a change to the
 * example cannot silently diverge from what the tests assert.
 *
 * That example is the right fixture here because it exercises every parameter:
 * rural, older and low-income participants in a setting where the retrieved
 * evidence contradicts the design's assumptions.
 */
export const SAMPLE_FORM: IntakeForm = EXAMPLES[0].form
export const SAMPLE_PASTED_TEXT: string = EXAMPLES[0].pastedText
