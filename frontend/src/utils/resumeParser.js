/**
 * resumeParser.js
 * Comprehensive Bidirectional Markdown <-> Structured Resume Parser & JSON Resume Mapper.
 *
 * Powers lossless hydration between raw markdown, uploaded resumes, AI generated text,
 * and canonical structured data for templates, builder, and exports.
 */

// Known section header keys mapped to canonical section IDs
export const CANONICAL_SECTION_KEYS = {
  summary: 'summary',
  'professional summary': 'summary',
  'career summary': 'summary',
  about: 'summary',
  'about me': 'summary',
  profile: 'summary',
  'personal statement': 'summary',

  experience: 'experience',
  'work experience': 'experience',
  'professional experience': 'experience',
  employment: 'experience',
  'work history': 'experience',

  education: 'education',
  'academic background': 'education',
  academics: 'education',
  'education & credentials': 'education',

  projects: 'projects',
  'key projects': 'projects',
  'personal projects': 'projects',
  'featured projects': 'projects',

  skills: 'skills',
  'technical skills': 'skills',
  'skills & competencies': 'skills',
  'skills & tools': 'skills',
  'skills & interests': 'skills',
  'core competencies': 'skills',

  certifications: 'certifications',
  certificates: 'certifications',
  licenses: 'certifications',
  'certifications & licenses': 'certifications',
}

/**
 * Normalizes a raw heading line to a clean header key
 */
export function normalizeHeaderTitle(title = '') {
  const clean = title.trim().replace(/^#+\s*/, '').replace(/[:*_-]+$/, '').trim().toLowerCase()
  return CANONICAL_SECTION_KEYS[clean] || clean
}

/**
 * Recognizes a plain-text job header such as "Software Engineer Intern" or
 * "Software Engineer | Acme Corp" so PDF text (which has no `###` markers)
 * still produces real experience entries.
 */
function looksLikeExperienceHeader(line) {
  const value = stripFormatting(line)
  if (!value || value.length > 100) return false
  if (/^[-*•●▪◦]/.test(String(line || '').trim())) return false
  if (DATE_RANGE_RE.test(value)) return false
  if (/@|https?:|linkedin|github/i.test(value)) return false
  const words = value.split(/\s+/).filter(Boolean)
  if (words.length > 14) return false
  return ROLE_WORD_RE.test(value)
}

function splitRoleAndCompany(line) {
  const parts = stripFormatting(line)
    .split(/\s+(?:at|@)\s+|\s*[|,]\s*|\s+[-–—]\s+/i)
    .map((part) => part.trim())
    .filter(Boolean)
  if (parts.length >= 2) {
    return {
      role: parts[0],
      company: parts.slice(1).join(' | ').replace(/[|•·\-\s]+$/, '').trim(),
    }
  }
  return { role: stripFormatting(line), company: '' }
}

/**
 * Parses Work Experience section lines into structured entries
 */
function parseExperienceSection(lines) {
  const entries = []
  let current = null

  const flush = () => {
    if (current && (current.role || current.company || current.bullets.length)) {
      if (!current.role && current.title) current.role = current.title
      entries.push(current)
    }
    current = null
  }

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i]
    const line = rawLine.trim()
    if (!line) continue

    // Detect heading for a new job entry (e.g., ### Role at Company or ### Role | Company or **Role** at Company)
    const h3Match = line.match(/^###\s+(.+)$/)
    const boldHeaderMatch = !h3Match && line.match(/^\*\*([^*]+)\*\*(?:\s*[-–—|@]\s*(.+))?$/)

    if (h3Match || boldHeaderMatch) {
      flush()
      const headerStr = h3Match ? h3Match[1].trim() : `${boldHeaderMatch[1]} ${boldHeaderMatch[2] || ''}`.trim()

      let role = ''
      let company = ''
      let period = ''
      let location = ''

      // Common separators: ' at ', ' @ ', ' - ', ' | ', ' – '
      const parts = headerStr.split(/\s+(?:at|@|[-–—|])\s+/i)
      if (parts.length >= 2) {
        role = parts[0].trim()
        company = parts[1].trim()
      } else {
        role = headerStr
      }

      current = {
        role,
        company,
        location,
        startDate: '',
        endDate: '',
        current: false,
        period: '',
        bullets: [],
      }
      continue
    }

    // One-line entry: "Software Engineer | Acme Corp | Jan 2024 - Present".
    const inlineDate = line.match(INLINE_DATE_RE)
    if (inlineDate && ROLE_WORD_RE.test(line)) {
      if (current) flush()
      const withoutDate = line
        .replace(inlineDate[0], '')
        .replace(/[|•·\-\s]+$/, '')
        .trim()
      const parsed = splitRoleAndCompany(withoutDate)
      const isCurrent = /present|current/i.test(inlineDate[2] || '')
      current = {
        role: parsed.role,
        company: parsed.company,
        location: '',
        startDate: toMonthValue(inlineDate[1]),
        endDate: isCurrent ? '' : toMonthValue(inlineDate[2]),
        current: isCurrent,
        period: inlineDate[0].trim(),
        bullets: [],
      }
      continue
    }

    // Plain-text job header (PDF text has no ### markers).
    if (looksLikeExperienceHeader(line)) {
      if (current) flush()
      const parsed = splitRoleAndCompany(line)
      current = {
        role: parsed.role,
        company: parsed.company,
        location: '',
        startDate: '',
        endDate: '',
        current: false,
        period: '',
        bullets: [],
      }
      continue
    }

    // If we have a current entry, check for sub-metadata (date, location) or bullet points
    if (current) {
      // Bullet point detection
      const bulletMatch = line.match(/^[-*•]\s+(.+)$/) || line.match(/^\d+\.\s+(.+)$/)
      if (bulletMatch) {
        current.bullets.push(bulletMatch[1].trim())
        continue
      }

      // Check for dates like "Jan 2021 - Present" or "2020 - 2023"
      const dateMatch = line.match(/\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\d{4})\s*[-–—to]+\s*((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\d{4}|Present|Current)\b/i)
      if (dateMatch) {
        const isCurrent = /Present|Current/i.test(dateMatch[2] || '')
        current.startDate = toMonthValue(dateMatch[1])
        current.endDate = isCurrent ? '' : toMonthValue(dateMatch[2])
        current.current = isCurrent
        current.period = dateMatch[0].trim()

        // Remainder of the line is usually the company (or company + location).
        const lineWithoutDate = line.replace(dateMatch[0], '').replace(/[-–—|•]/g, '').trim()
        if (lineWithoutDate) {
          if (!current.company) current.company = lineWithoutDate
          else if (!current.location && looksLikeLocation(lineWithoutDate, i)) current.location = lineWithoutDate
        }
        continue
      }

      if (!current.location && looksLikeLocation(line, i)) {
        current.location = line
      } else if (!current.company && line.length < 60 && !line.includes('.')) {
        current.company = line
      } else if (line) {
        current.bullets.push(line)
      }
    } else {
      // Create a fallback entry if bullet appears before entry header
      if (line.startsWith('-') || line.startsWith('*')) {
        current = {
          role: 'Professional Experience',
          company: '',
          location: '',
          bullets: [line.replace(/^[-*•]\s+/, '').trim()],
        }
      }
    }
  }
  flush()
  return entries
}

