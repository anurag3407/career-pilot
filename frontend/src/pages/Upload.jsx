import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { motion } from 'framer-motion'
import { uploadApi, resumeApi } from '../services/api'
import { structureResumeText } from '../services/resumeImport'
import { structuredToMarkdown } from '../utils/resumeParser'
import Button from '../components/Button'
import DropZone from '../components/DropZone'
import { FileText, Upload as UploadIcon, CheckCircle, Target, BarChart3, Zap, Linkedin, ArrowRight, User, Briefcase, GraduationCap, PlusCircle, TextSelect } from 'lucide-react'
import { Link } from 'react-router-dom'

export default function Upload() {
  const navigate = useNavigate()
  const uploadControllerRef = useRef(null)
  const redirectTimeoutRef = useRef(null)

  const [_file, setFile] = useState(null)
  const [dropzoneKey, setDropzoneKey] = useState(0)
  const [loading, setLoading] = useState(false)
  const [uploadComplete, setUploadComplete] = useState(false)

  const [linkedinUrl, setLinkedinUrl] = useState('')
  const [linkedinLoading, setLinkedinLoading] = useState(false)
  const [linkedinPreview, setLinkedinPreview] = useState(null)
  const [linkedinProfile, setLinkedinProfile] = useState(null)
  const [importing, setImporting] = useState(false)

  const handleFileSelect = async (selectedFile) => {
    setFile(selectedFile)
    setLoading(true)
    const controller = new AbortController()
    uploadControllerRef.current = controller

    try {
      // Upload and extract text
      const response = await uploadApi.uploadPdf(selectedFile, { signal: controller.signal })
      const extractedText = response.data?.extractedText
      if (!extractedText || !extractedText.trim()) {
        throw new Error('Could not extract text from this PDF.')
      }

      // Structure the extracted text so the saved resume opens with clean
      // fields (not a raw text blob) and the builder/editor can edit it.
      const { structured, source } = await structureResumeText(extractedText, {
        fileName: selectedFile.name,
        signal: controller.signal,
      })

      const hasStructuredContent = Boolean(
        structured?.personal?.name ||
        structured?.experience?.length ||
        structured?.education?.length ||
        structured?.skills?.length ||
        structured?.projects?.length
      )

      // Create resume automatically. If neither AI nor the local parser found
      // a usable structure, preserve the extracted text rather than saving an
      // empty document.
      const resumeTitle = `Resume - ${new Date().toLocaleDateString()}`
      const resumeResponse = await resumeApi.create(
        {
          originalText: hasStructuredContent ? structuredToMarkdown(structured) : extractedText,
          ...(hasStructuredContent ? { structuredData: structured } : {}),
          title: resumeTitle,
          source: 'upload',
          ...(response.data?.pdfUrl ? { pdfUrl: response.data.pdfUrl } : {})
        },
        { signal: controller.signal }
      )

      const createdId = resumeResponse?.data?.id || resumeResponse?.resume?.id || resumeResponse?.id
      if (!createdId) {
        throw new Error('Resume was parsed, but saving it failed. Please try again.')
      }

      setUploadComplete(true)
      toast.success(
        source === 'ai'
          ? 'Resume parsed and structured with AI!'
          : 'Resume uploaded successfully!'
      )

      // Land on the always-available View page; AI enhancement is one click
      // away and is only offered when its backend is deployed.
      redirectTimeoutRef.current = setTimeout(() => {
        navigate(`/resume/${createdId}`)
      }, 1500)

    } catch (error) {
      if (error.name === 'AbortError') {
        toast('Upload cancelled')
        return
      }
      const message = error.response?.data?.error || error.message || 'Failed to upload resume'
      toast.error(message)
      setFile(null)
      setDropzoneKey((k) => k + 1)
    } finally {
      setLoading(false)
      uploadControllerRef.current = null
    }
  }

  const handleCancelUpload = () => {
    uploadControllerRef.current?.abort()
    if (redirectTimeoutRef.current) {
      clearTimeout(redirectTimeoutRef.current)
      redirectTimeoutRef.current = null
    }
    setLoading(false)
    setUploadComplete(false)
    setFile(null)
    setDropzoneKey((k) => k + 1)
  }

  useEffect(() => {
    return () => {
      uploadControllerRef.current?.abort()
      if (redirectTimeoutRef.current) {
        clearTimeout(redirectTimeoutRef.current)
      }
    }
  }, [])

  const normalizeLinkedInUrl = (raw) => {
    let url = raw.trim()
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = `https://${url}`
    }
    return url
  }

  const handleLinkedinPreview = async () => {
    if (!linkedinUrl.trim()) return toast.error('Please enter a LinkedIn profile URL')
    const url = normalizeLinkedInUrl(linkedinUrl)
    if (!url.includes('linkedin.com/in/')) {
      return toast.error('Please enter a valid LinkedIn profile URL (linkedin.com/in/...)')
    }
    setLinkedinLoading(true)
    setLinkedinPreview(null)
    setLinkedinProfile(null)
    try {
      const res = await resumeApi.previewLinkedIn(url)
      setLinkedinPreview(res.preview)
      setLinkedinProfile(res.profile)
    } catch (err) {
      toast.error(err.message || 'Failed to load LinkedIn profile')
    } finally {
      setLinkedinLoading(false)
    }
  }

  const handleLinkedinImport = async () => {
    setImporting(true)
    try {
      const res = await resumeApi.importLinkedIn(normalizeLinkedInUrl(linkedinUrl), linkedinProfile)
      toast.success('LinkedIn profile imported!')
      navigate(`/resume/${res.data._id || res.data.id}`)
    } catch (err) {
      toast.error(err.message || 'Failed to import profile')
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 right-0 w-96 h-96 bg-orange-500/10 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 left-0 w-96 h-96 bg-pink-500/10 rounded-full blur-3xl" />
      </div>

      <div className="relative max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-8 text-center"
        >
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-orange-500/10 border border-orange-500/20 text-orange-400 text-sm mb-4">
            <UploadIcon className="w-4 h-4" />
            AI-Powered Resume Enhancement
          </div>
          <h1 className="text-4xl font-bold text-foreground mb-4">Upload Your Resume</h1>
          <p className="text-muted-foreground max-w-xl mx-auto">
            Upload your PDF resume to get instant ATS score analysis and AI-powered improvements tailored to your target job role
          </p>
        </motion.div>

        {/* Features Preview */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="grid md:grid-cols-3 gap-4 mb-8"
        >
          <div className="bg-background/50 border border-border rounded-xl p-4 flex items-center gap-3">
            <div className="w-10 h-10 bg-primary/20 rounded-lg flex items-center justify-center shrink-0">
              <Target className="w-5 h-5 text-primary" />
            </div>
            <div>
              <p className="text-foreground font-medium text-sm">ATS Score</p>
              <p className="text-muted-foreground text-xs">Get your compatibility score</p>
            </div>
          </div>
          <div className="bg-background/50 border border-border rounded-xl p-4 flex items-center gap-3">
            <div className="w-10 h-10 bg-purple-500/20 rounded-lg flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5 text-purple-400" />
            </div>
            <div>
              <p className="text-foreground font-medium text-sm">Detailed Analysis</p>
              <p className="text-muted-foreground text-xs">See what to improve</p>
            </div>
          </div>
          <div className="bg-background/50 border border-border rounded-xl p-4 flex items-center gap-3">
            <div className="w-10 h-10 bg-green-500/20 rounded-lg flex items-center justify-center shrink-0">
              <Zap className="w-5 h-5 text-green-400" />
            </div>
            <div>
              <p className="text-foreground font-medium text-sm">AI Enhancement</p>
              <p className="text-muted-foreground text-xs">One-click optimization</p>
            </div>
          </div>
        </motion.div>

        {/* Alternative Methods */}
        {!uploadComplete && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 }}
            className="grid md:grid-cols-2 gap-6 mb-8"
          >
            <Link to="/resume-builder" className="group p-6 rounded-xl bg-background/50 border border-border hover:border-primary/50 transition-all flex flex-col items-center text-center">
              <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                <PlusCircle className="w-6 h-6 text-primary" />
              </div>
              <h3 className="text-lg font-semibold text-foreground mb-2">Create from Scratch</h3>
              <p className="text-sm text-muted-foreground">Use our step-by-step builder to create a professional resume.</p>
            </Link>
            <Link to="/text-to-resume" className="group p-6 rounded-xl bg-background/50 border border-border hover:border-primary/50 transition-all flex flex-col items-center text-center">
              <div className="w-12 h-12 bg-secondary/10 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                <TextSelect className="w-6 h-6 text-secondary-foreground" />
              </div>
              <h3 className="text-lg font-semibold text-foreground mb-2">Paste Text</h3>
              <p className="text-sm text-muted-foreground">Convert raw text or an old resume into a structured format using AI.</p>
            </Link>
          </motion.div>
        )}

        {/* Upload Section */}
        {!uploadComplete ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="rounded-xl bg-background/50 border border-border p-8"
          >
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 bg-primary/20 rounded-lg flex items-center justify-center">
                <FileText className="w-5 h-5 text-primary" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-foreground">Select PDF File</h2>
                <p className="text-sm text-muted-foreground">We'll extract and analyze your resume automatically</p>
              </div>
            </div>

            <DropZone
              key={dropzoneKey}
              onFileSelect={handleFileSelect}
              disabled={loading}
              maxSizeMB={5}
              multiple={false}
            />

            {loading && (
              <div className="flex flex-col items-center gap-4 mt-6 animate-pulse">
                {/* Progress bar skeleton */}
                <div className="w-full h-2 rounded-full bg-muted-foreground/20 overflow-hidden">
                  <div className="h-full w-2/3 rounded-full bg-primary/40" />
                </div>
                {/* File info skeleton */}
                <div className="flex items-center gap-3 w-full px-4 py-3 rounded-xl bg-muted border border-border">
                  <div className="w-10 h-10 rounded-lg bg-muted-foreground/20 flex-shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-2/5 rounded bg-muted-foreground/20" />
                    <div className="h-3 w-1/3 rounded bg-muted-foreground/15" />
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">Extracting text and preparing analysis…</p>
                <Button variant="outline" size="sm" onClick={handleCancelUpload}>
                  Cancel upload
                </Button>
              </div>
            )}
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="rounded-xl bg-background/50 border border-green-500/30 p-8 text-center"
          >
            <div className="inline-flex items-center justify-center w-16 h-16 bg-green-500/20 rounded-full mb-4">
              <CheckCircle className="w-8 h-8 text-green-400" />
            </div>
            <h2 className="text-xl font-semibold text-foreground mb-2">Resume Uploaded Successfully!</h2>
            <p className="text-muted-foreground mb-4">Redirecting to ATS analysis...</p>
            <div className="flex justify-center gap-1">
              {[0, 1, 2].map((i) => (
                <motion.div
                  key={i}
                  animate={{
                    scale: [1, 1.2, 1],
                    opacity: [0.5, 1, 0.5]
                  }}
                  transition={{
                    duration: 1,
                    repeat: Infinity,
                    delay: i * 0.2
                  }}
                  className="w-2 h-2 bg-green-500 rounded-full"
                />
              ))}
            </div>
          </motion.div>
        )}

        {/* LinkedIn Import */}
        {!uploadComplete && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25 }}
            className="mt-6 rounded-xl bg-background/50 border border-border p-6"
          >
            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 bg-sky-500/20 rounded-lg flex items-center justify-center">
                <Linkedin className="w-5 h-5 text-sky-400" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-foreground">Import from LinkedIn</h2>
                <p className="text-sm text-muted-foreground">Paste your public LinkedIn profile URL to auto-fill your resume</p>
              </div>
            </div>

            <div className="flex gap-3">
              <input
                type="text"
                value={linkedinUrl}
                onChange={(e) => {
                  setLinkedinUrl(e.target.value)
                  setLinkedinPreview(null)
                  setLinkedinProfile(null)
                }}
                placeholder="https://linkedin.com/in/your-profile"
                className="flex-1 px-4 py-2.5 rounded-lg bg-muted/50 border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all duration-200 text-sm"
              />
              <Button
                variant="secondary"
                onClick={handleLinkedinPreview}
                loading={linkedinLoading}
                disabled={!linkedinUrl.trim() || linkedinLoading}
              >
                Preview
              </Button>
            </div>

            {/* Preview card */}
            {linkedinPreview && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-5 rounded-xl border border-sky-500/20 bg-sky-500/5 p-5"
              >
                <div className="flex items-start gap-4 mb-4">
                  <div className="w-12 h-12 rounded-full bg-gradient-to-br from-primary to-secondary flex items-center justify-center shrink-0">
                    <span className="text-primary-foreground font-bold text-lg">
                      {linkedinPreview.name?.charAt(0)?.toUpperCase() || '?'}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-foreground font-semibold text-base">{linkedinPreview.name}</h3>
                    {linkedinPreview.headline && (
                      <p className="text-sky-600 dark:text-sky-400 text-sm mt-0.5">{linkedinPreview.headline}</p>
                    )}
                    {linkedinPreview.location && (
                      <p className="text-muted-foreground text-xs mt-0.5">{linkedinPreview.location}</p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 text-sm text-muted-foreground mb-4">
                  {linkedinPreview.experienceCount > 0 && (
                    <span className="flex items-center gap-1.5">
                      <Briefcase className="w-4 h-4 text-muted-foreground" />
                      {linkedinPreview.experienceCount} experience {linkedinPreview.experienceCount === 1 ? 'entry' : 'entries'}
                    </span>
                  )}
                  {linkedinPreview.educationCount > 0 && (
                    <span className="flex items-center gap-1.5">
                      <GraduationCap className="w-4 h-4 text-muted-foreground" />
                      {linkedinPreview.educationCount} education {linkedinPreview.educationCount === 1 ? 'entry' : 'entries'}
                    </span>
                  )}
                  {linkedinPreview.skills?.length > 0 && (
                    <span className="flex items-center gap-1.5">
                      <User className="w-4 h-4 text-muted-foreground" />
                      {linkedinPreview.skills.length} skills
                    </span>
                  )}
                </div>

                {linkedinPreview.skills?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-5">
                    {linkedinPreview.skills.slice(0, 8).map((skill, i) => (
                      <span
                        key={i}
                        className="px-2.5 py-1 bg-sky-500/10 border border-sky-500/20 text-sky-600 dark:text-sky-400 rounded-full text-xs font-medium"
                      >
                        {skill}
                      </span>
                    ))}
                    {linkedinPreview.skills.length > 8 && (
                      <span className="px-2.5 py-1 text-muted-foreground text-xs">
                        +{linkedinPreview.skills.length - 8} more
                      </span>
                    )}
                  </div>
                )}

                <Button
                  variant="gradient"
                  onClick={handleLinkedinImport}
                  loading={importing}
                  className="w-full"
                >
                  <ArrowRight className="w-4 h-4 mr-1.5" />
                  Import & Enhance with AI
                </Button>
              </motion.div>
            )}
          </motion.div>
        )}

        {/* How it works */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.3 }}
          className="mt-12"
        >
          <h3 className="text-lg font-semibold text-foreground mb-6 text-center">How It Works</h3>
          <div className="grid md:grid-cols-3 gap-6">
            <div className="text-center">
              <div className="w-10 h-10 bg-primary rounded-full flex items-center justify-center mx-auto mb-3 text-foreground font-bold">1</div>
              <h4 className="text-foreground font-medium mb-1">Upload Resume</h4>
              <p className="text-muted-foreground text-sm">Upload your PDF resume file</p>
            </div>
            <div className="text-center">
              <div className="w-10 h-10 bg-primary rounded-full flex items-center justify-center mx-auto mb-3 text-foreground font-bold">2</div>
              <h4 className="text-foreground font-medium mb-1">Get ATS Score</h4>
              <p className="text-muted-foreground text-sm">See how your resume scores for your target job</p>
            </div>
            <div className="text-center">
              <div className="w-10 h-10 bg-primary rounded-full flex items-center justify-center mx-auto mb-3 text-foreground font-bold">3</div>
              <h4 className="text-foreground font-medium mb-1">Improve with AI</h4>
              <p className="text-muted-foreground text-sm">One-click AI enhancement based on analysis</p>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  )
}
