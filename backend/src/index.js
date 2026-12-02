// ─── Process-Level Error Handlers ────────────────────────────────────────────

let server;

process.on("unhandledRejection", (reason, promise) => {
  console.error("═══════════════════════════════════════");
  console.error("[UNHANDLED REJECTION] Unhandled promise rejection detected.");
  console.error("Promise:", promise);
  console.error("Reason:", reason instanceof Error ? reason.stack : reason);
  console.error("═══════════════════════════════════════");
  // DO NOT exit — log and continue. The dead promise can't be recovered,
  // but the server should keep running for all other requests.
});

process.on("uncaughtException", (err) => {
  console.error("═══════════════════════════════════════");
  console.error("[UNCAUGHT EXCEPTION] Fatal synchronous error detected.");
  console.error(err.stack || err);
  console.error("Attempting graceful shutdown...");
  console.error("═══════════════════════════════════════");

  // Attempt graceful shutdown: close HTTP server first,
  // then force exit after 5 seconds if shutdown hangs.
  if (server) {
    server.close(() => {
      console.error("[SHUTDOWN] HTTP server closed. Exiting.");
      process.exit(1);
    });
  } else {
    process.exit(1);
  }

  // Force exit if graceful shutdown takes too long
  setTimeout(() => {
    console.error("[SHUTDOWN] Forced exit after timeout.");
    process.exit(1);
  }, 5000).unref();
});

// ─────────────────────────────────────────────────────────────────────────────

import 'dotenv/config';
import express from 'express';
import collaborationRoutes from './routes/collaboration.js';
import roastRoutes from './routes/roast.js';
import portfolioGithubRoutes from './routes/portfolioGithub.js';

import dotenv from "dotenv";
dotenv.config();

import redisManager from './config/redis.js';

import { createServer } from 'http';
import cors from 'cors';
import { cspHeaders } from './middleware/cspHeaders.js';
import helmet from 'helmet';
import compressionMiddleware from './middleware/compression.js';
import rateLimit from 'express-rate-limit';
import searchRoutes from './routes/search.js';
import portfolioRoutes from './routes/portfolio.js';
import uploadRoutes from './routes/upload.js';
import resumeRoutes from './routes/resume.js';
import enhanceRoutes from './routes/enhance.js';
import authRoutes from './routes/auth.js';
import jobsRoutes from './routes/jobsRoute.js';
import salaryRoutes from './routes/salary.js';
import jobTrackerRoutes from './routes/jobTracker.js';
import jobsTrackRoutes from './routes/jobsTrack.js';
import careerProfileRoutes from './routes/careerProfile.js';
import jobAlertRoutes from './routes/jobAlerts.js';
import communityRoutes from './routes/community.js';
import fellowshipRoutes from './routes/fellowships.js';
import interviewRoutes from './routes/interview.js';
import gdprRoutes from './routes/gdpr.js';
import userProfileRoutes from './routes/userProfile.js';
import twoFactorRoutes from './routes/twoFactor.js';
import aiRoutes from './routes/ai.js';
import emailTrackingRoutes from './routes/emailTracking.js';
import repoAnalyzerRoutes from './routes/repoAnalyzer.js';
import projectVisualizerRoutes from './routes/projectVisualizer.route.js';
import adminRoutes from './routes/admin.js';
import bullBoardRoutes from './routes/bullBoard.js';
import webhookRoutes from './routes/webhook.js';

import inputRoutes from './routes/input.route.js';
import recruiterRoutes from './routes/recruiter.routes.js';
import outreachRoutes from './routes/outreach.route.js';
import bugsRoutes from './routes/bugs.js';
import readmeGeneratorRoutes from './routes/readmeGenerator.js';
import subscriptionRoutes from './routes/subscription.js';

import { globalErrorHandler } from './middleware/globalErrorHandler.js';
import {
  metricsMiddleware,
  metricsHandler,
} from "./middleware/metrics.js";

import { initializeSocket } from './config/socket.js';


import swaggerUi from 'swagger-ui-express';
import swaggerSpec from './config/swagger.js';

import { connectDB as baseConnectDB, disconnectDB, checkDBHealth } from './config/database.js';
import { initJobFetcher } from './services/jobFetcher.js';
import JobAlert from './models/JobAlert.model.js';
import { initGitHubSyncCron } from './services/portfolioGitHubSync.js';
import coverLetterRoutes from "./routes/coverLetter.js";