const DEGREE_RE = /(?:Bachelor|Master|Doctor|PhD|B\.?Tech|M\.?Tech|B\.?E\.?|M\.?E\.?|B\.?S\.?|M\.?S\.?|B\.?A\.?|M\.?A\.?|B\.?Com|M\.?Com|BSc|MSc|MBA|Associate|Diploma)/i

function parseDegreeText(text = '') {
  const value = stripFormatting(text).replace(/^[-,|:\s]+/, '').trim()
  if (!value) return { degree: '', field: '' }
  const inMatch = value.match(/^(.+?)\s+(?:in|of)\s+(.+)$/i)
  if (inMatch) return { degree: inMatch[1].trim(), field: inMatch[2].trim() }
  return { degree: value, field: '' }
}

/**
 * Parses Education section lines into structured entries
 */
function parseEducationSection(lines) {
  const entries = []
  let current = null

  const flush = () => {
    if (current && (current.institution || current.degree || current.school)) {
      if (!current.institution && current.school) current.institution = current.school
      entries.push(current)
    }
    current = null
  }

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i]
    const line = rawLine.trim()
    if (!line) continue

    const h3Match = line.match(/^###\s+(.+)$/)
    const boldMatch = !h3Match && line.match(/^\*\*([^*]+)\*\*(?:\s*[-–—|,]\s*(.+))?$/)

    if (h3Match || boldMatch) {
      flush()
      const headerStr = h3Match ? h3Match[1].trim() : `${boldMatch[1]} ${boldMatch[2] || ''}`.trim()
      let institution = ''
      let degree = ''

      const parts = headerStr.split(/\s*[-–—|,]\s*/)
      if (parts.length >= 2) {
        institution = parts[0].trim()
        degree = parts[1].trim()
      } else {
        institution = headerStr
      }

      let field = ''
      const inMatch = degree.match(/^(.+?)\s+in\s+(.+)$/i)
      if (inMatch) {
        degree = inMatch[1].trim()
        field = inMatch[2].trim()
      }

      current = {
        institution,
        degree,
        field,
        startDate: '',
        endDate: '',
        period: '',
        gpa: '',
        highlights: [],
      }
      continue
    }

    if (current) {
      const gpaMatch = line.match(/GPA[:\s]+([\d.]+(?:\s*\/\s*[\d.]+)?)/i)
      if (gpaMatch) {
        current.gpa = gpaMatch[1].trim()
      }

      const dateMatch = line.match(/\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\d{4})\s*[-–—to]*\s*((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\d{4}|Present|Current)?\b/i)
      if (dateMatch) {
        const isCurrent = /present|current/i.test(dateMatch[2] || '')
        current.startDate = toMonthValue(dateMatch[1])
        current.endDate = isCurrent ? '' : toMonthValue(dateMatch[2])
        current.period = dateMatch[0].trim()

        const lineWithoutDate = line.replace(dateMatch[0], '').replace(/[-–—|•,]/g, '').trim()
        if (lineWithoutDate) {
          if (!current.institution) {
            current.institution = lineWithoutDate
          } else if (!current.degree && DEGREE_RE.test(current.institution)) {
            // The previous line was a degree, not the institution.
            const parsedDegree = parseDegreeText(current.institution)
            current.degree = parsedDegree.degree
            current.field = parsedDegree.field
            current.institution = lineWithoutDate
          }
        }
      }

      const degreeMatch = line.match(/(?:Bachelor|Master|Doctor|PhD|B\.S\.|M\.S\.|B\.A\.|M\.A\.|Associate|B\.Tech|M\.Tech|BSc|MSc|Degree)[^,\n]*/i)
      if (degreeMatch && !current.degree) {
        current.degree = degreeMatch[0].trim()
      }

      const bulletMatch = line.match(/^[-*•]\s+(.+)$/)
      if (bulletMatch) {
        current.highlights.push(bulletMatch[1].trim())
      } else if (!gpaMatch && !dateMatch && !degreeMatch) {
        if (!current.institution && line.length < 90) {
          current.institution = line
        } else if (!current.description) {
          current.description = line
        }
      }
    } else if (line) {
      if (DEGREE_RE.test(line)) {
        const parsedDegree = parseDegreeText(line)
        current = {
          institution: '',
          degree: parsedDegree.degree,
          field: parsedDegree.field,
          startDate: '',
          endDate: '',
          period: '',
          gpa: '',
          highlights: [],
        }
      } else {
        current = {
          institution: line,
          degree: '',
          field: '',
          startDate: '',
          endDate: '',
          period: '',
          gpa: '',
          highlights: [],
        }
      }
    }
  }
  flush()
  return entries
}

/**
 * Parses Projects section lines into structured entries
 */
