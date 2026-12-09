/**
 * Sample data for the static demo build (`VITE_DEMO=true`). Everything here is
 * fictional: the candidate, the employers and the postings. No live AI call is made
 * in the demo -- analysis and rewrite suggestions are pre-written examples that follow
 * the same rules as the real engine (never add a fact the resume does not support).
 */
import type {
  JobCatalogDetail,
  ResumeStructure,
} from '../api/types'

export const DEMO_EMAIL = 'demo@aijob.example'
export const DEMO_PASSWORD = 'demo-pass-2026'

export interface DemoCatalogJob extends JobCatalogDetail {
  /** Requirements the demo analysis checks against the resume. */
  requirements: DemoRequirement[]
}

export interface DemoRequirement {
  id: string
  category: 'HARD_SKILL' | 'RESPONSIBILITY' | 'QUALIFICATION' | 'DOMAIN' | 'SOFT_SKILL'
  priority: 'MUST_HAVE' | 'PREFERRED'
  requirement: string
  /** Matched case-insensitively against the resume text. */
  exactTerms: string[]
}

export const SAMPLE_RESUME: ResumeStructure = {
  extractionStatus: 'COMPLETE',
  llmClassified: true,
  structureFormatVersion: 2,
  contact: {
    fullName: 'Alex Chen',
    email: 'alex.chen@example.com',
    phone: '(416) 555-0142',
    location: 'Toronto, ON',
    links: ['github.com/alexchen-demo'],
  },
  summary: 'Computer science student who builds full-stack web applications with React and Spring Boot.',
  summaryBullets: [],
  skills: [
    { name: 'Java' },
    { name: 'Spring Boot' },
    { name: 'TypeScript' },
    { name: 'React' },
    { name: 'MySQL' },
    { name: 'REST APIs' },
    { name: 'Git' },
    { name: 'Docker' },
  ],
  experience: [
    {
      company: 'Lakeshore Recreation Centre',
      title: 'Front Desk & Scheduling Assistant',
      startDate: 'May 2025',
      endDate: 'Aug 2025',
      location: 'Toronto, ON',
      bullets: [
        'Managed booking schedule for 12 weekly youth programs using shared spreadsheets',
        'Answered member questions about program registration and payments',
        'built a small Google Sheets script that sent reminder emails to registered families',
      ],
    },
  ],
  education: [
    {
      school: 'Lakeshore University',
      degree: 'BSc, Computer Science',
      dates: '2023 – 2027',
      details: "Relevant courses: Data Structures, Databases, Web Development",
    },
  ],
  projects: [
    {
      name: 'Online Marketplace',
      organizationOrType: 'Personal project',
      dates: '2025',
      bullets: [
        'Built a Spring Boot REST API for products, cart and orders',
        'Developed React pages for browsing products and checking out',
        'Wrote integration tests for the order API',
      ],
      links: ['github.com/alexchen-demo/marketplace'],
    },
    {
      name: 'Study Group Finder',
      organizationOrType: 'Course project',
      dates: '2024',
      bullets: [
        'Implemented a React front end that lists study groups by course',
        'Stored group data in MySQL and exposed it through REST endpoints',
      ],
      links: [],
    },
  ],
  unassigned: [],
}

/** Stable node ids for every bullet, in document order. */
export const RESUME_NODES: { nodeId: string; entryKey: string; text: string }[] = [
  { nodeId: 'exp1-b1', entryKey: 'exp-1', text: SAMPLE_RESUME.experience[0].bullets[0] },
  { nodeId: 'exp1-b2', entryKey: 'exp-1', text: SAMPLE_RESUME.experience[0].bullets[1] },
  { nodeId: 'exp1-b3', entryKey: 'exp-1', text: SAMPLE_RESUME.experience[0].bullets[2] },
  { nodeId: 'proj1-b1', entryKey: 'proj-1', text: SAMPLE_RESUME.projects[0].bullets[0] },
  { nodeId: 'proj1-b2', entryKey: 'proj-1', text: SAMPLE_RESUME.projects[0].bullets[1] },
  { nodeId: 'proj1-b3', entryKey: 'proj-1', text: SAMPLE_RESUME.projects[0].bullets[2] },
  { nodeId: 'proj2-b1', entryKey: 'proj-2', text: SAMPLE_RESUME.projects[1].bullets[0] },
  { nodeId: 'proj2-b2', entryKey: 'proj-2', text: SAMPLE_RESUME.projects[1].bullets[1] },
]