const shouldInitGitHubSyncCron =
  process.env.ENABLE_GITHUB_SYNC_CRON !== 'false' &&
  process.env.NODE_ENV !== 'test';

const connectDB = async (...args) => {
  await baseConnectDB(...args);

  if (shouldInitGitHubSyncCron) {
    initGitHubSyncCron();
  }
};

import {
  scheduleWeeklyDigest,
  initializeDigestQueue,
  startDigestWorker
} from './services/weeklyDigestService.js';
import { startOutreachWorker } from './services/outreachQueue.js';
import { getSafeConfig } from './utils/safeConfig.js';
import { validateEmailConfig } from './utils/emailConfig.js';

// ==========================================================================
// Configuration validation - Check for required API keys (dev only)
// ==========================================================================
if (process.env.NODE_ENV === 'development') {
  if (!process.env.GEMINI_API_KEY) {
    console.warn('⚠️  GEMINI_API_KEY is not configured - AI features will be unavailable.');
    console.warn('   Set GEMINI_API_KEY in your .env file to enable Google Gemini features.');
  }

  if (!process.env.GROQ_API_KEY) {
    console.warn('⚠️  GROQ_API_KEY is not configured - Groq AI provider will not be available.');
  }

  if (!process.env.OPENAI_API_KEY) {
    console.warn('⚠️  OPENAI_API_KEY is not configured - OpenAI provider will not be available.');
  }
}

// Validate and normalize CORS origin URLs
function validateOriginUrl(url) {
  if (!url) return null;
  const trimmed = url.trim();
  try {
    const parsed = new URL(trimmed);
    // Ensure valid protocol
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      console.error(`Invalid protocol in origin URL: ${trimmed}`);
      return null;
    }
    // Ensure no pathname, search, or hash
    if (parsed.pathname !== '/' || parsed.search || parsed.hash) {
      console.error(`Origin URL must have no path, query, or hash: ${trimmed}`);
      return null;
    }
    // Return normalized origin (no trailing slash)
    return `${parsed.protocol}//${parsed.host}`;
  } catch (error) {
    console.error(`Failed to parse origin URL: ${trimmed}`, error.message);
    return null;
  }
}

// Production safety: FRONTEND_URL must be explicitly set and valid in production
if (process.env.NODE_ENV === 'production') {
  if (!process.env.FRONTEND_URL) {
    throw new Error('FRONTEND_URL environment variable must be set in production');
  }
  const validatedFrontendUrl = validateOriginUrl(process.env.FRONTEND_URL);
  if (!validatedFrontendUrl) {
    throw new Error('FRONTEND_URL must be a valid origin URL (scheme://host[:port])');
  }
}

const app = express();

// Ensure DB connection for serverless/Vercel requests
app.use(async (req, res, next) => {
  const path = req.path.toLowerCase();
  const isDbOptional =
    path.startsWith('/api/ai/models') ||
    path.startsWith('/api/ai/validate-key') ||
    path.startsWith('/api/ai/openrouter') ||
    path === '/api/upload' ||
    path === '/api/upload/extract-text' ||
    path === '/health' ||
    path === '/api/health';

  try {
    await connectDB();
    next();
  } catch (err) {
    console.error('Database connection error:', err.message);
    if (isDbOptional) {
      return next();
    }
    res.status(500).json({ 
      success: false, 
      error: 'Database connection error: ' + err.message,
      message: 'Please set MONGODB_URI in your Vercel Environment Variables.'
    });
  }
});

app.use(metricsMiddleware);
app.use(compressionMiddleware);
const httpServer = createServer(app);
const PORT = process.env.PORT || 5000;

// Log a presence-only configuration summary in development only.
// Secrets cannot leak into startup logs or aggregated log output.
if (process.env.NODE_ENV === 'development') {
  console.log('✓ Config summary:', getSafeConfig(process.env, [
    'NODE_ENV',
    'FRONTEND_URL',
    'EMAIL_SERVICE_URL',
    'GEMINI_API_KEY',
    'GROQ_API_KEY',
    'OPENAI_API_KEY',
  ]));
}
// CORS configuration - MUST come before helmet
const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  'https://careerpilotyy.netlify.app',
  validateOriginUrl(process.env.FRONTEND_URL),
].filter(Boolean);