function parseProjectsSection(lines) {
  const entries = []
  let current = null

  const flush = () => {
    if (current && (current.title || current.name || current.description)) {
      if (!current.title && current.name) current.title = current.name
      entries.push(current)
    }
    current = null
  }

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i]
    const line = rawLine.trim()
    if (!line) continue

    const h3Match = line.match(/^###\s+(.+)$/)
    const boldMatch = !h3Match && line.match(/^\*\*([^*]+)\*\*(?:\s*[-–—|]\s*(.+))?$/)

    if (h3Match || boldMatch) {
      flush()
      const titleStr = h3Match ? h3Match[1].trim() : `${boldMatch[1]} ${boldMatch[2] || ''}`.trim()
      current = {
        title: titleStr,
        description: '',
        link: '',
        techStack: [],
        bullets: [],
      }
      continue
    }

    if (current) {
      const linkMatch = line.match(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/) || line.match(/(https?:\/\/[^\s]+)/)
      if (linkMatch && !current.link) {
        current.link = linkMatch[2] || linkMatch[1]
      }

      const techMatch = line.match(/(?:Tech|Technologies|Stack|Built with)[:\s]+(.+)$/i)
      if (techMatch) {
        current.techStack = techMatch[1].split(/[,|•/]/).map((t) => t.trim()).filter(Boolean)
        continue
      }

      const bulletMatch = line.match(/^[-*•]\s+(.+)$/)
      if (bulletMatch) {
        current.bullets.push(bulletMatch[1].trim())
        if (!current.description) current.description = bulletMatch[1].trim()
      } else if (!current.description) {
        current.description = line
      } else {
        current.bullets.push(line)
      }
    } else {
      current = {
        title: line,
        description: '',
        bullets: [],
        techStack: [],
      }
    }
  }
  flush()
  return entries
}

/**
 * Parses Skills section lines into structured entries
 */
function parseSkillsSection(lines) {
  const skills = []
  const seen = new Set()

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue

    // Handle categorized skills: "Languages: JS, Python, Go"
    const catMatch = trimmed.match(/^([^:]+):\s*(.+)$/)
    if (catMatch) {
      const category = catMatch[1].replace(/^[-*•]\s*/, '').trim()
      const items = catMatch[2].split(/[,|•/]/).map((s) => s.trim()).filter(Boolean)
      for (const item of items) {
        const key = item.toLowerCase()
        if (!seen.has(key)) {
          seen.add(key)
          skills.push({ name: item, category, level: 'Proficient' })
        }
      }
      continue
    }

    // Handle bulleted or comma-separated skills
    const rawItems = trimmed.replace(/^[-*•]\s*/, '').split(/[,|•/]/).map((s) => s.trim()).filter(Boolean)
    for (const item of rawItems) {
      const key = item.toLowerCase()
      if (!seen.has(key) && item.length <= 40) {
        seen.add(key)
        skills.push({ name: item, category: 'Technical', level: 'Proficient' })
      }
    }
  }

  return skills
}

/**
 * Parses Certifications section lines into structured entries
 */
function parseCertificationsSection(lines) {
  const certs = []

  for (const line of lines) {
    const trimmed = line.trim().replace(/^[-*•]\s*/, '')
    if (!trimmed) continue

    let name = trimmed
    let issuer = ''
    let year = ''
    let url = ''

    // Detect markdown link: [Cert Name](url)
    const linkMatch = trimmed.match(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/)
    if (linkMatch) {
      name = linkMatch[1]
      url = linkMatch[2]
    }

    // Detect year: (2023) or 2023
    const yearMatch = trimmed.match(/\b(20\d{2}|19\d{2})\b/)
    if (yearMatch) {
      year = yearMatch[1]
    }

    // Detect issuer: 'Cert Name - Issuer' or 'Cert Name, Issuer'
    const parts = name.split(/\s*[-–—|,]\s*/)
    if (parts.length >= 2) {
      name = parts[0].trim()
      issuer = parts[1].replace(/\b(20\d{2}|19\d{2})\b/, '').replace(/[()]/g, '').trim()
    }

    certs.push({
      name,
      issuer,
      year,
      url,
    })
  }

  return certs
}

/**
 * Parses custom section lines into a CustomSection object
 */
function parseCustomSection(title, lines, order = 0) {
  const items = []
  const rawLines = []
  let isQuotes = false
  let isBooks = false

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue

    if (trimmed.startsWith('>')) {
      isQuotes = true
      items.push(trimmed.replace(/^>\s*["“]?/, '').replace(/["”]?$/, '').trim())
    } else if (trimmed.startsWith('-') || trimmed.startsWith('*') || trimmed.startsWith('•')) {
      items.push(trimmed.replace(/^[-*•]\s*/, '').trim())
    } else {
      rawLines.push(trimmed)
    }
  }

  const cleanTitle = title.replace(/^#+\s*/, '').replace(/[:*_-]+$/, '').trim()
  const lowerTitle = cleanTitle.toLowerCase()

  if (lowerTitle.includes('book') || lowerTitle.includes('reading')) {
    isBooks = true
  }

  let kind = 'list'
  if (isQuotes) {
    kind = 'quotes'
  } else if (isBooks) {
    kind = 'books'
  } else if (items.length === 0 && rawLines.length > 0) {
    kind = 'paragraph'
  }

  const id = `custom-${lowerTitle.replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || Date.now()}`

  return {
    id,
    title: cleanTitle,
    kind,
    items: items.length > 0 ? items : rawLines,
    body: rawLines.join('\n\n'),
    order,
  }
}

/**
 * Helpers for parsing plain text extracted from PDFs/DOCX files.
 *
 * Raw PDF text has no markdown headings, so "SUMMARY", "EXPERIENCE" and
 * "SKILLS" arrive as ordinary lines. Without normalization every line lands in
 * the header, which is how a phone number ends up in the name and "Redis, AWS"
 * ends up in the location. These helpers detect headings, isolate the name and
 * title, and reject skill lists when looking for a location.
 */
