/**
 * In-browser stand-in for the Spring Boot API, used only by the static demo build
 * (`VITE_DEMO=true`). It plugs in as the axios adapter, so every page talks to it
 * through the same `api` client and the same endpoints as in production.
 *
 * Data lives in localStorage, so each visitor gets a private sandbox. No request ever
 * leaves the browser and no AI model is called: analysis and rewrites are generated
 * from the fixed examples in demoData.ts, following the real engine's rule that a
 * suggestion may reword a fact but never add one.
 */
import {
  AxiosError,
  AxiosHeaders,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios'
import type {
  FeedbackResponse,
  JobCatalogSummary,
  JobResponse,
  JobSearchHistoryItem,
  ResumeEvidenceItem,
  ResumeQualityScoreResponse,
  ResumeResponse,
  ResumeStructure,
  TailorAnalysisRequirement,
  TailorAnalysisResponse,
  TailorChange,
  TailoredResumeResponse,
  V3EnhancedQuestion,
  V3EntryReview,
  V3OpportunityMap,
  V3SkillReview,
} from '../api/types'
import {
  CATALOG,
  CATALOG_CITIES,
  DEMO_EMAIL,
  DEMO_PASSWORD,
  ENTRY_TITLES,
  REJECTED_SUGGESTION,
  REWRITES,
  SAMPLE_RESUME,
  type DemoCatalogJob,
  type DemoRequirement,
} from './demoData'

export const DEMO_STORAGE_KEY = 'aijob.demo.db.v1'
const FIRST_PAGE_SIZE = 3

// ------------------------------------------------------------------ store

interface DemoUser {
  id: number
  name: string
  email: string
  password: string
  role: string
  createdAt: string
}

type DemoResume = ResumeResponse & { userId: number }
type DemoJob = JobResponse & { userId: number; catalogJobId: string | null }

interface DemoProposal {
  id: number
  userId: number
  jobId: number
  resumeId: number
  shownNodeIds: string[]
  response: TailoredResumeResponse
}

interface DemoDb {
  seq: number
  users: DemoUser[]
  sessions: Record<string, number>
  resumes: DemoResume[]
  structures: Record<string, ResumeStructure>
  evidence: (ResumeEvidenceItem & { userId: number; questionId?: string })[]
  jobs: DemoJob[]
  proposals: DemoProposal[]
  history: (JobSearchHistoryItem & { userId: number })[]
  feedback: Record<string, FeedbackResponse>
}

const now = () => new Date().toISOString()
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T

function seed(): DemoDb {
  const db: DemoDb = {
    seq: 100,
    users: [
      {
        id: 1,
        name: 'Alex Chen',
        email: DEMO_EMAIL,
        password: DEMO_PASSWORD,
        role: 'USER',
        createdAt: daysAgo(30),
      },
    ],
    sessions: {},
    resumes: [],
    structures: {},
    evidence: [],
    jobs: [],
    proposals: [],
    history: [],
    feedback: {},
  }
  const resume = newResume(db, 1, 'Alex_Chen_Resume.docx', 'UPLOAD', null)
  resume.createdAt = daysAgo(6)
  resume.updatedAt = daysAgo(6)
  const intern = CATALOG[0]
  const saved = newJob(db, 1, {
    company: intern.companyName,
    title: intern.title,
    location: intern.locationText ?? '',
    jobUrl: '',
    description: intern.descriptionText ?? '',
  }, 'CATALOG', intern.id)
  saved.createdAt = daysAgo(1)
  // Listed after the intern posting (lists are newest first), so the tailoring page
  // opens on the job that best shows the demo.
  const applied = newJob(db, 1, {
    company: CATALOG[1].companyName,
    title: CATALOG[1].title,
    location: CATALOG[1].locationText ?? '',
    jobUrl: '',
    description: CATALOG[1].descriptionText ?? '',
  }, 'CATALOG', CATALOG[1].id)
  applied.createdAt = daysAgo(5)
  applied.applied = true
  applied.appliedAt = daysAgo(3)
  applied.status = 'APPLIED'
  return db
}

let db: DemoDb = load()

function load(): DemoDb {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY)
    if (raw) {
      return JSON.parse(raw) as DemoDb
    }
  } catch {
    /* storage unavailable or corrupt: start fresh */
  }
  return seed()
}

function persist() {
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(db))
  } catch {
    /* private mode: the session still works, it just is not kept */
  }
}

/** Wipes the sandbox (and the signed-in session) back to the seeded sample data. */
export function resetDemoData() {
  try {
    localStorage.removeItem(DEMO_STORAGE_KEY)
    localStorage.removeItem('aijob.token')
    localStorage.removeItem('aijob.user')
    sessionStorage.clear()
  } catch {
    /* ignore */
  }
  db = seed()
}

const nextId = () => ++db.seq

function newResume(
  store: DemoDb,
  userId: number,
  fileName: string,
  origin: string,
  parentResumeId: number | null,
): DemoResume {
  const id = ++store.seq
  const fileType = fileName.toLowerCase().endsWith('.pdf') ? 'pdf' : 'docx'
  const resume: DemoResume = {
    id,
    userId,
    fileName,
    fileType,
    createdAt: now(),
    updatedAt: now(),
    origin,
    reviewStatus: fileType === 'pdf' && origin === 'UPLOAD' ? 'PENDING_REVIEW' : 'READY',
    parentResumeId,
    canonicalResumeId: null,
    fileAvailable: true,
    downloadUrl: `/api/v1/resumes/${id}/download`,
  }
  store.resumes.push(resume)
  const parentStructure = parentResumeId ? store.structures[String(parentResumeId)] : undefined
  store.structures[String(id)] = clone(parentStructure ?? SAMPLE_RESUME)
  return resume
}

function newJob(
  store: DemoDb,
  userId: number,
  form: { company: string; title: string; location: string; jobUrl: string; description: string },
  source: string,
  catalogJobId: string | null,
): DemoJob {
  const job: DemoJob = {
    id: ++store.seq,
    userId,
    catalogJobId,
    company: form.company,
    title: form.title,
    location: form.location,
    jobUrl: form.jobUrl,
    description: form.description,
    source,
    status: 'SAVED',
    externalJobId: catalogJobId,
    applied: false,
    appliedAt: null,
    createdAt: now(),
    updatedAt: now(),
  }
  store.jobs.push(job)
  return job
}

// ------------------------------------------------------------------ http helpers

class DemoHttpError extends Error {
  readonly status: number
  readonly body: Record<string, unknown>

  constructor(status: number, message: string, extra: Record<string, unknown> = {}) {
    super(message)
    this.status = status
    this.body = { status, error: message, message, ...extra }
  }
}

const fail = (status: number, message: string, extra?: Record<string, unknown>) =>
  new DemoHttpError(status, message, extra)

const notFound = (what: string) => fail(404, `${what} not found`)

interface Req {
  method: string
  path: string
  params: Record<string, string>
  body: unknown
  token: string | null
}