if (process.env.NODE_ENV === 'development') {
  console.log('🔧 Allowed origins:', allowedOrigins);
}

app.use(cors({
  origin: function (origin, callback) {
    if (!origin) return callback(null, true);
    const normalizedOrigin = origin.replace(/\/$/, '');
    if (
      allowedOrigins.includes(normalizedOrigin) ||
      normalizedOrigin.endsWith('.vercel.app') ||
      normalizedOrigin.endsWith('.netlify.app')
    ) {
      callback(null, true);
    } else {
      console.log('❌ CORS blocked origin:', origin, '| Allowed:', allowedOrigins);
      callback(null, false);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-AI-Provider', 'X-AI-Key', 'X-AI-Model', 'X-OpenRouter-Key', 'X-GitHub-Token']
}));

// Helmet security headers - configured to not interfere with CORS
app.use(cspHeaders);
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: [
        "'self'",
        "'unsafe-inline'",
        "https://apis.google.com",
        "https://accounts.google.com",
        "https://www.gstatic.com",
      ],
      styleSrc: [
        "'self'",
        "'unsafe-inline'",
        "https://fonts.googleapis.com",
      ],
      fontSrc: [
        "'self'",
        "https://fonts.gstatic.com",
      ],
      imgSrc: [
        "'self'",
        "data:",
        "blob:",
        "https:",
      ],
      connectSrc: [
        "'self'",
        process.env.FRONTEND_URL || "http://localhost:5173",
        "https://*.supabase.co",
        "wss://*.supabase.co",
        "https://*.appwrite.io",
        "https://*.clerk.accounts.dev",
        "https://clerk.*",
        "https://firebaseapp.com",
        "https://*.googleapis.com",
        "https://*.firebaseio.com",
        "https://identitytoolkit.googleapis.com",
        "wss:",
        "ws:",
      ],
      frameSrc: [
        "'self'",
        "https://accounts.google.com",
      ],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: [],
    },
  },
}));

const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 1000,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, next, options) => {
    const resetTime = req.rateLimit?.resetTime;
    const retryAfterSeconds = resetTime
      ? Math.max(1, Math.ceil((resetTime - Date.now()) / 1000))
      : Math.ceil((options.windowMs || 0) / 1000);

    const headers = {
      'Retry-After': String(retryAfterSeconds),
      'X-RateLimit-Limit': String(options.max),
      'X-RateLimit-Remaining': String(req.rateLimit?.remaining ?? 0),
      'X-RateLimit-Quota': String(options.max)
    };

    if (resetTime) {
      headers['X-RateLimit-Reset'] = String(Math.ceil(resetTime / 1000));
    }

    res.set(headers);
    res.status(options.statusCode).json({
      success: false,
      error: options.message?.error || 'Rate limit exceeded',
      message: options.message
    });
  },
  message: {
    error: 'Too many requests, please try again later.'
  }
});
app.use('/api/', limiter);

// Webhook route needs raw body, mount before express.json()
app.use('/api/webhooks', webhookRoutes);

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

app.get('/health', async (req, res) => {
  const dbHealth = await checkDBHealth();
  const statusCode = dbHealth.ok ? 200 : 503;
  res.status(statusCode).json({
    status: dbHealth.ok ? 'OK' : 'DEGRADED',
    timestamp: new Date().toISOString(),
    database: dbHealth,
  });
});

app.get('/metrics', metricsHandler);

