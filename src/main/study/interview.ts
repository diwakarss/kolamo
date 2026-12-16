// OWNER: AI. Mock interview sessions. STUBS.
import type { InterviewConfig, InterviewSession } from '../../shared/pack'

export async function startInterview(_config: InterviewConfig): Promise<InterviewSession> {
  throw new Error('not implemented: startInterview')
}
export async function answerInterview(_sessionId: string, _answer: string, _secondsTaken: number): Promise<InterviewSession> {
  throw new Error('not implemented: answerInterview')
}
export async function skipInterviewQuestion(_sessionId: string): Promise<InterviewSession> {
  throw new Error('not implemented: skipInterviewQuestion')
}
export async function finishInterview(_sessionId: string): Promise<InterviewSession> {
  throw new Error('not implemented: finishInterview')
}
export async function listInterviews(_packId: string): Promise<InterviewSession[]> {
  return []
}