const SECTION_ALIASES = new Set([
  ...Object.keys(CANONICAL_SECTION_KEYS),
  'about me',
  'career objective',
  'employment history',
  'open source',
  'soft skills',
  'awards',
  'honors',
  'honors & awards',
  'honours',
  'honours & awards',
  'achievements',
  'accomplishments',
  'languages',
  'publications',
  'patents',
  'volunteer',
  'volunteering',
  'volunteer experience',
  'activities',
  'extracurricular activities',
  'leadership',
  'positions of responsibility',
  'interests',
  'hobbies',
  'references',
  'coursework',
  'relevant coursework',
  'training',
  'workshops',
  'conferences',
  'contact',
  'personal details',
  'professional background',
  'career history',
  'technical expertise',
  'areas of expertise',
  'expertise',
  'qualifications',
  'academic qualifications',
  'education & training',
  'training & certifications',
  'certifications and training',
  'licenses & certifications',
  'honors and awards',
  'awards & honors',
  'volunteer work',
  'community involvement',
  'professional development',
  'selected projects',
  'technical projects',
])

const SECTION_KEYWORD_RE = /\b(experience|employment|education|academic|project|skill|summar|profile|objective|certificat|licen[cs]e|award|honou?r|achievement|accomplishment|language|publication|patent|volunteer|activit|extracurricular|leadership|responsibilit|interest|hobb|reference|coursework|training|workshop|conference|background|qualification|expertise|competenc|involvement|development)\b/i

const NON_NAME_WORDS = new Set([
  'resume', 'curriculum', 'vitae', 'cv', 'profile', 'summary', 'contact', 'details',
  'email', 'phone', 'mobile', 'address', 'linkedin', 'github', 'portfolio',
  'engineer', 'developer', 'manager', 'analyst', 'designer', 'consultant', 'architect',
  'scientist', 'intern', 'specialist', 'administrator', 'director', 'officer', 'lead',
  'president', 'founder', 'student', 'researcher', 'professor', 'teacher', 'nurse',
  'accountant', 'attorney',
])

const ROLE_WORD_RE = /\b(engineer|developer|manager|analyst|designer|consultant|architect|scientist|intern|specialist|administrator|director|officer|lead|head|president|founder|student|researcher|professor|teacher|nurse|accountant|attorney)\b/i

const LOCATION_SKILL_TOKENS = new Set([
  'aws', 'gcp', 'azure', 'redis', 'react', 'reactjs', 'node', 'nodejs', 'java', 'python',
  'sql', 'mysql', 'postgresql', 'postgres', 'mongodb', 'docker', 'kubernetes',
  'javascript', 'typescript', 'html', 'css', 'tailwind', 'git', 'github', 'linux',
  'figma', 'excel', 'tableau', 'node.js', 'next.js', 'express', 'django', 'flask',
  'spring', 'go', 'rust', 'php', 'ruby', 'swift', 'kotlin', 'flutter', 'firebase',
  'supabase', 'vercel', 'netlify', 'kafka', 'spark', 'hadoop', 'graphql', 'rest',
  'api', 'microservices', 'devops', 'ci/cd', 'jenkins', 'terraform', 'ansible',
])

const COUNTRY_NAMES = new Set([
  'india', 'united states', 'united states of america', 'usa', 'us', 'united kingdom',
  'uk', 'england', 'canada', 'australia', 'germany', 'france', 'netherlands', 'singapore',
  'uae', 'united arab emirates', 'japan', 'china', 'brazil', 'mexico', 'spain', 'italy',
  'poland', 'sweden', 'switzerland', 'ireland', 'new zealand', 'south africa', 'nigeria',
  'kenya', 'pakistan', 'bangladesh', 'sri lanka', 'nepal', 'indonesia', 'malaysia',
  'vietnam', 'philippines', 'south korea', 'korea', 'israel', 'turkey', 'egypt',
])

const US_STATE_CODES = new Set([
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN',
  'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV',
  'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN',
  'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY', 'DC',
])

const US_STATE_NAMES = new Set([
  'alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado', 'connecticut',
  'delaware', 'florida', 'georgia', 'hawaii', 'idaho', 'illinois', 'indiana', 'iowa',
  'kansas', 'kentucky', 'louisiana', 'maine', 'maryland', 'massachusetts', 'michigan',
  'minnesota', 'mississippi', 'missouri', 'montana', 'nebraska', 'nevada', 'new hampshire',
  'new jersey', 'new mexico', 'new york', 'north carolina', 'north dakota', 'ohio',
  'oklahoma', 'oregon', 'pennsylvania', 'rhode island', 'south carolina', 'south dakota',
  'tennessee', 'texas', 'utah', 'vermont', 'virginia', 'washington', 'west virginia',
  'wisconsin', 'wyoming',
])

const EMAIL_RE = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i
const URL_RE = /https?:\/\/[^\s)\]]+/i
const LINKEDIN_RE = /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/([a-zA-Z0-9_-]+)/i
const GITHUB_RE = /(?:https?:\/\/)?(?:www\.)?github\.com\/([a-zA-Z0-9_-]+)/i
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)?\d{3,4}[\s.-]?\d{3,4}(?:[\s.-]?\d{1,4})?/g
const DATE_RANGE_RE = /\b(19|20)\d{2}\s*[-–—]\s*((19|20)\d{2}|present|current)\b/i
const INLINE_DATE_RE = /\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\d{4})\s*[-–—]\s*((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\d{4}|Present|Current)\b/i

const MONTH_INDEX = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
}

function toMonthValue(token = '') {
  const value = String(token).trim()
  const monthYear = value.match(/^([A-Za-z]+)\.?\s+(\d{4})$/)
  if (monthYear) {
    const month = MONTH_INDEX[monthYear[1].slice(0, 3).toLowerCase()]
    if (month) return `${monthYear[2]}-${month}`
  }
  return value
}