export const ENTRY_TITLES: Record<string, string> = {
  'exp-1': 'Front Desk & Scheduling Assistant — Lakeshore Recreation Centre',
  'proj-1': 'Online Marketplace (personal project)',
  'proj-2': 'Study Group Finder (course project)',
}

/**
 * Conservative rewrites. Each keeps every original fact and adds none -- the same
 * rule the real engine enforces. Listed in the order the demo "finds" them.
 */
export const REWRITES: {
  nodeId: string
  newText: string
  upliftType: 'SUBSTANTIVE_REWRITE' | 'CLARITY_IMPROVEMENT' | 'GRAMMAR_FIX'
  reason: string
  reasonZh: string
}[] = [
  {
    nodeId: 'proj1-b1',
    newText: 'Built a REST API with Spring Boot for products, shopping cart and order management.',
    upliftType: 'CLARITY_IMPROVEMENT',
    reason: 'Leads with "REST API", a term the posting asks for, and names each resource clearly.',
    reasonZh: '把职位要求里的 “REST API” 放在开头，并把每个资源写清楚。',
  },
  {
    nodeId: 'exp1-b3',
    newText: 'Built a Google Sheets script that automatically emailed reminders to registered families.',
    upliftType: 'GRAMMAR_FIX',
    reason: 'Fixes capitalization and makes the automation explicit without adding any new claim.',
    reasonZh: '修正大小写，并点明这是自动化脚本，没有添加任何新事实。',
  },
  {
    nodeId: 'proj1-b2',
    newText: 'Developed React pages for product browsing and checkout, connected to the Spring Boot API.',
    upliftType: 'CLARITY_IMPROVEMENT',
    reason: 'Shows the front end and back end working together, which the posting values.',
    reasonZh: '体现前后端是连在一起工作的，这是职位看重的能力。',
  },
  {
    nodeId: 'exp1-b1',
    newText: 'Managed the booking schedule for 12 weekly youth programs, keeping shared spreadsheets current for staff.',
    upliftType: 'CLARITY_IMPROVEMENT',
    reason: 'Keeps the number and explains who relied on the schedule.',
    reasonZh: '保留原来的数字，并说明是谁在使用这份排班表。',
  },
  {
    nodeId: 'proj2-b2',
    newText: 'Stored study-group data in MySQL and exposed it to the React front end through REST endpoints.',
    upliftType: 'CLARITY_IMPROVEMENT',
    reason: 'Connects the database work to the API and the UI in one sentence.',
    reasonZh: '用一句话把数据库、API 和前端串起来。',
  },
]

/** A suggestion the engine produced and then rejected because the resume does not support it. */
export const REJECTED_SUGGESTION = { nodeId: 'proj2-b1', reasonCode: 'UNSUPPORTED_CLAIM' }

const posted = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString()

function catalogJob(
  id: string,
  title: string,
  companyName: string,
  city: string,
  region: string,
  remoteType: DemoCatalogJob['remoteType'],
  employmentType: DemoCatalogJob['employmentType'],
  daysAgo: number,
  descriptionText: string,
  requirements: DemoRequirement[],
  salary?: { min: number; max: number },
): DemoCatalogJob {
  return {
    id,
    title,
    companyName,
    locationText: `${city}, ${region}`,
    countryCode: 'CA',
    remoteType,
    employmentType,
    salaryMin: salary?.min ?? null,
    salaryMax: salary?.max ?? null,
    currency: salary ? 'CAD' : null,
    canonicalUrl: null,
    applyUrl: null,
    source: 'DEMO',
    postedAt: posted(daysAgo),
    firstSeenAt: posted(daysAgo),
    lastSeenAt: posted(0),
    status: 'ACTIVE',
    saved: false,
    personalJobId: null,
    applied: false,
    appliedAt: null,
    descriptionText,
    descriptionHtml: null,
    city,
    region,
    requirements,
  }
}

const req = (
  id: string,
  category: DemoRequirement['category'],
  priority: DemoRequirement['priority'],
  requirement: string,
  exactTerms: string[],
): DemoRequirement => ({ id, category, priority, requirement, exactTerms })

