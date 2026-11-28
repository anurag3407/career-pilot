/**
 * resumeImport.js — AI-first resume structuring for PDF/DOCX/TXT imports.
 *
 * The local markdown parser only understands `##` headings, which raw PDF text
 * does not contain. This module asks the gateway model for JSON Resume (plus a
 * small customSections extension), normalizes the answer, and falls back to the
 * improved local plain-text parser when no AI backend is available.
 */

import { generate, generateJson, parseJson } from './aiGateway'
import { jsonResumeToStructured, markdownToStructured } from '../utils/resumeParser'

/**
 * The import contract. Kept as a named export so it can be reviewed, tested and
 * reused by other importers (LinkedIn export, pasted text) without duplicating
 * the rules that matter for field accuracy.
 */
export const RESUME_IMPORT_SYSTEM_PROMPT = `You are a meticulous resume parser. Convert the raw resume text into strict JSON Resume format (https://jsonresume.org/schema) plus two extensions: "sectionOrder" and "customSections".

Return ONLY valid JSON. No markdown fences, no commentary.

OUTPUT SHAPE:
{
  "basics": {
    "name": "",
    "label": "",
    "email": "",
    "phone": "",
    "url": "",
    "summary": "",
    "location": { "city": "", "region": "", "countryCode": "" },
    "profiles": [ { "network": "LinkedIn", "url": "" }, { "network": "GitHub", "url": "" } ]
  },
  "work": [
    {
      "name": "",
      "position": "",
      "location": "",
      "startDate": "YYYY-MM",
      "endDate": "YYYY-MM or empty when current",
      "highlights": [""]
    }
  ],
  "education": [
    {
      "institution": "",
      "studyType": "",
      "area": "",
      "startDate": "YYYY-MM",
      "endDate": "YYYY-MM",
      "score": "",
      "courses": [""]
    }
  ],
  "projects": [
    {
      "name": "",
      "description": "",
      "url": "",
      "keywords": [""],
      "highlights": [""]
    }
  ],
  "skills": [
    { "name": "Languages", "keywords": [""] }
  ],
  "certificates": [
    { "name": "", "issuer": "", "date": "", "url": "" }
  ],
  "sectionOrder": ["experience", "education", "projects", "skills", "certifications"],
  "customSections": [
    { "title": "Awards", "kind": "list", "items": [""], "body": "" }
  ]
}

EXTRACTION RULES:
1. Never invent, guess, or fill placeholders. If a value is absent, use "" or [].
2. "name" is the person's name only. Never put a phone number, email, title, URL or location in it.
3. "label" is the professional title/headline (e.g. "Software Engineer"), not the name.
4. "phone" must be the candidate's own contact number exactly as written, including country code. Prefer the number on the same line/section as the email or name. Never use an ID, roll number, pincode, year or date as a phone.
5. "location" is city/region/country only (e.g. "Bengaluru, Karnataka, India"). Never put a skill, company, degree or comma-separated tech list there.
6. "summary" is only a professional summary/profile/about paragraph. If the resume has none, use "".
7. Split work bullets into "highlights". Keep metrics, numbers and scope exactly. Do not merge separate bullets.
8. Parse dates to YYYY-MM. Use "Present" semantics by leaving endDate empty and setting no bullet text about dates. If only a year is known, use "YYYY".
9. Keep studyType and area separate (e.g. studyType: "B.Tech", area: "Computer Science").
10. "keywords" for skills/projects are individual items, never one comma-joined string.
11. Put certifications in "certificates"; licences count as certificates.
12. Put Languages, Awards, Honors, Publications, Patents, Volunteering, Positions of Responsibility, Interests and similar sections in "customSections", preserving their original order.
13. "sectionOrder" lists the sections in the order they appear, using the canonical IDs: experience, education, projects, skills, certifications, or a custom section title slug.
14. Do not include the filename, page numbers, headers/footers, "RESUME", "CURRICULUM VITAE" or template labels as content.
15. If the source has a section the schema cannot represent, put it in customSections instead of dropping it.

The text may come from a PDF with broken lines, columns, or duplicated spacing. Reconstruct the logical reading order before extracting.`

const KNOWN_SECTION_IDS = new Set(['experience', 'education', 'projects', 'skills', 'certifications'])