interface Reply {
  status?: number
  data?: unknown
  headers?: Record<string, string>
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function toParams(config: InternalAxiosRequestConfig, query: string): Record<string, string> {
  const out: Record<string, string> = {}
  new URLSearchParams(query).forEach((value, key) => {
    out[key] = value
  })
  for (const [key, value] of Object.entries((config.params ?? {}) as Record<string, unknown>)) {
    if (value !== undefined && value !== null && value !== '') {
      out[key] = String(value)
    }
  }
  return out
}

function parseBody(data: unknown): unknown {
  if (typeof data === 'string' && data) {
    try {
      return JSON.parse(data)
    } catch {
      return data
    }
  }
  return data
}

function tokenOf(config: InternalAxiosRequestConfig): string | null {
  const raw = AxiosHeaders.from(config.headers).get('Authorization')
  return typeof raw === 'string' && raw.startsWith('Bearer ') ? raw.slice(7) : null
}

/** Never returns 401: an unknown or stale token simply acts as the demo account. */
function userOf(req: Req): DemoUser {
  const id = req.token ? db.sessions[req.token] : undefined
  return db.users.find((user) => user.id === id) ?? db.users[0]
}

function optionalUserOf(req: Req): DemoUser | null {
  return req.token ? userOf(req) : null
}

const publicUser = (user: DemoUser) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  createdAt: user.createdAt,
})

function stripUser<T extends { userId: number }>(row: T): Omit<T, 'userId'> {
  const copy: Partial<T> = { ...row }
  delete copy.userId
  return copy as Omit<T, 'userId'>
}

function publicJob(job: DemoJob): JobResponse {
  const copy: Partial<DemoJob> = { ...job }
  delete copy.userId
  delete copy.catalogJobId
  return copy as JobResponse
}

// ------------------------------------------------------------------ lookups

function ownResume(user: DemoUser, id: string | number): DemoResume {
  const resume = db.resumes.find((item) => item.id === Number(id) && item.userId === user.id)
  if (!resume) {
    throw notFound('Resume')
  }
  return resume
}

function ownJob(user: DemoUser, id: string | number): DemoJob {
  const job = db.jobs.find((item) => item.id === Number(id) && item.userId === user.id)
  if (!job) {
    throw notFound('Job')
  }
  return job
}

function structureOf(resumeId: number): ResumeStructure {
  return db.structures[String(resumeId)] ?? clone(SAMPLE_RESUME)
}

function catalogJob(id: string): DemoCatalogJob {
  const job = CATALOG.find((item) => item.id === id)
  if (!job) {
    throw notFound('Catalog job')
  }
  return job
}

function catalogFlags(user: DemoUser | null, catalogId: string) {
  const personal = user
    ? db.jobs.find((job) => job.userId === user.id && job.catalogJobId === catalogId)
    : undefined
  return {
    saved: Boolean(personal),
    personalJobId: personal?.id ?? null,
    applied: personal?.applied ?? false,
    appliedAt: personal?.appliedAt ?? null,
  }
}

function catalogSummary(user: DemoUser | null, job: DemoCatalogJob): JobCatalogSummary {
  return {
    id: job.id,
    title: job.title,
    companyName: job.companyName,
    locationText: job.locationText,
    countryCode: job.countryCode,
    remoteType: job.remoteType,
    employmentType: job.employmentType,
    salaryMin: job.salaryMin,
    salaryMax: job.salaryMax,
    currency: job.currency,
    canonicalUrl: job.canonicalUrl,
    source: job.source,
    postedAt: job.postedAt,
    firstSeenAt: job.firstSeenAt,
    lastSeenAt: job.lastSeenAt,
    status: job.status,
    cityMatch: null,
    ...catalogFlags(user, job.id),
  }
}

function catalogDetail(user: DemoUser | null, job: DemoCatalogJob) {
  const detail: Partial<DemoCatalogJob> = { ...job, ...catalogFlags(user, job.id) }
  delete detail.requirements
  return detail
}

function saveFromCatalog(user: DemoUser, catalogId: string) {
  const job = catalogJob(catalogId)
  const existing = db.jobs.find((item) => item.userId === user.id && item.catalogJobId === catalogId)
  const personal =
    existing ??
    newJob(db, user.id, {
      company: job.companyName,
      title: job.title,
      location: job.locationText ?? '',
      jobUrl: '',
      description: job.descriptionText ?? '',
    }, 'CATALOG', job.id)
  return { jobId: personal.id, catalogJobId: catalogId, alreadySaved: Boolean(existing), job: publicJob(personal) }
}

// ------------------------------------------------------------------ resume text

interface ResumeNode {
  nodeId: string
  entryKey: string
  text: string
  kind: 'EXPERIENCE_BULLET' | 'PROJECT_BULLET'
}

function nodesOf(structure: ResumeStructure): ResumeNode[] {
  const nodes: ResumeNode[] = []
  structure.experience.forEach((entry, i) =>
    entry.bullets.forEach((text, j) =>
      nodes.push({ nodeId: `exp${i + 1}-b${j + 1}`, entryKey: `exp-${i + 1}`, text, kind: 'EXPERIENCE_BULLET' }),
    ),
  )
  structure.projects.forEach((entry, i) =>
    entry.bullets.forEach((text, j) =>
      nodes.push({ nodeId: `proj${i + 1}-b${j + 1}`, entryKey: `proj-${i + 1}`, text, kind: 'PROJECT_BULLET' }),
    ),
  )
  return nodes
}

const SAMPLE_NODE_TEXT = new Map(nodesOf(SAMPLE_RESUME).map((node) => [node.nodeId, node.text]))

const mentions = (text: string, term: string) => text.toLowerCase().includes(term.toLowerCase())

// ------------------------------------------------------------------ analysis

const KNOWN_TERMS = [
  'TypeScript', 'JavaScript', 'React', 'Next.js', 'Node.js', 'Java', 'Spring Boot', 'Python',
  'SQL', 'MySQL', 'PostgreSQL', 'Supabase', 'REST API', 'Docker', 'AWS', 'Git', 'tests',
]

function requirementsFor(job: DemoJob): DemoRequirement[] {
  if (job.catalogJobId) {
    const fromCatalog = CATALOG.find((item) => item.id === job.catalogJobId)
    if (fromCatalog) {
      return fromCatalog.requirements
    }
  }
  const found = KNOWN_TERMS.filter((term) => mentions(`${job.title} ${job.description}`, term))
  if (found.length === 0) {
    return [
      { id: 'r1', category: 'SOFT_SKILL', priority: 'MUST_HAVE', requirement: 'Clear communication with the team', exactTerms: ['members', 'staff'] },
    ]
  }
  return found.slice(0, 7).map((term, index) => ({
    id: `r${index + 1}`,
    category: 'HARD_SKILL',
    priority: index < 4 ? 'MUST_HAVE' : 'PREFERRED',
    requirement: `Experience with ${term}`,
    exactTerms: [term],
  }))
}