app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.use('/api/auth', authRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/resumes', resumeRoutes);
app.use('/api/enhance', enhanceRoutes);
app.use('/api/roast', roastRoutes);
app.use("/api/cover-letter", coverLetterRoutes);
app.use('/api/fetchjobs', jobsRoutes);
app.use('/api/salary', salaryRoutes);
app.use('/api/job-tracker', jobTrackerRoutes);
app.use('/api/jobs', jobsTrackRoutes);
app.use('/api/career-profile', careerProfileRoutes);
app.use('/api/job-alerts', jobAlertRoutes);
app.use('/api/community', communityRoutes);
app.use('/api/fellowship', fellowshipRoutes);
app.use('/api/interview', interviewRoutes);
app.use("/api/upload", inputRoutes);
app.use("/api/recruiter", recruiterRoutes);
app.use("/api/outreach", outreachRoutes);
app.use("/api/bugs", bugsRoutes);
import('./routes/payments.js').then((module) => {
    app.use('/api/payments', module.default);
    console.log('✅ Payment routes loaded');
}).catch((error) => {
    console.warn('⚠️ Payment routes disabled:', error.message);
});
app.use('/api/collaboration', collaborationRoutes);
app.use('/api/portfolio', portfolioRoutes);
app.use('/api/portfolio/github', portfolioGithubRoutes);
app.use('/api/user-profiles', userProfileRoutes);
app.use('/api/gdpr', gdprRoutes);
app.use('/api/auth/2fa', twoFactorRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/email-tracking', emailTrackingRoutes);
app.use('/api/analyzer', repoAnalyzerRoutes);
app.use('/api/readme-generator', readmeGeneratorRoutes);
app.use('/api/project-visualizer', projectVisualizerRoutes);
app.use('/api/subscription', subscriptionRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/admin/queues', bullBoardRoutes);

app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});
app.use(globalErrorHandler);

const startServer = async () => {
  try {
    // Fail fast in production when email is not configured; warn otherwise.
    // Without this check, missing credentials surface only later as silent
    // send failures.
    const emailStatus = validateEmailConfig(process.env);
    if (emailStatus.enabled) {
      console.log(`📧 ${emailStatus.message}`);
    } else {
      console.warn(`⚠️ ${emailStatus.message}`);
    }

    await connectDB();

    server = httpServer.listen(PORT, () => {
      console.log(`🚀 Server running on port ${PORT}`);
      console.log(`📍 Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`🔗 Frontend URL: ${process.env.FRONTEND_URL || 'http://localhost:5173'}`);
    });



    const allowDevDbMutations = process.env.ALLOW_DEV_DB_MUTATIONS === 'true';
    if (process.env.NODE_ENV === 'development' && allowDevDbMutations) {
      try {
        const testEmail = process.env.DEV_USER_EMAIL || process.env.EMAIL_USER;
        if (testEmail) {
          const result = await JobAlert.updateMany(
            { userEmail: 'dev@example.com' },
            { $set: { userEmail: testEmail } }
          );
          if (result.modifiedCount > 0) {
            console.log(`📧 Updated ${result.modifiedCount} alerts to use email: ${testEmail}`);
          }
        }
      } catch (err) {
        console.warn('⚠️ Could not update dev alert emails:', err.message);
      }
    } else if (process.env.NODE_ENV === 'development' && !allowDevDbMutations) {
      console.info('ℹ️ Skipping dev alert email update (ALLOW_DEV_DB_MUTATIONS is not true)');
    }

    initializeSocket(httpServer);

    try {
      await initJobFetcher();
    } catch (fetcherError) {
      console.warn('⚠️ Job fetcher initialization skipped:', fetcherError.message);
    }

    try {
      const digestQueueReady = await initializeDigestQueue();
      if (digestQueueReady) {
        startDigestWorker();
      }
      scheduleWeeklyDigest();
    } catch (digestError) {
      console.warn(
        '⚠️ Weekly digest scheduler initialization skipped:',
        digestError.message
      );
    }

    try {
      startOutreachWorker();
    } catch (outreachErr) {
      console.warn('⚠️ Outreach worker initialization skipped:', outreachErr.message);
    }

  } catch (error) {
    console.error('❌ Failed to start server:', error.message);
    process.exit(1);
  }
};

if (!process.env.NETLIFY && !process.env.VERCEL) {
  startServer();
} else {
  connectDB().catch(err => console.error('Failed to connect to DB in serverless environment:', err));
}

const shutdown = async (signal) => {
    console.log(`\n📥 Received ${signal}, shutting down gracefully...`);
    await disconnectDB();
    await redisManager.shutdown();
    console.log('👋 Server shutdown complete');
    process.exit(0);
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on("unhandledRejection", (reason) => {
  console.error("❌ UNHANDLED REJECTION:", reason);
});

process.on("uncaughtException", (err) => {
  console.error("❌ UNCAUGHT EXCEPTION:", err);
  httpServer.close();
  redisManager.shutdown().finally(() => process.exit(1));
  setTimeout(() => process.exit(1), 10000).unref();
});

export default app;
