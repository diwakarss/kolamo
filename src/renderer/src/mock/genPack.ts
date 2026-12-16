// Mock content for the pack that is "generating".
import type { PackManifest } from '../../../shared/pack'

export const GEN_MANIFEST: PackManifest = {
  schema: 1, id: 'oncall-observability', title: 'Observability for on-call engineers', subtitle: 'Logs, metrics and traces when a pager goes off',
  description: 'Generated from your brief: read dashboards, follow a trace, and write a clear incident update.', goal: 'skill', origin: 'generated', capabilities: [], instruments: [],
  accent: '#d97706', icon: 'Activity', createdAt: '2026-12-16T08:55:00.000Z', updatedAt: '2026-12-16T08:55:00.000Z', version: 1,
  brief: { topic: 'Observability for on-call engineers', goal: 'skill', material: '', urls: ['https://opentelemetry.io/docs/concepts/observability-primer/'], level: 'some', depth: 'standard', emphasis: 'troubleshooting' },
  modules: [
    { id: 'signals', title: 'The three signals', summary: 'Logs, metrics and traces and when to reach for each.', order: 1 },
    { id: 'alerts', title: 'Alerts that mean something', summary: 'Symptom-based alerting and avoiding pager fatigue.', order: 2 },
    { id: 'incidents', title: 'Running an incident', summary: 'Roles, updates and the post-incident review.', order: 3 }
  ]
}