function analyse(resumeId: number, job: DemoJob): TailorAnalysisResponse {
  const structure = structureOf(resumeId)
  const nodes = nodesOf(structure)
  const skillsText = structure.skills.map((skill) => skill.name).join(', ')
  const reqs = requirementsFor(job)

  const requirements: TailorAnalysisRequirement[] = reqs.map((item) => {
    const hits = nodes.filter((node) => item.exactTerms.some((term) => mentions(node.text, term)))
    const inSkills = item.exactTerms.some((term) => mentions(skillsText, term))
    const status = hits.length > 0 ? 'SUPPORTED' : inSkills ? 'PARTIALLY_SUPPORTED' : 'MISSING_EVIDENCE'
    return {
      id: item.id,
      category: item.category,
      priority: item.priority,
      requirement: item.requirement,
      exactTerms: item.exactTerms,
      status,
      evidenceKind: hits[0]?.kind ?? (inSkills ? 'SKILLS_ONLY' : null),
      evidenceAvailability: status === 'MISSING_EVIDENCE' ? 'NONE' : 'IN_RESUME',
      evidenceNodeIds: hits.slice(0, 2).map((node) => node.nodeId),
      evidenceQuotes: hits.slice(0, 2).map((node) => node.text),
      coverageReason:
        status === 'SUPPORTED'
          ? 'A bullet in the resume shows this directly.'
          : status === 'PARTIALLY_SUPPORTED'
            ? 'Listed under skills, but no bullet shows it in use.'
            : 'Nothing in the resume shows this. It will not be added for you.',
    }
  })

  const credit = (status: string) => (status === 'SUPPORTED' ? 1 : status === 'PARTIALLY_SUPPORTED' ? 0.5 : 0)
  const weight = (priority: string) => (priority === 'MUST_HAVE' ? 2 : 1)
  const ratio = (rows: TailorAnalysisRequirement[]) => {
    const total = rows.reduce((sum, row) => sum + weight(row.priority), 0)
    return total === 0 ? null : Math.round((100 * rows.reduce((sum, row) => sum + weight(row.priority) * credit(row.status), 0)) / total)
  }
  const overallScore = ratio(requirements) ?? 0
  const must = requirements.filter((row) => row.priority === 'MUST_HAVE')
  const preferred = requirements.filter((row) => row.priority !== 'MUST_HAVE')
  const count = (rows: TailorAnalysisRequirement[], status: string) => rows.filter((row) => row.status === status).length
  const resumeText = [structure.summary ?? '', skillsText, ...nodes.map((node) => node.text)].join(' ')
  const allTerms = reqs.flatMap((row) => row.exactTerms)

  return {
    resumeId,
    jobId: job.id,
    overallScore,
    scoreBand: overallScore >= 75 ? 'STRONG' : overallScore >= 55 ? 'MODERATE' : overallScore >= 35 ? 'WEAK' : 'POOR',
    dimensions: {
      hardSkills: ratio(requirements.filter((row) => row.category === 'HARD_SKILL')),
      responsibilities: ratio(requirements.filter((row) => row.category === 'RESPONSIBILITY')),
      qualifications: ratio(requirements.filter((row) => row.category === 'QUALIFICATION')),
      evidenceStrength: requirements.length
        ? Math.round((100 * count(requirements, 'SUPPORTED')) / requirements.length)
        : null,
      atsSearchability: allTerms.length
        ? Math.round((100 * allTerms.filter((term) => mentions(resumeText, term)).length) / allTerms.length)
        : null,
    },
    scoreExplanation: {
      strengths: requirements.filter((row) => row.status === 'SUPPORTED').slice(0, 3).map((row) => row.requirement),
      gaps: requirements.filter((row) => row.status !== 'SUPPORTED').slice(0, 3).map((row) => row.requirement),
      nextActions: [
        'Generate suggestions to reword bullets that already show the posting\'s requirements.',
        'If you have real experience with a missing requirement, add it to your resume yourself first.',
      ],
    },
    requirements,
    summary: {
      supportedMustHaveCount: count(must, 'SUPPORTED'),
      partiallySupportedMustHaveCount: count(must, 'PARTIALLY_SUPPORTED'),
      missingMustHaveCount: count(must, 'MISSING_EVIDENCE'),
      totalMustHaveCount: must.length,
      supportedPreferredCount: count(preferred, 'SUPPORTED'),
      partiallySupportedPreferredCount: count(preferred, 'PARTIALLY_SUPPORTED'),
      missingPreferredCount: count(preferred, 'MISSING_EVIDENCE'),
      totalPreferredCount: preferred.length,
      missingEvidenceCount: count(requirements, 'MISSING_EVIDENCE'),
    },
    evidenceQuestions: [],
    requirementsFixed: true,
    profileUpdatedAt: job.updatedAt,
  }
}

// ------------------------------------------------------------------ quick tailoring

function availableRewrites(resumeId: number) {
  const current = new Map(nodesOf(structureOf(resumeId)).map((node) => [node.nodeId, node.text]))
  // A rewrite is only offered while the bullet still reads exactly as written: if the
  // user edited it, the prepared suggestion no longer matches the facts in front of it.
  return REWRITES.filter((item) => current.get(item.nodeId) === SAMPLE_NODE_TEXT.get(item.nodeId))
}

function toChange(item: (typeof REWRITES)[number]): TailorChange {
  const originalText = SAMPLE_NODE_TEXT.get(item.nodeId) ?? ''
  return {
    nodeId: item.nodeId,
    originalText,
    newText: item.newText,
    reason: item.reason,
    reasonZh: item.reasonZh,
    upliftType: item.upliftType,
    improvementSummaryEn: item.reason,
    improvementSummaryZh: item.reasonZh,
    evidenceType: 'VERIFIED',
    evidenceNodeIds: [item.nodeId],
    evidenceQuote: originalText,
    requiresConfirmation: true,
    applied: false,
  }
}

function proposalPage(proposal: DemoProposal, resumeId: number): TailoredResumeResponse {
  const rewrites = availableRewrites(resumeId)
  const shown = rewrites.filter((item) => proposal.shownNodeIds.includes(item.nodeId))
  const nodes = nodesOf(structureOf(resumeId))
  const eligible = nodes.map((node) => node.nodeId)
  const rewriteIds = new Set(rewrites.map((item) => item.nodeId))
  const hasMore = shown.length < rewrites.length
  const explored = hasMore
    ? eligible.slice(0, Math.ceil(eligible.length / 2))
    : eligible
  return {
    ...proposal.response,
    changes: shown.map(toChange),
    unchanged: shown.length === 0,
    hasSuggestions: shown.length > 0,
    hasMoreSuggestions: hasMore,
    exploredNodeIds: explored,
    eligibleNodeIds: eligible,
    remainingNodeIds: eligible.filter((id) => !explored.includes(id)),
    noChangeNodeIds: explored.filter((id) => !rewriteIds.has(id)),
    coverageStatus: hasMore ? 'RUNNING' : 'COMPLETE',
  }
}

/** PDF uploads are tailored through a DOCX copy, as in the real app. */
function tailorableResume(user: DemoUser, resumeId: number): DemoResume {
  const resume = ownResume(user, resumeId)
  if (resume.fileType !== 'pdf') {
    return resume
  }
  return canonicalize(user, resume)
}

function canonicalize(user: DemoUser, resume: DemoResume): DemoResume {
  const existing = db.resumes.find((item) => item.parentResumeId === resume.id && item.origin === 'TEMPLATE')
  if (existing) {
    return existing
  }
  const child = newResume(db, user.id, resume.fileName.replace(/\.pdf$/i, '.canonical.docx'), 'TEMPLATE', resume.id)
  resume.canonicalResumeId = child.id
  resume.reviewStatus = 'READY'
  return child
}

function startProposal(
  user: DemoUser,
  job: DemoJob,
  resumeId: number,
  productMode: 'BASIC' | 'ENHANCED',
): DemoProposal {
  const proposal: DemoProposal = {
    id: nextId(),
    userId: user.id,
    jobId: job.id,
    resumeId,
    shownNodeIds: [],
    response: {
      resumeId,
      jobId: job.id,
      mode: 'CONSERVATIVE',
      engineVersion: 'V3',
      productMode,
      proposalId: 0,
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      changes: [],
      unchanged: false,
      appliedChangeCount: 0,
      rejectedChangeCount: 1,
      rejectedChanges: [REJECTED_SUGGESTION],
    },
  }
  proposal.response.proposalId = proposal.id
  db.proposals.push(proposal)
  return proposal
}

