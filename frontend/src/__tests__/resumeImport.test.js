import { describe, expect, it, vi, beforeEach } from 'vitest'

const { generateJson, generate, parseJson } = vi.hoisted(() => ({
  generateJson: vi.fn(),
  generate: vi.fn(),
  parseJson: vi.fn(),
}))
vi.mock('../services/aiGateway', () => ({ generateJson, generate, parseJson }))

import {
  RESUME_IMPORT_SYSTEM_PROMPT,
  normalizeAiResume,
  structureResumeText,
} from '../services/resumeImport'

const RAW = `Anurag Mishra +91-7061633407
anuragm.ug24.cs@nitp.ac.in
Software Engineer
Bengaluru, Karnataka, India

SUMMARY
Final-year computer science student building reliable backend systems.

TECHNICAL SKILLS
Languages: C++, Python, JavaScript
Cloud: AWS, Redis, Docker

EXPERIENCE
Software Engineer Intern
Acme Corp | Jan 2024 - Present
- Built a distributed cache that cut p95 latency by 40%.`

const AI_JSON_RESUME = {
  basics: {
    name: 'Anurag Mishra +91-7061633407',
    label: 'Software Engineer',
    email: 'anuragm.ug24.cs@nitp.ac.in',
    phone: '+91-7061633407',
    location: { city: 'Bengaluru', region: 'Karnataka', countryCode: 'IN' },
    summary: '',
    profiles: [
      { network: 'LinkedIn', url: 'https://linkedin.com/in/anurag3407' },
      { network: 'GitHub', url: 'https://github.com/anurag3407' },
    ],
  },
  work: [
    {
      name: 'Acme Corp',
      position: 'Software Engineer Intern',
      startDate: '2024-01',
      highlights: ['Built a distributed cache that cut p95 latency by 40%.'],
    },
  ],
  education: [],
  projects: [],
  skills: [{ name: 'Languages', keywords: ['C++', 'Python', 'JavaScript'] }],
  certificates: [],
  customSections: [{ title: 'Awards', kind: 'list', items: ['Best intern'] }],
  sectionOrder: ['experience', 'skills', 'custom-awards'],
}

describe('resumeImport — AI structuring contract', () => {
  beforeEach(() => {
    generateJson.mockReset()
    generate.mockReset()
    parseJson.mockReset()
  })

  it('prompt forbids the failure modes seen in the builder import', () => {
    expect(RESUME_IMPORT_SYSTEM_PROMPT).toMatch(/JSON Resume/i)
    expect(RESUME_IMPORT_SYSTEM_PROMPT).toMatch(/Never put a phone number, email, title, URL or location/i)
    expect(RESUME_IMPORT_SYSTEM_PROMPT).toMatch(/Never put a skill, company, degree or comma-separated tech list/i)
    expect(RESUME_IMPORT_SYSTEM_PROMPT).toMatch(/If a value is absent, use "" or \[\]/i)
  })

  it('normalizes a JSON Resume answer and strips contact data from the name', () => {
    const structured = normalizeAiResume(AI_JSON_RESUME)

    expect(structured.personal.name).toBe('Anurag Mishra')
    expect(structured.personal.phone).toBe('+91-7061633407')
    expect(structured.personal.location).toBe('Bengaluru, Karnataka, IN')
    expect(structured.personal.linkedin).toBe('https://linkedin.com/in/anurag3407')
    expect(structured.experience[0].role).toBe('Software Engineer Intern')
    expect(structured.skills[0]).toMatchObject({ name: 'C++', category: 'Languages' })
    expect(structured.customSections[0].title).toBe('Awards')
    expect(structured.sectionOrder).toContain('experience')
  })

  it('rejects skill lists passed as a location', () => {
    const structured = normalizeAiResume({
      basics: { name: 'Anurag Mishra', location: { city: 'Redis', region: 'AWS' } },
      work: [{ position: 'Engineer', name: 'Acme' }],
    })
    expect(structured.personal.location).toBe('')
  })

  it('falls back to the local parser when the AI is unavailable', async () => {
    generateJson.mockRejectedValue(new Error('offline'))

    const { structured, source, error } = await structureResumeText(RAW)
    expect(source).toBe('local')
    expect(error).toBeTruthy()
    expect(structured.personal.name).toBe('Anurag Mishra')
    expect(structured.personal.phone).toBe('+91-7061633407')
    expect(structured.personal.location).toBe('Bengaluru, Karnataka, India')
    expect(structured.experience[0].role).toBe('Software Engineer Intern')
  })

  it('fills fields the model missed from the local parser without overwriting AI values', async () => {
    generateJson.mockResolvedValue(AI_JSON_RESUME)

    const { structured, source } = await structureResumeText(RAW)
    expect(source).toBe('ai')
    // The model left the summary empty; the local recall pass fills it.
    expect(structured.personal.summary).toContain('Final-year computer science student')
    // The model's own name is kept (after contact cleanup).
    expect(structured.personal.name).toBe('Anurag Mishra')
    expect(structured.experience[0].role).toBe('Software Engineer Intern')
  })
})