export const CATALOG: DemoCatalogJob[] = [
  catalogJob(
    'demo-101',
    'Software Developer Intern',
    'Courtside Youth Sports',
    'Mississauga',
    'ON',
    'REMOTE',
    'INTERNSHIP',
    2,
    `Courtside runs youth basketball programs and is looking for an intern to improve the internal tools our staff use every day.

What you'll do
- Build features in an existing web application using React and TypeScript.
- Connect software tools through APIs and help troubleshoot integration issues.
- Test changes, fix bugs and document your work so the team can maintain it.

What we're looking for
- Experience with JavaScript or TypeScript and familiarity with React.
- A project where you've worked with an API or a database.
- Basic familiarity with Git and a willingness to ask questions.
- Experience with Next.js or Supabase is a bonus.`,
    [
      req('r1', 'HARD_SKILL', 'MUST_HAVE', 'Experience with JavaScript or TypeScript', ['TypeScript', 'JavaScript']),
      req('r2', 'HARD_SKILL', 'MUST_HAVE', 'Familiarity with React', ['React']),
      req('r3', 'RESPONSIBILITY', 'MUST_HAVE', 'A project that works with an API or a database', ['REST API', 'MySQL', 'API']),
      req('r4', 'HARD_SKILL', 'MUST_HAVE', 'Basic familiarity with Git', ['Git']),
      req('r5', 'RESPONSIBILITY', 'MUST_HAVE', 'Test changes and fix bugs', ['tests', 'testing']),
      req('r6', 'SOFT_SKILL', 'PREFERRED', 'Work with staff who use the tools', ['staff', 'families', 'members']),
      req('r7', 'HARD_SKILL', 'PREFERRED', 'Next.js or Supabase', ['Next.js', 'Supabase']),
    ],
  ),
  catalogJob(
    'demo-102',
    'Junior Full-Stack Developer',
    'Northwind Labs',
    'Toronto',
    'ON',
    'HYBRID',
    'FULL_TIME',
    4,
    `Northwind Labs builds scheduling software for clinics. You'll work across our React front end and Java services.

Responsibilities
- Build and maintain REST APIs in Java and Spring Boot.
- Build React components with TypeScript.
- Write automated tests and take part in code reviews.

Requirements
- Experience with Java and Spring Boot.
- Experience with React and TypeScript.
- Working knowledge of SQL databases.
- Docker experience is a plus.`,
    [
      req('r1', 'HARD_SKILL', 'MUST_HAVE', 'Java and Spring Boot', ['Spring Boot', 'Java']),
      req('r2', 'HARD_SKILL', 'MUST_HAVE', 'React and TypeScript', ['React', 'TypeScript']),
      req('r3', 'HARD_SKILL', 'MUST_HAVE', 'SQL databases', ['MySQL', 'SQL']),
      req('r4', 'RESPONSIBILITY', 'MUST_HAVE', 'Write automated tests', ['tests']),
      req('r5', 'HARD_SKILL', 'PREFERRED', 'Docker', ['Docker']),
    ],
    { min: 62000, max: 72000 },
  ),
  catalogJob(
    'demo-103',
    'Frontend Developer (React)',
    'Maplewave Health',
    'Vancouver',
    'BC',
    'REMOTE',
    'FULL_TIME',
    6,
    `Maplewave makes patient-booking tools. We're hiring a frontend developer to own parts of our React app.

You will
- Build accessible React interfaces in TypeScript.
- Integrate with our REST APIs.
- Improve performance and test coverage.

You have
- 1+ years with React and TypeScript.
- Experience consuming REST APIs.
- An eye for accessibility.`,
    [
      req('r1', 'HARD_SKILL', 'MUST_HAVE', 'React and TypeScript', ['React', 'TypeScript']),
      req('r2', 'HARD_SKILL', 'MUST_HAVE', 'Consuming REST APIs', ['REST API', 'REST endpoints']),
      req('r3', 'QUALIFICATION', 'MUST_HAVE', '1+ years of professional frontend experience', ['frontend developer']),
      req('r4', 'HARD_SKILL', 'PREFERRED', 'Accessibility', ['accessibility', 'accessible']),
    ],
  ),
  catalogJob(
    'demo-104',
    'Backend Developer Intern (Java)',
    'Harbourline Logistics',
    'Toronto',
    'ON',
    'ONSITE',
    'INTERNSHIP',
    3,
    `Join our platform team for a 4-month internship building Java services that track shipments.

- Build features in Spring Boot services.
- Write SQL queries and database migrations.
- Add unit and integration tests.

Looking for students with Java, Spring Boot and SQL experience.`,
    [
      req('r1', 'HARD_SKILL', 'MUST_HAVE', 'Java and Spring Boot', ['Spring Boot', 'Java']),
      req('r2', 'HARD_SKILL', 'MUST_HAVE', 'SQL', ['MySQL', 'SQL']),
      req('r3', 'RESPONSIBILITY', 'MUST_HAVE', 'Unit and integration tests', ['integration tests', 'tests']),
    ],
  ),
  catalogJob(
    'demo-105',
    'QA Automation Intern',
    'Bluepine Software',
    'Waterloo',
    'ON',
    'HYBRID',
    'INTERNSHIP',
    9,
    `Help us test a web product used by schools.

- Write automated UI and API tests.
- Report and reproduce bugs.
- Work with developers to improve test coverage.

Nice to have: JavaScript or TypeScript, Git.`,
    [
      req('r1', 'RESPONSIBILITY', 'MUST_HAVE', 'Write automated tests', ['tests']),
      req('r2', 'HARD_SKILL', 'PREFERRED', 'JavaScript or TypeScript', ['TypeScript', 'JavaScript']),
      req('r3', 'HARD_SKILL', 'PREFERRED', 'Git', ['Git']),
    ],
  ),
  catalogJob(
    'demo-106',
    'Data Analyst Intern',
    'Trillium Transit',
    'Ottawa',
    'ON',
    'HYBRID',
    'INTERNSHIP',
    12,
    `Analyze ridership data and build weekly dashboards.

- Write SQL to prepare datasets.
- Build dashboards in a BI tool.
- Present findings to operations staff.

Requirements: SQL, spreadsheets, clear communication. Python is a plus.`,
    [
      req('r1', 'HARD_SKILL', 'MUST_HAVE', 'SQL', ['MySQL', 'SQL']),
      req('r2', 'HARD_SKILL', 'MUST_HAVE', 'Spreadsheets', ['spreadsheets', 'Google Sheets']),
      req('r3', 'HARD_SKILL', 'PREFERRED', 'Python', ['Python']),
    ],
  ),
  catalogJob(
    'demo-107',
    'IT Support Technician (Part-time)',
    'Lakeview Community Centre',
    'Mississauga',
    'ON',
    'ONSITE',
    'PART_TIME',
    5,
    `Support staff and members with computers, printers and our booking system, 15 hours a week.

- Troubleshoot hardware and software issues.
- Help staff use the booking system.
- Keep simple documentation up to date.`,
    [
      req('r1', 'RESPONSIBILITY', 'MUST_HAVE', 'Help staff and members with technology', ['staff', 'members']),
      req('r2', 'RESPONSIBILITY', 'PREFERRED', 'Experience with booking or scheduling systems', ['booking', 'schedule']),
    ],
  ),
  catalogJob(
    'demo-108',
    'Mobile Developer Co-op (React Native)',
    'Pinecrest Apps',
    'Calgary',
    'AB',
    'REMOTE',
    'INTERNSHIP',
    7,
    `Build features for our fitness-tracking app in React Native and TypeScript.

- Ship features end to end with a mentor.
- Integrate with REST APIs.
- Write tests for new screens.`,
    [
      req('r1', 'HARD_SKILL', 'MUST_HAVE', 'React or React Native', ['React']),
      req('r2', 'HARD_SKILL', 'MUST_HAVE', 'TypeScript', ['TypeScript']),
      req('r3', 'HARD_SKILL', 'PREFERRED', 'REST APIs', ['REST API']),
    ],
  ),
]

export const CATALOG_CITIES = [
  { value: 'Toronto, ON', countryCode: 'CA' },
  { value: 'Mississauga, ON', countryCode: 'CA' },
  { value: 'Waterloo, ON', countryCode: 'CA' },
  { value: 'Ottawa, ON', countryCode: 'CA' },
  { value: 'Vancouver, BC', countryCode: 'CA' },
  { value: 'Calgary, AB', countryCode: 'CA' },
]