function ownProposal(user: DemoUser, jobId: string, proposalId: string): DemoProposal {
  const proposal = db.proposals.find(
    (item) => item.id === Number(proposalId) && item.jobId === Number(jobId) && item.userId === user.id,
  )
  if (!proposal) {
    throw notFound('Tailor proposal')
  }
  return proposal
}

function fileBase(job: DemoJob) {
  return `Alex_Chen_${job.company.replace(/[^A-Za-z0-9]+/g, '_')}`.replace(/_+$/, '')
}

function finishProposal(user: DemoUser, proposal: DemoProposal, appliedCount: number) {
  const job = ownJob(user, proposal.jobId)
  const base = fileBase(job)
  const generated = newResume(db, user.id, `${base}.docx`, 'GENERATED', proposal.resumeId)
  generated.downloadUrl = `/api/v1/resumes/${generated.id}/download`
  proposal.response = {
    ...proposal.response,
    status: 'CONFIRMED',
    generatedFileName: `${base}.docx`,
    downloadUrl: `/api/v1/jobs/${job.id}/tailored/${base}.docx`,
    pdfDownloadUrl: `/api/v1/jobs/${job.id}/tailored/${base}.pdf`,
    pdfExportStatus: 'SUCCESS',
    appliedChangeCount: appliedCount,
    unchanged: appliedCount === 0,
    expiresAt: null,
  }
}

// ------------------------------------------------------------------ enhanced (evidence questions)

const QUESTIONS = (job: DemoJob): V3EnhancedQuestion[] => {
  const reqs = requirementsFor(job)
  const apiReq = reqs.find((row) => row.exactTerms.some((term) => /api/i.test(term))) ?? reqs[0]
  const peopleReq = reqs.find((row) => row.category === 'SOFT_SKILL' || row.exactTerms.includes('staff')) ?? reqs[reqs.length - 1]
  return [
    {
      id: 'q-api',
      canonicalEntryKey: 'proj-1',
      entryTitle: ENTRY_TITLES['proj-1'],
      topic: 'Working with APIs',
      promptEn:
        'In the Online Marketplace project, did you connect to any third-party API or service (for example payments, email or maps)? If so, what did it do?',
      promptZh: '在 Online Marketplace 项目里，你有没有接入过第三方 API 或服务（比如支付、邮件、地图）？如果有，它做了什么？',
      skipAllowed: true,
      requirementId: apiReq?.id,
      requirementText: apiReq?.requirement,
      allowedEntryKeys: ['proj-1', 'proj-2'],
    },
    {
      id: 'q-people',
      canonicalEntryKey: 'exp-1',
      entryTitle: ENTRY_TITLES['exp-1'],
      topic: 'Building tools for staff',
      promptEn:
        'At the recreation centre, who used the reminder script you built, and did it change anything for them (for example fewer missed sessions or less manual work)?',
      promptZh: '在康乐中心时，谁在用你写的提醒脚本？它有没有带来变化（比如缺席变少、手工工作减少）？',
      skipAllowed: true,
      requirementId: peopleReq?.id,
      requirementText: peopleReq?.requirement,
      allowedEntryKeys: ['exp-1'],
    },
  ]
}

function opportunity(user: DemoUser, job: DemoJob, resumeId: number, skipped: string[]): V3OpportunityMap {
  const analysis = analyse(resumeId, job)
  const answered = new Set(
    db.evidence.filter((item) => item.userId === user.id && item.resumeId === resumeId).map((item) => item.questionId),
  )
  const supported = analysis.requirements.filter((row) => row.status === 'SUPPORTED')
  const partial = analysis.requirements.filter((row) => row.status === 'PARTIALLY_SUPPORTED')
  const missing = analysis.requirements.filter((row) => row.status === 'MISSING_EVIDENCE')
  const forEntry = (rows: TailorAnalysisRequirement[], key: string) =>
    rows.filter((row) => row.evidenceNodeIds.some((id) => id.startsWith(key.replace('-', '')))).map((row) => row.requirement)
  return {
    entries: [
      {
        canonicalEntryKey: 'proj-1',
        entryTitle: ENTRY_TITLES['proj-1'],
        entryType: 'PROJECT',
        priority: 'HIGH',
        coveredRequirements: forEntry(supported, 'proj-1'),
        partiallyCoveredRequirements: partial.map((row) => row.requirement),
        canStrengthenWithExistingFacts: ['Name the REST API and the React pages together, since the posting asks for both.'],
        missingFactsThatCanBeConfirmed: ['Whether the project used any third-party API'],
        cannotInvent: missing.map((row) => row.requirement),
      },
      {
        canonicalEntryKey: 'exp-1',
        entryTitle: ENTRY_TITLES['exp-1'],
        entryType: 'EXPERIENCE',
        priority: 'HIGH',
        coveredRequirements: forEntry(supported, 'exp-1'),
        partiallyCoveredRequirements: [],
        canStrengthenWithExistingFacts: ['Make the reminder script read as a tool built for staff and families.'],
        missingFactsThatCanBeConfirmed: ['Who used the script and what it changed'],
        cannotInvent: [],
      },
      {
        canonicalEntryKey: 'proj-2',
        entryTitle: ENTRY_TITLES['proj-2'],
        entryType: 'PROJECT',
        priority: 'MEDIUM',
        coveredRequirements: forEntry(supported, 'proj-2'),
        partiallyCoveredRequirements: [],
        canStrengthenWithExistingFacts: ['Connect the MySQL data to the React front end in one sentence.'],
        missingFactsThatCanBeConfirmed: [],
        cannotInvent: [],
      },
    ],
    questions: QUESTIONS(job).filter((question) => !answered.has(question.id)),
    skippedQuestionIds: skipped,
    writerCalls: 0,
    openaiCalls: 1,
    wroteJobOrResume: false,
  }
}

function sentence(text: string) {
  const trimmed = text.trim().replace(/\s+/g, ' ')
  if (!trimmed) {
    return ''
  }
  const capitalised = trimmed.charAt(0).toUpperCase() + trimmed.slice(1)
  return /[.!?]$/.test(capitalised) ? capitalised : `${capitalised}.`
}