function stripFormatting(value) {
  return String(value || '')
    .replace(/^\s*[#*_>-]+\s*/, '')
    .replace(/[*_]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function stripContactBits(value) {
  return stripFormatting(value)
    .replace(new RegExp(EMAIL_RE.source, 'gi'), ' ')
    .replace(new RegExp(URL_RE.source, 'gi'), ' ')
    .replace(PHONE_RE, ' ')
    .replace(/\b(?:linkedin|github|portfolio|email|e-mail|phone|mobile|tel)\b\s*:?/gi, ' ')
    .replace(/[|•·]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function looksLikePersonName(value) {
  const name = stripContactBits(value)
  if (!name || name.length < 2 || name.length > 60) return false
  if (/[@\d]/.test(name)) return false
  if (/https?:|www\.|linkedin|github|\.com/i.test(name)) return false
  const words = name.split(/\s+/).filter(Boolean)
  if (words.length < 2 || words.length > 5) return false
  if (!words.every((word) => /^[A-Za-z][A-Za-z.'’-]*$/.test(word))) return false
  if (words.some((word) => NON_NAME_WORDS.has(word.toLowerCase()))) return false
  return true
}

function looksLikeTitle(value) {
  const title = stripContactBits(value)
  if (!title || title.length > 80) return false
  if (/[@\d]|https?:|linkedin|github/i.test(title)) return false
  return ROLE_WORD_RE.test(title)
}

function isSectionHeading(line) {
  const raw = String(line || '').trim()
  if (!raw || raw.length > 48) return false
  if (/^[-*•●▪◦]/.test(raw)) return false
  if (/[@\d]|https?:|\.(com|org|in)\b/i.test(raw)) return false
  if (/[.!?]$/.test(raw)) return false

  const value = stripFormatting(raw).replace(/[:\s]+$/, '')
  const normalized = value.toLowerCase().replace(/[&/]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!normalized) return false
  if (SECTION_ALIASES.has(normalized)) return true

  // Short heading-like phrases such as "WORK EXPERIENCE" or "Technical Skills".
  const words = normalized.split(' ').filter(Boolean)
  if (words.length <= 5 && SECTION_KEYWORD_RE.test(normalized)) return true
  return false
}

/**
 * Insert `##` before plain-text section headings and normalize bullet glyphs.
 * Returns the input unchanged when it already uses markdown headings.
 */
export function markdownizePlainText(text = '') {
  const source = String(text || '')
  if (!source.trim()) return source
  if (/^##\s+/m.test(source)) return source

  const output = []
  for (const rawLine of source.replace(/\r/g, '').split('\n')) {
    const line = rawLine.replace(/\t/g, ' ').trimEnd()
    const trimmed = line.trim()
    if (isSectionHeading(trimmed)) {
      output.push(`## ${stripFormatting(trimmed).replace(/[:]+$/, '')}`)
      continue
    }
    const bullet = trimmed.match(/^(?:[•●▪◦*·]|-(?!-))\s+(.+)$/)
    if (bullet) {
      output.push(`- ${bullet[1].trim()}`)
      continue
    }
    output.push(line)
  }
  return output.join('\n')
}

function extractNameAndTitle(headerLines, fallbackTitle = '') {
  let name = ''
  let title = ''
  const lines = headerLines.slice(0, 10)

  for (let index = 0; index < lines.length && !name; index += 1) {
    const cleaned = stripFormatting(lines[index]).replace(/^#+\s*/, '')
    const segments = cleaned
      .split(/\s*[|•·]\s*|\s+[–—]\s*|\s*,\s*/)
      .map((segment) => segment.trim())
      .filter(Boolean)

    for (const segment of segments) {
      if (looksLikePersonName(segment)) {
        name = stripContactBits(segment)
        break
      }
    }
    if (!name && looksLikePersonName(cleaned)) {
      name = stripContactBits(cleaned)
    }
    if (name) {
      const possibleTitle = segments.find((segment) => {
        const candidate = stripContactBits(segment)
        return candidate && candidate !== name && looksLikeTitle(candidate)
      })
      if (possibleTitle && !title) title = stripContactBits(possibleTitle)
    }
  }

  if (!name && fallbackTitle) {
    const fallback = fallbackTitle.replace(/^Resume\s*[-–—:]\s*/i, '').trim()
    if (looksLikePersonName(fallback)) name = stripContactBits(fallback)
  }

  if (!title) {
    for (const line of lines) {
      const cleaned = stripContactBits(line)
      if (cleaned && !looksLikePersonName(cleaned) && looksLikeTitle(cleaned)) {
        title = cleaned
        break
      }
    }
  }

  return { name, title }
}

function looksLikeLocation(value, lineIndex) {
  const location = String(value || '').trim()
  if (!location) return false
  if (/[@\d]|https?:|linkedin|github/i.test(location)) return false
  const parts = location.split(',').map((part) => part.trim()).filter(Boolean)
  if (!parts.length || parts.length > 3) return false
  if (parts.some((part) => LOCATION_SKILL_TOKENS.has(part.toLowerCase()))) return false
  if (parts.some((part) => !part || part.length > 40)) return false

  if (parts.length === 1) {
    return lineIndex <= 3 && /^remote$/i.test(parts[0])
  }

  if (parts.length === 2) {
    const [city, region] = parts
    if (COUNTRY_NAMES.has(region.toLowerCase())) return true
    if (US_STATE_CODES.has(region.toUpperCase())) return true
    if (US_STATE_NAMES.has(region.toLowerCase())) return true
    // City, State/Region (common outside the US). Only trust it in the header,
    // and never when either side is a technology name.
    if (lineIndex <= 3) {
      const titleCase = /^[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*$/
      return titleCase.test(city) && titleCase.test(region)
    }
  }

  if (parts.length === 3) {
    return COUNTRY_NAMES.has(parts[2].toLowerCase())
  }

  return false
}

/**
 * Parses contact information from markdown text or headers.
 *
 * Phone numbers are scored instead of taking the first match: numbers on the
 * name/email line win over numbers in dates, IDs or body text.
 */
function extractContactInfo(lines, existingPersonal = {}) {
  const p = {
    name: '',
    title: '',
    email: '',
    phone: '',
    location: '',
    website: '',
    linkedin: '',
    github: '',
    ...existingPersonal,
  }
  const header = lines.slice(0, 12)
  let bestPhone = null

  for (let index = 0; index < header.length; index += 1) {
    const line = header[index]
    const hasEmail = EMAIL_RE.test(line)

    if (!p.email) {
      const match = line.match(EMAIL_RE)
      if (match) p.email = match[1]
    }

    if (!p.linkedin) {
      const match = line.match(LINKEDIN_RE)
      if (match) p.linkedin = match[0].startsWith('http') ? match[0] : `https://${match[0]}`
    }

    if (!p.github) {
      const match = line.match(GITHUB_RE)
      if (match) p.github = match[0].startsWith('http') ? match[0] : `https://${match[0]}`
    }

    if (!p.website) {
      const match = line.match(URL_RE)
      if (match && !match[0].includes('linkedin.com') && !match[0].includes('github.com')) {
        p.website = match[0]
      }
    }

    // Phone: collect candidates and score them later.
    const candidates = line.match(PHONE_RE) || []
    for (const raw of candidates) {
      const digits = (raw.match(/\d/g) || []).length
      if (digits < 10 || digits > 15) continue
      if (DATE_RANGE_RE.test(line) && !raw.trim().startsWith('+')) continue
      if (/\b(19|20)\d{2}\b/.test(raw) && digits <= 10) continue

      let score = 0
      if (index <= 2) score += 2
      if (hasEmail) score += 3
      if (p.name && line.toLowerCase().includes(String(p.name).toLowerCase())) score += 4
      if (raw.trim().startsWith('+')) score += 2
      if (/linkedin|github|https?:/i.test(line)) score -= 5

      if (!bestPhone || score > bestPhone.score) {
        bestPhone = { value: raw.trim(), score }
      }
    }

    if (!p.location) {
      const segments = line
        .split(/\s*[|•·]\s*/)
        .map((segment) => segment.trim())
        .filter(Boolean)
      for (const segment of segments) {
        // A single header line can be "Name, City, Country"; strip the name
        // before testing the location portion.
        const commaParts = segment.split(',').map((part) => part.trim()).filter(Boolean)
        const candidate = commaParts.length >= 2 && looksLikePersonName(commaParts[0])
          ? commaParts.slice(1).join(', ').trim()
          : segment
        if (looksLikeLocation(candidate, index)) {
          p.location = candidate
          break
        }
      }
    }
  }

  if (bestPhone) p.phone = bestPhone.value
  return p
}

/**
 * Parses a markdown string into the canonical structured resume data shape.
 * Lossless round-tripping for templates, editor, and exports.
 *
 * @param {string} markdownText - Raw markdown text
 * @param {string} [fallbackTitle] - Optional fallback title for name
 * @returns {object} Canonical structured resume data
 */
export function markdownToStructured(markdownText = '', fallbackTitle = '') {
  if (!markdownText || typeof markdownText !== 'string') {
    return {
      personal: { name: fallbackTitle || 'My Resume' },
      experience: [],
      education: [],
      projects: [],
      skills: [],
      certifications: [],
      customSections: [],
      sectionOrder: ['education', 'experience', 'projects', 'skills'],
    }
  }

  const normalizedText = markdownizePlainText(markdownText)
  const lines = normalizedText.split(/\r?\n/)
  const headerLines = []
  const sectionBuckets = []
  let currentSection = null

  // 1. Split into top header + section blocks based on ## (H2 headings)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    // Only match ## (H2) for top-level resume sections so ### (H3) remain entry headers
    const headingMatch = line.match(/^##\s+([^#].*)$/)

    if (headingMatch) {
      if (currentSection) {
        sectionBuckets.push(currentSection)
      }
      currentSection = {
        rawTitle: headingMatch[1].trim(),
        key: normalizeHeaderTitle(headingMatch[1]),
        lines: [],
      }
    } else {
      if (currentSection) {
        currentSection.lines.push(line)
      } else {
        headerLines.push(line)
      }
    }
  }
  if (currentSection) {
    sectionBuckets.push(currentSection)
  }

  // 2. Extract Personal Details
  const { name, title } = extractNameAndTitle(headerLines, fallbackTitle)
  const personal = extractContactInfo(headerLines, { name, title })

  // 3. Process each section bucket
  let summary = ''
  let experience = []
  let education = []
  let projects = []
  let skills = []
  let certifications = []
  const customSections = []
  const sectionOrder = []

  sectionBuckets.forEach((bucket, index) => {
    const { key, rawTitle, lines: bLines } = bucket

    switch (key) {
      case 'summary':
        summary = bLines.map((l) => l.trim()).filter(Boolean).join(' ')
        if (!sectionOrder.includes('summary')) sectionOrder.push('summary')
        break

      case 'experience':
        experience = parseExperienceSection(bLines)
        if (!sectionOrder.includes('experience')) sectionOrder.push('experience')
        break

      case 'education':
        education = parseEducationSection(bLines)
        if (!sectionOrder.includes('education')) sectionOrder.push('education')
        break

      case 'projects':
        projects = parseProjectsSection(bLines)
        if (!sectionOrder.includes('projects')) sectionOrder.push('projects')
        break

      case 'skills':
        skills = parseSkillsSection(bLines)
        if (!sectionOrder.includes('skills')) sectionOrder.push('skills')
        break

      case 'certifications':
        certifications = parseCertificationsSection(bLines)
        if (!sectionOrder.includes('certifications')) sectionOrder.push('certifications')
        break

      default: {
        // User custom section
        const cs = parseCustomSection(rawTitle, bLines, index)
        customSections.push(cs)
        if (!sectionOrder.includes(cs.id)) sectionOrder.push(cs.id)
        break
      }
    }
  })

  if (summary) {
    personal.summary = summary
  }

  // Ensure standard sections exist in sectionOrder if they have content
  const standardKeys = ['education', 'experience', 'projects', 'skills', 'certifications']
  standardKeys.forEach((sk) => {
    const hasContent =
      (sk === 'education' && education.length) ||
      (sk === 'experience' && experience.length) ||
      (sk === 'projects' && projects.length) ||
      (sk === 'skills' && skills.length) ||
      (sk === 'certifications' && certifications.length)

    if (hasContent && !sectionOrder.includes(sk)) {
      sectionOrder.push(sk)
    }
  })

  return {
    personal,
    experience,
    education,
    projects,
    skills,
    certifications,
    customSections,
    sectionOrder: sectionOrder.filter((v) => v !== 'summary'), // summary stays lead
  }
}

/**
 * Converts structured resume data back into clean, formatted ATS-friendly Markdown.
 *
 * @param {object} resumeData - Canonical structured resume
 * @returns {string} Clean Markdown
 */
export function structuredToMarkdown(resumeData = {}) {
  const d = resumeData || {}
  const p = d.personal || {}
  let md = ''

  // 1. Header: Name & Contact
  md += `# ${p.name || 'Resume'}\n\n`

  const contact = []
  if (p.email) contact.push(`[${p.email}](mailto:${p.email})`)
  if (p.phone) contact.push(p.phone)
  if (p.location) contact.push(p.location)
  if (p.linkedin) contact.push(`[LinkedIn](${p.linkedin})`)
  if (p.github) contact.push(`[GitHub](${p.github})`)
  if (p.website) contact.push(`[Portfolio](${p.website})`)

  if (contact.length > 0) {
    md += `${contact.join(' | ')}\n\n`
  }

  // 2. Summary
  if (p.summary) {
    md += `## SUMMARY\n\n${p.summary.trim()}\n\n`
  }

  // 3. Section builders
  const sectionBuilders = {
    experience: () => {
      if (!d.experience || !d.experience.length) return ''
      let out = `## EXPERIENCE\n\n`
      d.experience.forEach((e) => {
        const role = e.role || e.title || 'Role'
        const comp = e.company ? ` at ${e.company}` : ''
        out += `### ${role}${comp}\n`
        const meta = [e.period || [e.startDate, e.endDate || (e.current ? 'Present' : '')].filter(Boolean).join(' - '), e.location].filter(Boolean).join(' | ')
        if (meta) out += `${meta}\n`
        if (e.bullets && e.bullets.length) {
          e.bullets.forEach((b) => {
            out += `- ${b}\n`
          })
        }
        out += '\n'
      })
      return out
    },

    education: () => {
      if (!d.education || !d.education.length) return ''
      let out = `## EDUCATION\n\n`
      d.education.forEach((edu) => {
        const inst = edu.institution || edu.school || 'University'
        const deg = edu.degree ? ` - ${edu.degree}` : ''
        const field = edu.field ? ` in ${edu.field}` : ''
        out += `### ${inst}${deg}${field}\n`
        const period = edu.period || [edu.startDate, edu.endDate].filter(Boolean).join(' - ')
        if (period) out += `${period}\n`
        if (edu.gpa) out += `GPA: ${edu.gpa}\n`
        if (edu.highlights && edu.highlights.length) {
          edu.highlights.forEach((h) => {
            out += `- ${h}\n`
          })
        }
        if (edu.description) {
          out += `${edu.description}\n`
        }
        out += '\n'
      })
      return out
    },

    projects: () => {
      if (!d.projects || !d.projects.length) return ''
      let out = `## PROJECTS\n\n`
      d.projects.forEach((proj) => {
        const title = proj.title || proj.name || 'Project'
        out += `### ${title}\n`
        if (proj.link) out += `[Project Link](${proj.link})\n`
        if (proj.techStack && proj.techStack.length) {
          out += `Tech: ${proj.techStack.join(', ')}\n`
        }
        if (proj.description) out += `${proj.description}\n`
        if (proj.bullets && proj.bullets.length) {
          proj.bullets.forEach((b) => {
            out += `- ${b}\n`
          })
        }
        out += '\n'
      })
      return out
    },

    skills: () => {
      if (!d.skills || !d.skills.length) return ''
      let out = `## SKILLS\n\n`
      const byCat = {}
      d.skills.forEach((s) => {
        const rawCat = s.category || 'General'
        const cat = rawCat.replace(/^[*_]+|[*_]+$/g, '').trim() || 'General'
        byCat[cat] = byCat[cat] || []
        byCat[cat].push(s.name || s)
      })

      const cats = Object.keys(byCat)
      if (cats.length === 1 && cats[0] === 'General') {
        out += `${byCat.General.join(', ')}\n\n`
      } else {
        cats.forEach((cat) => {
          out += `- **${cat}**: ${byCat[cat].join(', ')}\n`
        })
        out += '\n'
      }
      return out
    },

    certifications: () => {
      if (!d.certifications || !d.certifications.length) return ''
      let out = `## CERTIFICATIONS\n\n`
      d.certifications.forEach((c) => {
        const name = c.name || 'Certification'
        const issuer = c.issuer ? ` - ${c.issuer}` : ''
        const year = c.year ? ` (${c.year})` : ''
        if (c.url) {
          out += `- [${name}](${c.url})${issuer}${year}\n`
        } else {
          out += `- ${name}${issuer}${year}\n`
        }
      })
      out += '\n'
      return out
    },
  }

  // 4. Emit according to sectionOrder
  const emitted = new Set()
  const customById = new Map((d.customSections || []).map((cs) => [cs.id, cs]))

  const emitKey = (key) => {
    if (emitted.has(key)) return
    emitted.add(key)
    if (sectionBuilders[key]) {
      md += sectionBuilders[key]()
    } else if (customById.has(key)) {
      const cs = customById.get(key)
      md += formatCustomToMd(cs)
    }
  }

  const order = Array.isArray(d.sectionOrder) ? d.sectionOrder : ['education', 'experience', 'projects', 'skills', 'certifications']
  order.forEach(emitKey)

  // Emit remaining standard
  Object.keys(sectionBuilders).forEach(emitKey)

  // Emit remaining custom
  ;(d.customSections || []).forEach((cs) => {
    if (!emitted.has(cs.id)) {
      emitted.add(cs.id)
      md += formatCustomToMd(cs)
    }
  })

  return md.trim() + '\n'
}

function formatCustomToMd(cs) {
  if (!cs || !cs.title) return ''
  let out = `## ${cs.title.toUpperCase()}\n\n`
  if (cs.kind === 'paragraph') {
    out += `${cs.body || ''}\n\n`
  } else if (cs.kind === 'quotes') {
    ;(cs.items || []).forEach((q) => {
      out += `> "${q}"\n\n`
    })
  } else {
    ;(cs.items || []).forEach((item) => {
      out += `- ${item}\n`
    })
    out += '\n'
  }
  return out
}

/**
 * Standard JSON Resume (schema.jsonresume.org) to Canonical Structured Format
 */
function toJsonResumeList(value) {
  if (Array.isArray(value)) return value.filter(Boolean).map((item) => String(item).trim()).filter(Boolean)
  if (typeof value !== 'string') return []
  return value
    .split(/\r?\n|;|•●▪◦/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function toKeywordList(value) {
  if (Array.isArray(value)) return value.filter(Boolean).map((item) => String(item).trim()).filter(Boolean)
  if (typeof value !== 'string') return []
  return value
    .split(/\r?\n|[,;•●▪◦]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

export function jsonResumeToStructured(json) {
  if (!json || typeof json !== 'object') return null
  const b = json.basics || {}
  const location = typeof b.location === 'string'
    ? b.location
    : b.location
    ? [b.location.city, b.location.region, b.location.countryCode].filter(Boolean).join(', ')
    : ''

  const personal = {
    name: b.name || '',
    title: b.label || '',
    email: b.email || '',
    phone: b.phone || '',
    location,
    website: b.url || '',
    summary: b.summary || '',
    photo: b.image || '',
  }

  if (Array.isArray(b.profiles)) {
    b.profiles.forEach((pr) => {
      const net = (pr.network || '').toLowerCase()
      if (net.includes('linkedin')) personal.linkedin = pr.url
      if (net.includes('github')) personal.github = pr.url
    })
  }

  const experience = Array.isArray(json.work)
    ? json.work.map((w) => {
        const highlights = toJsonResumeList(w.highlights)
        return {
          role: w.position || '',
          company: w.name || '',
          location: w.location || '',
          startDate: w.startDate || '',
          endDate: w.endDate || '',
          current: !w.endDate || String(w.endDate).toLowerCase() === 'present',
          bullets: highlights.length ? highlights : w.summary ? [w.summary] : [],
        }
      })
    : []

  const education = Array.isArray(json.education)
    ? json.education.map((edu) => ({
        institution: edu.institution || '',
        // Keep studyType and area separate; the builder/templates render the
        // field next to the degree, so combining them duplicated the text.
        degree: edu.studyType || '',
        field: edu.area || '',
        startDate: edu.startDate || '',
        endDate: edu.endDate || '',
        gpa: edu.score || '',
        highlights: toKeywordList(edu.courses),
      }))
    : []

  const projects = Array.isArray(json.projects)
    ? json.projects.map((pr) => ({
        title: pr.name || '',
        description: pr.description || '',
        link: pr.url || '',
        techStack: toKeywordList(pr.keywords),
        bullets: toJsonResumeList(pr.highlights),
      }))
    : []

  const skills = Array.isArray(json.skills)
    ? json.skills.flatMap((s) => {
        const cat = s.name || 'General'
        const keywords = toKeywordList(s.keywords)
        if (keywords.length) {
          return keywords.map((kw) => ({ name: kw, category: cat, level: s.level || 'Proficient' }))
        }
        return [{ name: cat, category: 'General', level: s.level || 'Proficient' }]
      })
    : []

  const certifications = Array.isArray(json.certificates)
    ? json.certificates.map((c) => ({
        name: c.name || '',
        issuer: c.issuer || '',
        year: c.date || '',
        url: c.url || '',
      }))
    : []

  return {
    personal,
    experience,
    education,
    projects,
    skills,
    certifications,
    customSections: [],
    sectionOrder: ['education', 'experience', 'projects', 'skills', 'certifications'],
  }
}

/**
 * Structured Resume Data to JSON Resume Format
 */
export function structuredToJsonResume(resumeData) {
  const d = resumeData || {}
  const p = d.personal || {}

  const profiles = []
  if (p.linkedin) profiles.push({ network: 'LinkedIn', url: p.linkedin })
  if (p.github) profiles.push({ network: 'GitHub', url: p.github })

  return {
    basics: {
      name: p.name || '',
      label: p.title || '',
      image: p.photo || '',
      email: p.email || '',
      phone: p.phone || '',
      url: p.website || '',
      summary: p.summary || '',
      location: { address: p.location || '' },
      profiles,
    },
    work: (d.experience || []).map((e) => ({
      name: e.company || '',
      position: e.role || '',
      startDate: e.startDate || '',
      endDate: e.endDate || '',
      highlights: e.bullets || [],
    })),
    education: (d.education || []).map((edu) => ({
      institution: edu.institution || '',
      area: edu.field || '',
      studyType: edu.degree || '',
      score: edu.gpa || '',
    })),
    skills: (d.skills || []).map((s) => ({
      name: s.name || s,
      level: s.level || 'Proficient',
    })),
    projects: (d.projects || []).map((pr) => ({
      name: pr.title || '',
      description: pr.description || '',
      highlights: pr.bullets || [],
      keywords: pr.techStack || [],
      url: pr.link || '',
    })),
    certificates: (d.certifications || []).map((c) => ({
      name: c.name || '',
      issuer: c.issuer || '',
      date: c.year || '',
      url: c.url || '',
    })),
  }
}

export default {
  markdownToStructured,
  structuredToMarkdown,
  jsonResumeToStructured,
  structuredToJsonResume,
  normalizeHeaderTitle,
}