function asString(value) {
  if (value === null || value === undefined) return ''
  return String(value).replace(/\s+/g, ' ').trim()
}

function toStringArray(value) {
  if (Array.isArray(value)) return value.map(asString).filter(Boolean)
  const str = asString(value)
  if (!str) return []
  return str
    .split(/\r?\n|(?:^|\s)[•●▪◦*-]\s+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function stripContactBits(value) {
  return asString(value)
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/(?:\+?\d[\d\s().-]{6,}\d)/g, ' ')
    .replace(/\b(?:linkedin|github|portfolio|email|e-mail|phone|mobile|tel)\b\s*:?/gi, ' ')
    .replace(/[|•·]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

const NAME_STOPWORDS = new Set([
  'resume', 'curriculum', 'vitae', 'cv', 'profile', 'summary', 'contact',
  'engineer', 'developer', 'manager', 'analyst', 'designer', 'consultant',
  'architect', 'scientist', 'intern', 'specialist', 'director', 'officer',
  'lead', 'student', 'researcher', 'professor', 'teacher', 'nurse',
])

function cleanName(value) {
  // A name is the first segment before a comma/pipe/slash-separated title.
  const firstSegment = String(value || '')
    .split(/\s*[|•·]\s*|\s*,\s*/)[0]
  const name = stripContactBits(firstSegment)
  if (!name) return ''
  const words = name
    .split(/\s+/)
    .map((word) => word.replace(/^[^A-Za-z]+/, '').replace(/[^A-Za-z.'’-]+$/, ''))
    .filter(Boolean)

  const kept = []
  for (const word of words) {
    if (NAME_STOPWORDS.has(word.toLowerCase())) break
    kept.push(word)
    if (kept.length === 5) break
  }
  return kept.join(' ')
}

const SKILL_LOCATION_BLOCKLIST = new Set([
  'aws', 'gcp', 'azure', 'redis', 'react', 'reactjs', 'node', 'nodejs', 'java', 'python',
  'sql', 'mysql', 'postgresql', 'mongodb', 'docker', 'kubernetes', 'javascript', 'typescript',
  'html', 'css', 'tailwind', 'git', 'github', 'linux', 'figma', 'excel', 'tableau',
  'node.js', 'next.js', 'express', 'django', 'flask', 'spring', 'go', 'rust', 'php',
  'ruby', 'swift', 'kotlin', 'flutter', 'firebase', 'supabase', 'vercel', 'netlify',
])

function cleanLocation(value) {
  const location = asString(value)
  if (!location) return ''
  const parts = location.split(',').map((part) => part.trim()).filter(Boolean)
  if (!parts.length || parts.length > 3) return ''
  const isSkill = parts.some((part) => SKILL_LOCATION_BLOCKLIST.has(part.toLowerCase()))
  if (isSkill) return ''
  if (/\d{4,}|@|https?:|linkedin|github/i.test(location)) return ''

  const last = parts[parts.length - 1]
  if (parts.length >= 2 && /^[A-Z]{2}$/.test(last)) return location
  return location
}

function cleanSummary(value) {
  const summary = asString(value)
  if (!summary) return ''
  if (/^(resume|curriculum vitae|my resume)$/i.test(summary)) return ''
  return summary
}

function toLocationObject(value) {
  if (value && typeof value === 'object') return value
  if (typeof value !== 'string') return {}
  const parts = value.split(',').map((part) => part.trim()).filter(Boolean)
  return {
    city: parts[0] || '',
    region: parts[1] || '',
    countryCode: parts[2] || '',
  }
}

function formatLocation(value) {
  if (typeof value === 'string') return asString(value)
  const location = toLocationObject(value)
  return [location.city, location.region, location.country || location.countryCode]
    .map(asString)
    .filter(Boolean)
    .join(', ')
}

function normalizeCustomSections(value) {
  if (!Array.isArray(value)) return []
  return value
    .map((section, index) => {
      if (!section || typeof section !== 'object') return null
      const title = asString(section.title || section.heading)
      if (!title) return null
      const kind = ['list', 'paragraph', 'quotes', 'books'].includes(section.kind)
        ? section.kind
        : 'list'
      const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')
      return {
        id: asString(section.id) || `custom-${slug || index + 1}`,
        title,
        kind,
        items: toStringArray(section.items),
        body: asString(section.body),
        order: index,
      }
    })
    .filter(Boolean)
}

function normalizeSectionOrder(value, knownIds) {
  const order = Array.isArray(value) ? value.map(asString).filter(Boolean) : []
  const filtered = [...new Set(order)].filter((id) => knownIds.has(id))
  for (const id of ['experience', 'education', 'projects', 'skills', 'certifications']) {
    if (knownIds.has(id) && !filtered.includes(id)) filtered.push(id)
  }
  return filtered
}

/**
 * Normalize either a JSON Resume document or a flat AI answer.
 *
 * @param {object} raw
 * @returns {object|null} structured resume compatible with the builder/editor
 */
export function normalizeAiResume(raw) {
  if (!raw || typeof raw !== 'object') return null

  const source =
    raw.resume && typeof raw.resume === 'object'
      ? raw.resume
      : raw.data && typeof raw.data === 'object'
      ? raw.data
      : raw

  const isJsonResume = Boolean(source.basics || source.work || source.education)
  const jsonSource = isJsonResume && source.basics
    ? {
        ...source,
        basics: {
          ...source.basics,
          location: toLocationObject(source.basics.location),
        },
      }
    : source
  const base = isJsonResume
    ? jsonResumeToStructured(jsonSource)
    : {
        personal: {
          name: '',
          title: '',
          email: '',
          phone: '',
          location: '',
          website: '',
          summary: '',
          linkedin: '',
          github: '',
        },
        experience: [],
        education: [],
        projects: [],
        skills: [],
        certifications: [],
      }

  if (!base) return null

  // If the model used the flat shape, map it here.
  if (!isJsonResume && source.personal) {
    const p = source.personal
    base.personal = {
      ...base.personal,
      name: asString(p.name || p.fullName),
      title: asString(p.title || p.headline),
      email: asString(p.email),
      phone: asString(p.phone || p.mobile),
      location: formatLocation(p.location),
      website: asString(p.website || p.portfolio),
      summary: asString(p.summary || p.bio),
      linkedin: asString(p.linkedin),
      github: asString(p.github),
    }
    base.experience = (Array.isArray(source.experience) ? source.experience : []).map((item) => ({
      role: asString(item.role || item.title || item.position),
      company: asString(item.company || item.organization || item.employer),
      location: asString(item.location),
      startDate: asString(item.startDate),
      endDate: asString(item.endDate),
      current: Boolean(item.current) || /present|current/i.test(asString(item.endDate)),
      bullets: toStringArray(item.bullets || item.highlights || item.description),
    }))
    base.education = (Array.isArray(source.education) ? source.education : []).map((item) => ({
      institution: asString(item.institution || item.school || item.university),
      degree: asString(item.degree || item.studyType),
      field: asString(item.field || item.area),
      startDate: asString(item.startDate),
      endDate: asString(item.endDate),
      gpa: asString(item.gpa || item.score),
      description: asString(item.description),
    }))
    base.projects = (Array.isArray(source.projects) ? source.projects : []).map((item) => ({
      title: asString(item.title || item.name),
      description: asString(item.description),
      link: asString(item.link || item.url),
      techStack: toStringArray(item.techStack || item.keywords || item.technologies || item.tech),
      bullets: toStringArray(item.bullets || item.highlights),
    }))
    base.skills = (Array.isArray(source.skills) ? source.skills : []).flatMap((item) => {
      if (typeof item === 'string') return [{ name: item, category: 'General' }]
      const category = asString(item.category || item.name) || 'General'
      const keywords = toStringArray(item.keywords || item.items)
      if (keywords.length) return keywords.map((name) => ({ name, category }))
      return asString(item.name) ? [{ name: asString(item.name), category }] : []
    })
    base.certifications = (Array.isArray(source.certifications) ? source.certifications : []).map((item) => ({
      name: asString(item.name || item.title),
      issuer: asString(item.issuer || item.organization),
      year: asString(item.year || item.date),
      url: asString(item.url),
    }))
  }

  base.personal.name = cleanName(base.personal.name)
  base.personal.location = cleanLocation(base.personal.location)
  base.personal.summary = cleanSummary(base.personal.summary)

  const customSections = normalizeCustomSections(source.customSections || source.sections)
  const knownIds = new Set([
    ...KNOWN_SECTION_IDS,
    ...customSections.map((section) => section.id),
  ])
  const customIdByTitle = new Map(
    customSections.map((section) => [section.title.toLowerCase(), section.id]),
  )
  const rawOrder = (Array.isArray(source.sectionOrder) ? source.sectionOrder : []).map((id) => {
    const key = asString(id)
    return customIdByTitle.get(key.toLowerCase()) || key
  })
  const sectionOrder = normalizeSectionOrder(rawOrder, knownIds)

  // Reject an answer that parsed nothing useful; the caller will fall back.
  const hasContent =
    Boolean(base.personal.name) ||
    base.experience.length > 0 ||
    base.education.length > 0 ||
    base.projects.length > 0 ||
    base.skills.length > 0 ||
    customSections.length > 0
  if (!hasContent) return null

  return {
    personal: base.personal,
    experience: base.experience,
    education: base.education,
    projects: base.projects,
    skills: base.skills,
    certifications: base.certifications,
    customSections,
    sectionOrder,
  }
}

function fallbackNameFromFile(fileName = '') {
  return String(fileName)
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b(resume|cv|curriculum vitae)\b/gi, '')
    .trim()
}

/**
 * Structure raw resume text with AI, falling back to the local parser.
 *
 * @param {string} rawText
 * @param {{ fileName?: string, jobRole?: string, signal?: AbortSignal }} options
 * @returns {Promise<{ structured: object, source: 'ai'|'local', error?: Error }>}
 */
export async function structureResumeText(rawText, options = {}) {
  const text = String(rawText || '').trim()
  if (!text) throw new Error('No text found to structure.')

  const localFallback = () => ({
    structured: markdownToStructured(text, fallbackNameFromFile(options.fileName)),
    source: 'local',
  })

  const prompt = `${RESUME_IMPORT_SYSTEM_PROMPT}

${options.jobRole ? `Target role (context only, do not invent experience for it): ${options.jobRole}\n` : ''}
Raw resume text:
---
${text.slice(0, 30000)}
---`

  const request = {
    prompt,
    feature: 'resume-import',
    temperature: 0.1,
    maxTokens: 8000,
    signal: options.signal,
  }

  try {
    let result
    try {
      result = await generateJson(request)
    } catch (jsonError) {
      if (jsonError?.name === 'AbortError') throw jsonError
      // Some BYOK providers do not implement JSON mode. Retry once as plain
      // text and parse the JSON ourselves before giving up.
      const { text: raw } = await generate({
        ...request,
        prompt: `${prompt}\n\nReturn ONLY the JSON object, with no fences or commentary.`,
      })
      result = parseJson(raw)
      if (!result) throw jsonError
    }

    const structured = normalizeAiResume(result)
    if (!structured) throw new Error('The AI returned no usable resume fields.')

    // Recall pass: fill fields the model missed from the local parser, but
    // never overwrite something the model extracted. This catches summaries,
    // contact details and sections that a conservative model left blank.
    const local = markdownToStructured(text, fallbackNameFromFile(options.fileName))
    for (const key of ['name', 'title', 'email', 'phone', 'location', 'website', 'linkedin', 'github', 'summary']) {
      if (!structured.personal[key] && local.personal?.[key]) {
        structured.personal[key] = local.personal[key]
      }
    }
    if (!structured.experience.length && local.experience.length) structured.experience = local.experience
    if (!structured.education.length && local.education.length) structured.education = local.education
    if (!structured.projects.length && local.projects.length) structured.projects = local.projects
    if (!structured.skills.length && local.skills.length) structured.skills = local.skills
    if (!structured.certifications.length && local.certifications.length) structured.certifications = local.certifications
    if (!structured.customSections.length && local.customSections.length) structured.customSections = local.customSections
    if (!structured.sectionOrder.length && local.sectionOrder.length) structured.sectionOrder = local.sectionOrder

    return { structured, source: 'ai' }
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    const fallback = localFallback()
    return { ...fallback, error }
  }
}

export default structureResumeText