function enhancedProposal(user: DemoUser, job: DemoJob, resumeId: number): DemoProposal {
  const proposal = startProposal(user, job, resumeId, 'ENHANCED')
  const structure = structureOf(resumeId)
  const nodes = nodesOf(structure)
  const rewrites = new Map(availableRewrites(resumeId).map((item) => [item.nodeId, item.newText]))
  const evidence = db.evidence.filter(
    (item) => item.userId === user.id && item.resumeId === resumeId && item.answerStatus === 'CONFIRMED_USED',
  )

  const reviews: V3EntryReview[] = (['exp-1', 'proj-1', 'proj-2'] as const).map((key) => {
    const own = nodes.filter((node) => node.entryKey === key)
    const used = evidence.filter((item) => item.entryKey === key && item.action.trim())
    const proposed = own.map((node) => ({ nodeId: node.nodeId, text: rewrites.get(node.nodeId) ?? node.text }))
    used.forEach((item, index) => proposed.push({ nodeId: `${key}-new${index + 1}`, text: sentence(item.action) }))
    return {
      canonicalEntryKey: key,
      entryTitle: ENTRY_TITLES[key],
      originalNodes: own.map((node) => ({ nodeId: node.nodeId, text: node.text })),
      proposedNodes: proposed,
      whyBetter: used.length
        ? 'Adds the detail you confirmed in your own words, and rewords the existing bullets toward the posting. Nothing else is added.'
        : 'Rewords the existing bullets toward the posting without adding any new fact.',
      whyBetterZh: used.length
        ? '加入你亲自确认的细节，并把原有要点改写得更贴近职位要求，不添加任何其他内容。'
        : '把原有要点改写得更贴近职位要求，不添加任何新事实。',
      suggestionType: used.length ? 'EVIDENCE' : 'JD_TARGETED',
      usedEvidenceItemIds: used.map((item) => item.id),
    }
  }).filter((review) =>
    review.proposedNodes.some((node, index) => node.text !== review.originalNodes[index]?.text),
  )

  const skills = structure.skills.map((skill) => skill.name)
  const wanted = requirementsFor(job).flatMap((row) => row.exactTerms)
  // "REST APIs" matches the term "REST API", but "Java" must not match "JavaScript".
  const first = skills.filter((skill) => wanted.some((term) => mentions(skill, term)))
  const reordered = [...first, ...skills.filter((skill) => !first.includes(skill))]
  const skillReviews: V3SkillReview[] =
    first.length > 0 && reordered.join(', ') !== skills.join(', ')
      ? [
          {
            skillReviewId: 'skills-1',
            originalSkills: skills.join(', '),
            proposedSkills: reordered.join(', '),
            addedSkills: [],
            evidenceItemIds: [],
            whyBetter: 'Puts the skills this posting asks for first. No skill is added.',
            admitted: true,
            originalNodes: [{ nodeId: 'skills', text: skills.join(', ') }],
            proposedNodes: [{ nodeId: 'skills', text: reordered.join(', ') }],
          },
        ]
      : []

  proposal.response = {
    ...proposal.response,
    rejectedChangeCount: 0,
    rejectedChanges: [],
    entryReviews: reviews,
    skillReviews,
    rewrittenEntryCount: reviews.length,
    unchangedEntryCount: 3 - reviews.length,
    evidenceItemIds: evidence.map((item) => item.id),
    evidenceUsage: db.evidence
      .filter((item) => item.userId === user.id && item.resumeId === resumeId)
      .map((item) => ({
        evidenceItemId: item.id,
        canonicalEntryKey: item.entryKey,
        topicKey: item.topicKey,
        usageStatus: item.answerStatus === 'CONFIRMED_USED' ? 'USED_IN_ENTRY' : 'SAVED_NOT_USED',
        reasonCode: item.answerStatus === 'CONFIRMED_USED' ? undefined : 'CONFIRMED_FACT_NOT_USED',
        usedInEntryKeys: item.answerStatus === 'CONFIRMED_USED' ? [item.entryKey] : [],
      })),
  }
  return proposal
}

// ------------------------------------------------------------------ misc builders

function qualityScore(resumeId: number): ResumeQualityScoreResponse {
  const structure = structureOf(resumeId)
  const bullets = nodesOf(structure)
  const withNumbers = bullets.filter((node) => /\d/.test(node.text)).length
  const hasContact = Boolean(structure.contact.email || structure.contact.phone)
  const sections = [hasContact, structure.experience.length > 0 || structure.projects.length > 0, structure.education.length > 0, structure.skills.length > 0]
  const categories = [
    { code: 'STRUCTURE', score: 5 * sections.filter(Boolean).length, maxScore: 20 },
    { code: 'EXPERIENCE', score: Math.min(30, bullets.length * 3), maxScore: 30 },
    { code: 'ACHIEVEMENTS', score: Math.min(20, withNumbers * 5), maxScore: 20 },
    { code: 'SKILLS', score: Math.min(15, structure.skills.length * 2), maxScore: 15 },
    { code: 'READABILITY', score: bullets.every((node) => node.text.length < 140) ? 13 : 9, maxScore: 15 },
  ]
  const score = categories.reduce((sum, row) => sum + row.score, 0)
  const suggestions: string[] = []
  if (withNumbers < 3) suggestions.push('QUANTIFY_ACHIEVEMENTS')
  if (bullets.length < 8) suggestions.push('ADD_MORE_DESCRIPTIVE_DETAIL')
  if (structure.skills.length < 8) suggestions.push('EXPAND_SKILLS_LIST')
  suggestions.push('USE_CONSISTENT_DATE_FORMAT')
  return {
    scorable: true,
    reasonCode: null,
    score,
    level: score >= 85 ? 'EXCELLENT' : score >= 65 ? 'GOOD' : score >= 45 ? 'NEEDS_WORK' : 'WEAK',
    rubricVersion: '1',
    categories,
    strengths: [
      ...(sections.every(Boolean) ? ['STRUCTURE_COMPLETE'] : []),
      ...(structure.skills.length >= 6 ? ['FOCUSED_SKILLS_LIST'] : []),
    ],
    suggestions,
  }
}

function applicationStats(user: DemoUser, days: number) {
  const applied = db.jobs.filter((job) => job.userId === user.id && job.applied && job.appliedAt)
  const dayKey = (iso: string) => iso.slice(0, 10)
  const daily = Array.from({ length: days }, (_, index) => {
    const date = dayKey(daysAgo(days - 1 - index))
    return { date, count: applied.filter((job) => dayKey(job.appliedAt as string) === date).length }
  })
  const within = (n: number) => applied.filter((job) => Date.now() - Date.parse(job.appliedAt as string) < n * 86_400_000).length
  return {
    todayCount: daily[daily.length - 1]?.count ?? 0,
    last7DaysCount: within(7),
    last30DaysCount: within(30),
    daily,
    totalApplied: applied.length,
  }
}

async function sampleFile(name: 'resume' | 'tailored', type: 'docx' | 'pdf', downloadName: string): Promise<Reply> {
  const response = await fetch(`${import.meta.env.BASE_URL}demo/sample-${name}.${type}`)
  if (!response.ok) {
    throw notFound('File')
  }
  return {
    data: await response.blob(),
    headers: {
      'content-type': type === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'content-disposition': `attachment; filename="${downloadName}"`,
    },
  }
}

// ------------------------------------------------------------------ routes

type Handler = (req: Req, match: RegExpMatchArray) => Reply | Promise<Reply>

const AI_DELAY_MS = 1600

const routes: [string, RegExp, Handler][] = [
  // --- auth and account
  ['post', /^\/auth\/login$/, (req) => {
    const body = req.body as { email?: string; password?: string }
    const user = db.users.find((item) => item.email.toLowerCase() === (body.email ?? '').trim().toLowerCase())
    if (!user || user.password !== body.password) {
      throw fail(401, 'Invalid email or password')
    }
    const token = `demo-${user.id}-${Math.random().toString(36).slice(2)}`
    db.sessions[token] = user.id
    return { data: { token, userId: user.id, name: user.name, email: user.email, role: user.role } }
  }],
  ['post', /^\/auth\/register$/, (req) => {
    const body = req.body as { name?: string; email?: string; password?: string }
    const email = (body.email ?? '').trim()
    if (db.users.some((item) => item.email.toLowerCase() === email.toLowerCase())) {
      throw fail(409, 'Email already registered')
    }
    const user: DemoUser = { id: nextId(), name: (body.name ?? '').trim(), email, password: body.password ?? '', role: 'USER', createdAt: now() }
    db.users.push(user)
    const sample = newResume(db, user.id, 'Sample_Resume.docx', 'UPLOAD', null)
    db.structures[String(sample.id)] = clone(SAMPLE_RESUME)
    return { status: 201, data: publicUser(user) }
  }],
  ['get', /^\/users\/me$/, (req) => ({ data: publicUser(userOf(req)) })],
  ['put', /^\/users\/me\/name$/, (req) => {
    const user = userOf(req)
    user.name = String((req.body as { name?: string }).name ?? '').trim() || user.name
    return { data: publicUser(user) }
  }],
  ['put', /^\/users\/me\/email$/, (req) => {
    const user = userOf(req)
    const body = req.body as { currentPassword?: string; newEmail?: string }
    if (body.currentPassword !== user.password) {
      throw fail(400, 'Current password is incorrect')
    }
    user.email = (body.newEmail ?? user.email).trim()
    const token = `demo-${user.id}-${Math.random().toString(36).slice(2)}`
    db.sessions[token] = user.id
    return { data: { token, user: publicUser(user) } }
  }],
  ['put', /^\/users\/me\/password$/, (req) => {
    const user = userOf(req)
    const body = req.body as { currentPassword?: string; newPassword?: string }
    if (body.currentPassword !== user.password) {
      throw fail(400, 'Current password is incorrect')
    }
    user.password = body.newPassword ?? user.password
    return { status: 204 }
  }],

  // --- resumes
  ['get', /^\/resumes$/, (req) => {
    const user = userOf(req)
    const includeDerived = req.params.includeDerived === 'true'
    const rows = db.resumes
      .filter((item) => item.userId === user.id)
      .filter((item) => includeDerived || item.origin !== 'TEMPLATE')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    return { data: rows.map(stripUser) }
  }],
  ['post', /^\/resumes$/, async (req) => {
    const user = userOf(req)
    const file = req.body instanceof FormData ? req.body.get('file') : null
    const name = file instanceof File ? file.name : 'Resume.docx'
    if (!/\.(pdf|docx)$/i.test(name)) {
      throw fail(400, 'Only PDF and DOCX files are supported')
    }
    await sleep(900)
    return { status: 201, data: stripUser(newResume(db, user.id, name, 'UPLOAD', null)) }
  }],
  ['delete', /^\/resumes\/(\d+)$/, (req, m) => {
    const resume = ownResume(userOf(req), m[1])
    db.resumes = db.resumes.filter((item) => item.id !== resume.id)
    return { status: 204 }
  }],
  ['delete', /^\/resumes\/(\d+)\/family$/, (req, m) => {
    const resume = ownResume(userOf(req), m[1])
    db.resumes = db.resumes.filter((item) => item.id !== resume.id && item.parentResumeId !== resume.id)
    return { status: 204 }
  }],
  ['get', /^\/resumes\/(\d+)\/structure$/, (req, m) => {
    const resume = ownResume(userOf(req), m[1])
    return { data: { ...structureOf(resume.id), resumeId: resume.id, reviewStatus: resume.reviewStatus } }
  }],
  ['put', /^\/resumes\/(\d+)\/structure$/, (req, m) => {
    const resume = ownResume(userOf(req), m[1])
    db.structures[String(resume.id)] = clone(req.body as ResumeStructure)
    resume.reviewStatus = 'READY'
    resume.updatedAt = now()
    return { data: { ...structureOf(resume.id), resumeId: resume.id, reviewStatus: resume.reviewStatus } }
  }],
  ['post', /^\/resumes\/(\d+)\/canonicalize$/, (req, m) => {
    const user = userOf(req)
    return { data: stripUser(canonicalize(user, ownResume(user, m[1]))) }
  }],
  ['get', /^\/resumes\/(\d+)\/quality-score$/, (req, m) => ({ data: qualityScore(ownResume(userOf(req), m[1]).id) })],
  ['get', /^\/resumes\/(\d+)\/download$/, (req, m) => {
    const resume = ownResume(userOf(req), m[1])
    return resume.origin === 'GENERATED'
      ? sampleFile('tailored', 'docx', resume.fileName)
      : sampleFile('resume', resume.fileType === 'pdf' ? 'pdf' : 'docx', resume.fileName)
  }],
  ['get', /^\/resumes\/(\d+)\/evidence$/, (req, m) => {
    const user = userOf(req)
    const resume = ownResume(user, m[1])
    return { data: db.evidence.filter((item) => item.userId === user.id && item.resumeId === resume.id).map(stripUser) }
  }],
  ['post', /^\/resumes\/(\d+)\/evidence$/, (req, m) => {
    const user = userOf(req)
    const resume = ownResume(user, m[1])
    const body = req.body as Record<string, unknown>
    const item = saveEvidence(user, resume.id, {
      topic: String(body.topic ?? ''),
      category: String(body.category ?? 'SKILL'),
      answerStatus: String(body.answerStatus ?? 'CONFIRMED_USED'),
      entryKey: String(body.entryKey ?? ''),
      relatedNodeIds: (body.relatedNodeIds as string[]) ?? [],
      context: String(body.context ?? ''),
      action: String(body.action ?? ''),
      result: String(body.result ?? ''),
      metric: String(body.metric ?? ''),
    })
    return { status: 201, data: stripUser(item) }
  }],
  ['delete', /^\/resumes\/(\d+)\/evidence\/(\d+)$/, (req, m) => {
    const user = userOf(req)
    db.evidence = db.evidence.filter((item) => !(item.userId === user.id && item.id === Number(m[2])))
    return { status: 204 }
  }],

  // --- personal jobs
  ['get', /^\/jobs$/, (req) => {
    const user = userOf(req)
    return { data: db.jobs.filter((job) => job.userId === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(publicJob) }
  }],
  ['post', /^\/jobs$/, (req) => {
    const body = req.body as { company: string; title: string; location: string; jobUrl: string; description: string }
    return { status: 201, data: publicJob(newJob(db, userOf(req).id, body, 'MANUAL', null)) }
  }],
  ['get', /^\/jobs\/application-stats$/, (req) => ({ data: applicationStats(userOf(req), Number(req.params.days) || 7) })],
  ['delete', /^\/jobs\/bulk$/, (req) => {
    const user = userOf(req)
    const ids = new Set(((req.body as { jobIds?: number[] })?.jobIds ?? []).map(Number))
    const before = db.jobs.length
    db.jobs = db.jobs.filter((job) => !(job.userId === user.id && ids.has(job.id)))
    return { data: { deletedCount: before - db.jobs.length } }
  }],
  ['put', /^\/jobs\/(\d+)$/, (req, m) => {
    const job = ownJob(userOf(req), m[1])
    Object.assign(job, req.body as object, { updatedAt: now() })
    return { data: publicJob(job) }
  }],
  ['delete', /^\/jobs\/(\d+)$/, (req, m) => {
    const job = ownJob(userOf(req), m[1])
    db.jobs = db.jobs.filter((item) => item.id !== job.id)
    return { status: 204 }
  }],
  ['post', /^\/jobs\/(\d+)\/applied$/, (req, m) => {
    const job = ownJob(userOf(req), m[1])
    job.applied = true
    job.appliedAt = job.appliedAt ?? now()
    job.status = 'APPLIED'
    return { data: publicJob(job) }
  }],
  ['delete', /^\/jobs\/(\d+)\/applied$/, (req, m) => {
    const job = ownJob(userOf(req), m[1])
    job.applied = false
    job.appliedAt = null
    job.status = 'SAVED'
    return { data: publicJob(job) }
  }],

  // --- job catalog (public browse)
  ['get', /^\/job-catalog\/search$/, (req) => {
    const user = optionalUserOf(req)
    const q = (req.params.q ?? '').trim().toLowerCase()
    const city = (req.params.city ?? '').split(',')[0].trim().toLowerCase()
    const page = Math.max(1, Number(req.params.page) || 1)
    const size = Math.max(1, Number(req.params.size) || 20)
    let rows = CATALOG.filter((job) =>
      (!q || q.split(/\s+/).every((word) => `${job.title} ${job.companyName} ${job.descriptionText}`.toLowerCase().includes(word)))
      && (!city || (job.city ?? '').toLowerCase() === city)
      && (!req.params.remoteType || job.remoteType === req.params.remoteType)
      && (!req.params.employmentType || job.employmentType === req.params.employmentType)
      && (!req.params.postedWithinDays || Date.now() - Date.parse(job.postedAt ?? '') <= Number(req.params.postedWithinDays) * 86_400_000),
    )
    rows = [...rows].sort((a, b) => (b.postedAt ?? '').localeCompare(a.postedAt ?? ''))
    const totalPages = Math.max(1, Math.ceil(rows.length / size))
    return {
      data: {
        page,
        size,
        totalCount: rows.length,
        totalPages,
        hasMore: page < totalPages,
        results: rows.slice((page - 1) * size, page * size).map((job) => catalogSummary(user, job)),
      },
    }
  }],
  ['get', /^\/job-catalog\/cities$/, (req) => {
    const q = (req.params.q ?? '').trim().toLowerCase()
    return { data: CATALOG_CITIES.filter((item) => !q || item.value.toLowerCase().startsWith(q)) }
  }],
  ['get', /^\/job-catalog\/([^/]+)$/, (req, m) => ({ data: catalogDetail(optionalUserOf(req), catalogJob(decodeURIComponent(m[1]))) })],
  ['post', /^\/job-catalog\/([^/]+)\/save$/, (req, m) => ({ data: saveFromCatalog(userOf(req), decodeURIComponent(m[1])) })],
  ['post', /^\/job-catalog\/([^/]+)\/applied$/, (req, m) => {
    const user = userOf(req)
    const saved = saveFromCatalog(user, decodeURIComponent(m[1]))
    const job = ownJob(user, saved.jobId)
    job.applied = true
    job.appliedAt = job.appliedAt ?? now()
    job.status = 'APPLIED'
    return { data: { ...saved, job: publicJob(job) } }
  }],
  ['delete', /^\/job-catalog\/([^/]+)\/applied$/, (req, m) => {
    const user = userOf(req)
    const saved = saveFromCatalog(user, decodeURIComponent(m[1]))
    const job = ownJob(user, saved.jobId)
    job.applied = false
    job.appliedAt = null
    job.status = 'SAVED'
    return { data: { ...saved, job: publicJob(job) } }
  }],

  // --- tailoring
  ['post', /^\/jobs\/(\d+)\/tailor-analysis(\/profile\/refresh)?$/, async (req, m) => {
    const user = userOf(req)
    const job = ownJob(user, m[1])
    const resume = ownResume(user, req.params.resumeId)
    await sleep(AI_DELAY_MS)
    return { data: analyse(resume.id, job) }
  }],
  // Quick Optimize: applies every safe rewrite straight away and returns the files.
  ['post', /^\/jobs\/(\d+)\/tailor$/, async (req, m) => {
    const user = userOf(req)
    const job = ownJob(user, m[1])
    const resume = tailorableResume(user, Number(req.params.resumeId))
    await sleep(AI_DELAY_MS * 1.5)
    const proposal = startProposal(user, job, resume.id, 'BASIC')
    const changes = availableRewrites(resume.id).map((item) => ({ ...toChange(item), applied: true, requiresConfirmation: false }))
    finishProposal(user, proposal, changes.length)
    const response: TailoredResumeResponse = { ...proposal.response, status: 'APPLIED', changes, proposalId: null }
    proposal.response = response
    return { data: response }
  }],
  ['post', /^\/jobs\/(\d+)\/tailor-proposals$/, async (req, m) => {
    const user = userOf(req)
    const job = ownJob(user, m[1])
    const resume = ownResume(user, req.params.resumeId)
    await sleep(AI_DELAY_MS)
    if (req.params.productMode === 'ENHANCED') {
      return { data: enhancedProposal(user, job, resume.id).response }
    }
    const proposal = startProposal(user, job, resume.id, 'BASIC')
    proposal.shownNodeIds = availableRewrites(resume.id).slice(0, FIRST_PAGE_SIZE).map((item) => item.nodeId)
    proposal.response = proposalPage(proposal, resume.id)
    return { data: proposal.response }
  }],
  ['get', /^\/jobs\/(\d+)\/tailor-proposals\/(\d+)$/, (req, m) => ({ data: ownProposal(userOf(req), m[1], m[2]).response })],
  ['post', /^\/jobs\/(\d+)\/tailor-proposals\/(\d+)\/continue$/, async (req, m) => {
    const proposal = ownProposal(userOf(req), m[1], m[2])
    await sleep(AI_DELAY_MS)
    const before = proposal.shownNodeIds.length
    proposal.shownNodeIds = availableRewrites(proposal.resumeId).map((item) => item.nodeId)
    proposal.response = { ...proposalPage(proposal, proposal.resumeId), addedSuggestionCount: proposal.shownNodeIds.length - before }
    return { data: proposal.response }
  }],
  ['post', /^\/jobs\/(\d+)\/tailor-proposals\/(\d+)\/confirm$/, async (req, m) => {
    const user = userOf(req)
    const proposal = ownProposal(user, m[1], m[2])
    if (proposal.response.status !== 'PENDING') {
      throw fail(409, 'Tailor proposal is no longer pending')
    }
    const body = (req.body ?? {}) as {
      selectedNodeIds?: string[]
      editedChanges?: { nodeId: string; newText: string }[]
      selectedEntryKeys?: string[]
      selectedSkillReviewIds?: string[]
    }
    await sleep(1200)
    if (proposal.response.productMode === 'ENHANCED') {
      const entries = body.selectedEntryKeys ?? []
      const skills = body.selectedSkillReviewIds ?? []
      finishProposal(user, proposal, entries.length + skills.length)
      return { data: proposal.response }
    }
    const selected = new Set(body.selectedNodeIds ?? [])
    const edits = new Map((body.editedChanges ?? []).map((item) => [item.nodeId, item.newText]))
    proposal.response.changes = proposal.response.changes.map((change) => ({
      ...change,
      newText: edits.get(change.nodeId) ?? change.newText,
      evidenceType: edits.has(change.nodeId) ? 'USER_EDITED' : change.evidenceType,
      applied: selected.has(change.nodeId),
      requiresConfirmation: false,
    }))
    finishProposal(user, proposal, selected.size)
    return { data: proposal.response }
  }],
  ['get', /^\/jobs\/(\d+)\/tailored\/([^/]+)\.(docx|pdf)$/, (req, m) => {
    ownJob(userOf(req), m[1])
    return sampleFile('tailored', m[3] as 'docx' | 'pdf', `${decodeURIComponent(m[2])}.${m[3]}`)
  }],
  ['post', /^\/jobs\/(\d+)\/tailor-enhanced\/opportunity$/, async (req, m) => {
    const user = userOf(req)
    const job = ownJob(user, m[1])
    const resume = ownResume(user, req.params.resumeId)
    await sleep(AI_DELAY_MS)
    const skipped = ((req.body ?? {}) as { skippedQuestionIds?: string[] }).skippedQuestionIds ?? []
    return { data: opportunity(user, job, resume.id, skipped) }
  }],
  ['post', /^\/jobs\/(\d+)\/tailor-enhanced\/answers$/, (req, m) => {
    const user = userOf(req)
    const job = ownJob(user, m[1])
    const resume = ownResume(user, req.params.resumeId)
    const body = req.body as { questionId: string; answerStatus: string; answerText?: string; entryKey?: string }
    const question = QUESTIONS(job).find((item) => item.id === body.questionId)
    if (!question) {
      throw notFound('Question')
    }
    const entryKey = body.entryKey || question.canonicalEntryKey
    if (body.answerStatus === 'SKIPPED') {
      return { data: { questionId: question.id, answerStatus: 'SKIPPED', canonicalEntryKey: entryKey, evidence: null, skipped: true } }
    }
    if (body.answerStatus === 'CONFIRMED_USED' && (body.answerText ?? '').trim().length < 8) {
      throw fail(400, 'Please describe what you actually did -- not enough detail to use.')
    }
    db.evidence = db.evidence.filter((item) => !(item.userId === user.id && item.resumeId === resume.id && item.questionId === question.id))
    const evidence = saveEvidence(user, resume.id, {
      topic: question.topic,
      category: 'RESPONSIBILITY',
      answerStatus: body.answerStatus,
      entryKey,
      relatedNodeIds: [],
      context: '',
      action: body.answerText ?? '',
      result: '',
      metric: '',
    }, question.id)
    return { data: { questionId: question.id, answerStatus: body.answerStatus, canonicalEntryKey: entryKey, evidence: stripUser(evidence), skipped: false } }
  }],

  // --- search history, feedback, builder
  ['get', /^\/job-search-history$/, (req) => {
    const user = userOf(req)
    return { data: db.history.filter((item) => item.userId === user.id).sort((a, b) => b.lastSearchedAt.localeCompare(a.lastSearchedAt)).map(stripUser) }
  }],
  ['post', /^\/job-search-history$/, (req) => {
    const user = userOf(req)
    const body = (req.body ?? {}) as Record<string, string | number | undefined>
    const key = JSON.stringify([body.keywords, body.city, body.country, body.remoteType, body.employmentType, body.postedWithinDays, body.sort])
    const existing = db.history.find((item) => item.userId === user.id && item.criteriaKey === key)
    if (existing) {
      existing.searchCount += 1
      existing.lastSearchedAt = now()
    } else {
      db.history.push({
        id: nextId(),
        userId: user.id,
        criteriaKey: key,
        keywords: (body.keywords as string) ?? null,
        city: (body.city as string) ?? null,
        cityCountry: (body.cityCountry as string) ?? null,
        country: (body.country as string) ?? null,
        workMode: (body.remoteType as string) ?? null,
        employmentType: (body.employmentType as string) ?? null,
        postedWithinDays: (body.postedWithinDays as number) ?? null,
        sortBy: (body.sort as string) ?? null,
        searchCount: 1,
        lastSearchedAt: now(),
      })
    }
    return { status: 204 }
  }],
  ['delete', /^\/job-search-history$/, (req) => {
    const user = userOf(req)
    db.history = db.history.filter((item) => item.userId !== user.id)
    return { status: 204 }
  }],
  ['delete', /^\/job-search-history\/(\d+)$/, (req, m) => {
    const user = userOf(req)
    db.history = db.history.filter((item) => !(item.userId === user.id && item.id === Number(m[1])))
    return { status: 204 }
  }],
  ['get', /^\/feedback\/summary$/, () => {
    const ratings = Object.values(db.feedback)
    const count = ratings.length
    return {
      data: {
        averageRating: count ? ratings.reduce((sum, item) => sum + item.rating, 0) / count : 0,
        reviewerCount: count,
      },
    }
  }],
  ['get', /^\/feedback\/me$/, (req) => {
    const mine = db.feedback[String(userOf(req).id)]
    if (!mine) {
      throw notFound('Feedback')
    }
    return { data: mine }
  }],
  ['put', /^\/feedback\/me$/, (req) => {
    const user = userOf(req)
    const body = req.body as { rating: number; comment?: string | null }
    const existing = db.feedback[String(user.id)]
    db.feedback[String(user.id)] = {
      rating: body.rating,
      comment: body.comment ?? null,
      createdAt: existing?.createdAt ?? now(),
      updatedAt: now(),
    }
    return { data: db.feedback[String(user.id)] }
  }],
  ['delete', /^\/feedback\/me$/, (req) => {
    delete db.feedback[String(userOf(req).id)]
    return { status: 204 }
  }],
  ['get', /^\/resume-builder\/drafts$/, () => ({ data: [] })],
]

function saveEvidence(
  user: DemoUser,
  resumeId: number,
  fields: {
    topic: string
    category: string
    answerStatus: string
    entryKey: string
    relatedNodeIds: string[]
    context: string
    action: string
    result: string
    metric: string
  },
  questionId?: string,
) {
  const topicKey = fields.topic.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  const existing = db.evidence.find(
    (item) => item.userId === user.id && item.resumeId === resumeId && item.topicKey === topicKey && item.entryKey === fields.entryKey,
  )
  if (existing) {
    Object.assign(existing, fields, { updatedAt: now() })
    return existing
  }
  const item = {
    id: nextId(),
    userId: user.id,
    resumeId,
    questionId,
    topicKey,
    entryLabel: ENTRY_TITLES[fields.entryKey] ?? fields.entryKey,
    provenance: 'USER_CONFIRMED',
    createdAt: now(),
    updatedAt: now(),
    ...fields,
  }
  db.evidence.push(item)
  return item
}

// ------------------------------------------------------------------ adapter

async function handle(req: Req): Promise<Reply> {
  for (const [method, pattern, handler] of routes) {
    if (method !== req.method) {
      continue
    }
    const match = req.path.match(pattern)
    if (match) {
      return handler(req, match)
    }
  }
  throw fail(501, 'This feature is not available in the demo.')
}

export async function demoAdapter(config: InternalAxiosRequestConfig): Promise<AxiosResponse> {
  const [rawPath, query = ''] = (config.url ?? '/').split('?')
  const req: Req = {
    method: (config.method ?? 'get').toLowerCase(),
    path: rawPath.replace(/\/+$/, '') || '/',
    params: toParams(config, query),
    body: parseBody(config.data),
    token: tokenOf(config),
  }
  await sleep(150)
  try {
    const reply = await handle(req)
    persist()
    return {
      data: reply.data ?? '',
      status: reply.status ?? 200,
      statusText: 'OK',
      headers: new AxiosHeaders(reply.headers ?? { 'content-type': 'application/json' }),
      config,
      request: {},
    }
  } catch (error) {
    persist()
    const status = error instanceof DemoHttpError ? error.status : 500
    const body = error instanceof DemoHttpError ? error.body : { status, message: String(error) }
    const response: AxiosResponse = {
      data: body,
      status,
      statusText: String(body.message ?? 'Error'),
      headers: new AxiosHeaders({ 'content-type': 'application/json' }),
      config,
      request: {},
    }
    throw new AxiosError(
      String(body.message ?? 'Request failed'),
      status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST,
      config,
      {},
      response,
    )
  }
}
