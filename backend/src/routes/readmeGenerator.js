import express from 'express';
import { verifyToken } from '../middleware/auth.js';
import { extractAIProvider } from '../middleware/aiKey.js';
import { fetchGitHubProfile } from '../services/githubImporter.js';

const router = express.Router();

// ---------------------------------------------------------------------------
// README Templates — detailed prompt directives based on top GitHub profiles
// ---------------------------------------------------------------------------
export const TEMPLATES = {
  minimal: {
    id: 'minimal',
    name: 'Minimal Clean',
    description: 'Elegant, whitespace-driven layout. Less is more.',
    promptDirective: `Use a MINIMAL CLEAN style inspired by the best minimal GitHub profiles. Structure:

1. HEADER: A single centered line with the developer's name in an <h1> tag, followed by a one-line role/tagline in italics. No banners, no GIFs.

2. ABOUT: A short 2-3 sentence paragraph. No bullet points. Conversational but professional tone. Mention current focus and one personal detail.

3. TECH STACK: A single centered row of shields.io flat-style badges (style=flat-square) for their top 5-6 languages/tools. Use accurate brand colors. Example format:
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)

4. SELECTED WORK: A clean markdown table with columns: Project | Description | Tech. List their top 3 repos with one-line descriptions. Link project names to the repo URLs.

5. STATS: A single centered GitHub stats card with the "transparent" theme and hide_border=true:
![Stats](https://github-readme-stats.vercel.app/api?username=USERNAME&theme=transparent&hide_border=true&show_icons=true&count_private=true)

6. FOOTER: A single centered line: "Reach me at" followed by one email badge (style=flat-square, logo=gmail).

Rules: No emojis anywhere. Use <div align="center"> for centering. Use <br> for spacing between sections. Keep total under 50 lines. Maximum whitespace, minimum noise. The aesthetic is "Swiss design" — typography and space do the work.`,
  },
  developer: {
    id: 'developer',
    name: 'Developer Pro',
    description: 'The gold standard: animated header, categorized badges, full stats dashboard.',
    promptDirective: `Use a DEVELOPER PRO style — this is the most popular GitHub profile format. Structure:

1. ANIMATED HEADER (centered):
[![Typing SVG](https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=28&duration=3000&pause=1000&color=58A6FF&center=true&vCenter=true&width=600&lines=Hi+there+%F0%9F%91%8B+I'm+NAME;FULLSTACK_ROLE;LOCATION_BASED)](https://git.io/typing-svg)
Replace NAME, ROLE, LOCATION with actual data. Use %20 for spaces, %F0%9F%91%8B for 👋.

2. SNAKE/CONTRIBUTION BANNER (optional, centered):
![snake gif](https://github.com/USERNAME/USERNAME/blob/output/github-contribution-grid-snake.svg)
Add an HTML comment: <!-- To enable: add a GitHub Action workflow to generate this -->

3. ABOUT ME section with emoji bullet points:
- 🔭 Currently working on: [project/role]
- 🌱 Currently learning: [tech]
- 👯 Looking to collaborate on: [type]
- 💬 Ask me about: [expertise areas]
- 📫 How to reach me: [email/social]
- ⚡ Fun fact: [something personal]

4. TECH STACK — grouped by category with <h3> subheaders and shields.io for-the-badge style badges:
### Languages
![Python](https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white)
### Frontend
![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
### Backend
![Node.js](https://img.shields.io/badge/Node.js-43853D?style=for-the-badge&logo=node.js&logoColor=white)
### Tools & Platforms
![Git](https://img.shields.io/badge/Git-F05032?style=for-the-badge&logo=git&logoColor=white)
Group their actual top languages into appropriate categories. Include 12-18 badges total.

5. GITHUB STATS DASHBOARD (centered, side by side using HTML table or <p> with two <img> tags):
<p align="center">
  <img src="https://github-readme-stats.vercel.app/api?username=USERNAME&show_icons=true&theme=radical&count_private=true" width="49%" />
  <img src="https://streak-stats.demolab.com/?user=USERNAME&theme=radical" width="49%" />
</p>
<p align="center">
  <img src="https://github-readme-stats.vercel.app/api/top-langs/?username=USERNAME&layout=compact&theme=radical" width="40%" />
</p>

6. TROPHIES (centered):
![trophy](https://github-profile-trophy.vercel.app/?username=USERNAME&theme=radical&column=7&margin-w=8)

7. VISITOR COUNTER (centered, at the very bottom):
![visitors](https://komarev.com/ghpvc/?username=USERNAME&label=Profile%20views&color=0e75b6&style=flat)

Use emojis for section headers (## 🛠️ Tech Stack, ## 📊 GitHub Stats, etc.). Make it visually rich and information-dense.`,
  },
  creative: {
    id: 'creative',
    name: 'Creative Portfolio',
    description: 'Bold personality, visual flair, and memorable first impressions.',
    promptDirective: `Use a CREATIVE style that makes people stop scrolling. Structure:

1. BANNER: A large centered header using HTML:
<h1 align="center">Hey there! I'm NAME 🎨</h1>
<h3 align="center">WITTY_TAGLINE_HERE</h3>
Followed by a centered GIF or animated divider:
<img src="https://media.giphy.com/media/hvRJCLFzcasrR4ia7z/giphy.gif" width="25px">

2. INTRO: A short punchy paragraph (2-3 sentences) written in first person with personality. Not corporate. Show voice.

3. WHAT I DO: Use a <table> with emoji icons for visual flair:
| | What I Do |
|---|---|
| 💻 | Build full-stack apps with [tech] |
| 🎨 | Design [things] |
| 📝 | Write about [topics] |

4. FEATURED PROJECTS: For each of their top 3-4 repos, create a mini-card:
### 🚀 ProjectName
> One-line description from the repo

**Stack:** badge1 badge2 badge3 | ⭐ Stars | [Live Demo](link) | [Source](link)

5. TECH ARSENAL: A centered grid of shields.io for-the-badge badges. Group loosely but don't over-categorize. Include 10-15 badges with accurate brand colors.

6. STATS with a fun theme:
<p align="center">
  <img src="https://github-readme-stats.vercel.app/api?username=USERNAME&show_icons=true&theme=synthwave&count_private=true" width="49%" />
  <img src="https://streak-stats.demolab.com/?user=USERNAME&theme=synthwave" width="49%" />
</p>

7. LET'S CONNECT: Centered social badges with real URLs:
<p align="center">
<a href="LINKEDIN_URL"><img src="https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white" /></a>
<a href="TWITTER_URL"><img src="https://img.shields.io/badge/Twitter-1DA1F2?style=for-the-badge&logo=twitter&logoColor=white" /></a>
<a href="mailto:EMAIL"><img src="https://img.shields.io/badge/Gmail-D14836?style=for-the-badge&logo=gmail&logoColor=white" /></a>
</p>

8. FOOTER: A fun random quote badge:
![Quote](https://quotes-github-readme.vercel.app/api?type=horizontal&theme=dark)

Use emojis liberally. Be expressive. The vibe is "creative developer who has fun with code."`,
  },
  academic: {
    id: 'academic',
    name: 'Academic / Research',
    description: 'Formal, structured, publication-ready layout for researchers.',
    promptDirective: `Use an ACADEMIC/RESEARCH style. Formal tone, no emojis, structured like a CV. Structure:

1. HEADER:
# Full Name, Ph.D. (or appropriate credentials)
**[Position] | [Institution/Lab]**
[Location] | [Email] | [Website]

2. RESEARCH INTERESTS:
A 2-3 sentence paragraph describing research focus areas. Use formal academic language.

3. PUBLICATIONS:
## Publications
Use a numbered list with proper academic citation format:
1. **Paper Title** — Author1, Author2, Author3. *Venue/Journal*, Year. [Paper](link) | [Code](link) | [DOI](link)

If no publications data available, create 3 placeholder entries with the format shown and add an HTML comment: <!-- Replace with your actual publications -->

4. TEACHING:
## Teaching
- **Course Name** — Role (TA/Instructor/Guest Lecturer), Institution, Semester

5. SKILLS & TOOLS:
## Technical Skills
Use a definition-list style:
- **Languages:** Python, R, MATLAB, LaTeX
- **ML/DL:** PyTorch, TensorFlow, scikit-learn
- **Data:** Pandas, NumPy, SQL, Spark
- **Tools:** Git, Docker, SLURM, Jupyter

6. EDUCATION:
## Education
- **Ph.D. in [Field]** — University, Year
- **M.S. in [Field]** — University, Year
- **B.S. in [Field]** — University, Year

7. STATS (subtle, at the bottom):
<p align="center">
  <img src="https://github-readme-stats.vercel.app/api?username=USERNAME&show_icons=true&theme=default&hide_border=true&count_private=true" width="45%" />
</p>

8. CONTACT:
## Contact
- Email: [email]
- ORCID: [0000-0000-0000-0000]
- Google Scholar: [Profile](link)
- Lab Website: [URL]

No emojis. Use ## headers. Keep it clean, formal, and scannable. Think "academic CV meets GitHub."`,
  },
  startup: {
    id: 'startup',
    name: 'Startup Founder',
    description: 'Impact-driven, metrics-focused layout for builders and founders.',
    promptDirective: `Use a STARTUP FOUNDER style. Bold, confident, metrics-driven. Structure:

1. HEADER (centered):
<h1 align="center">NAME 🚀</h1>
<p align="center"><strong>ONE_LINE_MISSION_STATEMENT</strong></p>
<p align="center"><em>Building @ CurrentCompany — TAGLINE</em></p>

2. CURRENTLY BUILDING:
## 🏗️ Currently Building
**[Product Name]** — One paragraph pitch (2-3 sentences). What problem it solves, who it's for, and current traction.

3. PREVIOUSLY:
## ⏪ Previously
Use a timeline format:
- **2023-Present** — Founder & CEO @ [Company] | [One-line description]
- **2021-2023** — [Role] @ [Company] | [One-line description]
- **2019-2021** — [Role] @ [Company] | [One-line description]

4. METRICS THAT MATTER:
## 📈 By the Numbers
Use a centered table:
| Metric | Value |
|--------|-------|
| Users Served | [X]+ |
| GitHub Stars | [from data] |
| Repos Built | [from data] |
| Years Coding | [estimate] |

5. TECH STACK (compact, one centered row):
## 🛠️ Tech I Use
A single row of 8-10 shields.io for-the-badge badges for their primary tools.

6. SPEAKING & WRITING:
## 🎤 Speaking & Writing
- 📝 [Blog Post Title](link) — Publication, Year
- 🎙️ [Talk Title](link) — Conference, Year
- 📰 Featured in [Publication](link)

If no data, create 2-3 placeholder entries with HTML comments.

7. STATS:
<p align="center">
  <img src="https://github-readme-stats.vercel.app/api?username=USERNAME&show_icons=true&theme=dark&count_private=true" width="49%" />
  <img src="https://streak-stats.demolab.com/?user=USERNAME&theme=dark" width="49%" />
</p>

8. CTA:
## 🤝 Let's Talk
<p align="center">
<a href="mailto:EMAIL"><img src="https://img.shields.io/badge/Email-D14836?style=for-the-badge&logo=gmail&logoColor=white" /></a>
<a href="LINKEDIN"><img src="https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white" /></a>
<a href="CALENDLY"><img src="https://img.shields.io/badge/Schedule-00A2FF?style=for-the-badge&logo=calendly&logoColor=white" /></a>
</p>

Use 🚀📈🏗️ emojis sparingly for section headers. Tone: confident, builder-energy, ship-fast.`,
  },
  devops: {
    id: 'devops',
    name: 'DevOps / SRE',
    description: 'Terminal aesthetics, infrastructure badges, uptime vibes.',
    promptDirective: `Use a DEVOPS/SRE style with terminal aesthetics. Structure:

1. TERMINAL HEADER:
\`\`\`
$ whoami
NAME — DevOps/SRE Engineer
$ cat /etc/location
LOCATION
$ uptime
KEEP_CODING_SINCE years and counting...
\`\`\`

2. ABOUT (styled as terminal output):
## 🖥️ About Me
\`\`\`yaml
role: DevOps/SRE Engineer
company: COMPANY
focus: [CI/CD, Cloud Infrastructure, Kubernetes, Automation]
philosophy: "Automate everything. Monitor everything. Blame nothing."
\`\`\`

3. INFRASTRUCTURE STACK — grouped with shields.io for-the-badge badges:
### ☁️ Cloud & Platforms
![AWS](https://img.shields.io/badge/AWS-232F3E?style=for-the-badge&logo=amazon-aws&logoColor=white)
![GCP](https://img.shields.io/badge/GCP-4285F4?style=for-the-badge&logo=google-cloud&logoColor=white)
### 🐳 Containers & Orchestration
![Docker](https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white)
![Kubernetes](https://img.shields.io/badge/Kubernetes-326CE5?style=for-the-badge&logo=kubernetes&logoColor=white)
### ⚙️ CI/CD & IaC
![Jenkins](https://img.shields.io/badge/Jenkins-D24939?style=for-the-badge&logo=jenkins&logoColor=white)
![Terraform](https://img.shields.io/badge/Terraform-7B42BC?style=for-the-badge&logo=terraform&logoColor=white)
### 📊 Monitoring & Observability
![Prometheus](https://img.shields.io/badge/Prometheus-E6522C?style=for-the-badge&logo=prometheus&logoColor=white)
![Grafana](https://img.shields.io/badge/Grafana-F46800?style=for-the-badge&logo=grafana&logoColor=white)

Include 15-20 badges based on their actual tech. Group into: Cloud, Containers, CI/CD, IaC, Monitoring, Scripting.

4. CERTIFICATIONS:
## 📜 Certifications
A row of badge-style entries:
![AWS SA](https://img.shields.io/badge/AWS-Solutions_Architect-FF9900?style=for-the-badge&logo=amazon-aws)
![CKA](https://img.shields.io/badge/CKA-Certified-326CE5?style=for-the-badge&logo=kubernetes)

5. HOMELAB / SIDE PROJECTS:
## 🔧 Homelab & Projects
For top repos: name, one-line description, tech badges, star count.

6. PHILOSOPHY:
> "Hope is not a strategy. Automation is." — Every SRE ever

7. STATS (dark theme):
<p align="center">
  <img src="https://github-readme-stats.vercel.app/api?username=USERNAME&show_icons=true&theme=dark&count_private=true" width="49%" />
  <img src="https://streak-stats.demolab.com/?user=USERNAME&theme=dark" width="49%" />
</p>

8. STATUS FOOTER:
## 🟢 Status
| Service | Status |
|---------|--------|
| Motivation | ✅ Operational |
| Coffee Intake | ⚠️ Elevated |
| Prod Incidents | ✅ Zero this week |

Use monospace code blocks, terminal aesthetics, and 🖥️⚙️🐳 emojis. The vibe is "I keep the lights on."`,
  },
  datascience: {
    id: 'datascience',
    name: 'Data Scientist / ML',
    description: 'Analytics-driven layout with models, notebooks, and research focus.',
    promptDirective: `Use a DATA SCIENTIST/ML ENGINEER style. Structure:

1. HEADER:
<h1 align="center">📊 NAME</h1>
<h3 align="center">Data Scientist | ML Engineer | Turning data into decisions</h3>

2. ABOUT:
## 🧠 About Me
A 3-4 sentence paragraph about their ML/AI focus, current work, and what excites them about data. Mention specific domains if known (NLP, CV, RecSys, etc.).

3. RESEARCH FOCUS:
## 🔬 Research Focus
Bullet points of specific ML/AI areas:
- Natural Language Processing (Transformers, LLMs)
- Computer Vision (Object Detection, Segmentation)
- MLOps & Model Deployment
(Adapt to their actual repos/languages)

4. FEATURED PROJECTS (as cards):
## 🚀 Featured Projects
For each top repo, create:
### [Repo Name](link)
> Description from repo

**Type:** [Model/Pipeline/Tool] | **Stack:** ![Python](badge) ![PyTorch](badge) | ⭐ [stars]

5. TECH STACK — grouped:
## 🛠️ Tech Stack
### Languages
![Python](https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white)
![R](https://img.shields.io/badge/R-276DC3?style=for-the-badge&logo=r&logoColor=white)
### ML Frameworks
![PyTorch](https://img.shields.io/badge/PyTorch-EE4C2C?style=for-the-badge&logo=pytorch&logoColor=white)
![TensorFlow](https://img.shields.io/badge/TensorFlow-FF6F00?style=for-the-badge&logo=tensorflow&logoColor=white)
![scikit-learn](https://img.shields.io/badge/scikit_learn-F7931E?style=for-the-badge&logo=scikit-learn&logoColor=white)
### Data & Visualization
![Pandas](https://img.shields.io/badge/Pandas-150458?style=for-the-badge&logo=pandas&logoColor=white)
![Matplotlib](https://img.shields.io/badge/Matplotlib-11557C?style=for-the-badge)
### Cloud & MLOps
![AWS SageMaker](https://img.shields.io/badge/SageMaker-FF9900?style=for-the-badge&logo=amazon-aws)
![MLflow](https://img.shields.io/badge/MLflow-0194E2?style=for-the-badge)

6. KAGGLE & COMPETITIONS:
## 🏆 Kaggle & Competitions
- 🥇 [Competition Name] — Rank/Score
- 📊 Kaggle Profile: [link]
(Use placeholders if no data)

7. STATS:
<p align="center">
  <img src="https://github-readme-stats.vercel.app/api?username=USERNAME&show_icons=true&theme=algolia&count_private=true" width="49%" />
  <img src="https://github-readme-stats.vercel.app/api/top-langs/?username=USERNAME&layout=compact&theme=algolia" width="40%" />
</p>

8. CURRENTLY EXPLORING:
## 🔭 Currently Exploring
- [New tech/paper/domain they're learning]

Use 📊🧠🔬🚀 emojis for headers. Tone: analytical, curious, precise.`,
  },
  opensource: {
    id: 'opensource',
    name: 'Open Source Hero',
    description: 'Community-first layout celebrating contributions and collaboration.',
    promptDirective: `Use an OPEN SOURCE HERO style. Warm, welcoming, community-focused. Structure:

1. HEADER:
<h1 align="center">Hey, I'm NAME! 👋</h1>
<p align="center"><em>Open Source Enthusiast | Community Builder | CODE_LANGUAGE Developer</em></p>
<p align="center">
  <img src="https://komarev.com/ghpvc/?username=USERNAME&label=Profile%20views&color=4CAF50&style=flat" />
</p>

2. ABOUT:
## 🌟 About Me
A warm 3-4 sentence paragraph emphasizing love for open source, community, and collaboration. Mention what drives them.

3. MY PROJECTS (table format):
## 💚 My Projects
| Project | Description | Language | Stars |
|---------|-------------|----------|-------|
| [Name](link) | Description | ![Lang](badge) | ⭐ count |

List their top 4-5 repos.

4. CONTRIBUTIONS:
## 🤝 Open Source Contributions
- Contributed to [Notable Project](link) — [what they did]
- Maintainer of [Project](link)
- Active in [Community/Org]

5. HOW TO COLLABORATE:
## 🙌 Let's Collaborate!
> I'm always open to collaborating on open source projects!
> - 🐛 Found a bug? Open an issue!
> - 💡 Have an idea? Start a discussion!
> - 🔧 Want to contribute? Check the CONTRIBUTING.md!

6. STATS DASHBOARD (full width):
<p align="center">
  <img src="https://github-readme-stats.vercel.app/api?username=USERNAME&show_icons=true&theme=merko&count_private=true" width="49%" />
  <img src="https://streak-stats.demolab.com/?user=USERNAME&theme=merko" width="49%" />
</p>
<p align="center">
  <img src="https://github-profile-trophy.vercel.app/?username=USERNAME&theme=flat&column=7&margin-w=8" />
</p>

7. ACTIVITY GRAPH:
![Activity](https://github-readme-activity-graph.vercel.app/graph?username=USERNAME&theme=merko)

8. CONNECT:
## 📫 Let's Connect
<p align="center">
<a href="LINKEDIN"><img src="https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white" /></a>
<a href="TWITTER"><img src="https://img.shields.io/badge/Twitter-1DA1F2?style=for-the-badge&logo=twitter&logoColor=white" /></a>
<a href="mailto:EMAIL"><img src="https://img.shields.io/badge/Gmail-D14836?style=for-the-badge&logo=gmail&logoColor=white" /></a>
</p>

Use 🌟🤝💚🙌 emojis. Emphasize community values, collaboration, and giving back. The vibe is "open source is love."`,
  },
  freelancer: {
    id: 'freelancer',
    name: 'Freelancer / Consultant',
    description: 'Client-facing, conversion-focused layout showcasing services.',
    promptDirective: `Use a FREELANCER/CONSULTANT style. Professional, conversion-focused, client-ready. Structure:

1. HEADER:
<h1 align="center">NAME</h1>
<p align="center"><strong>FULL_STACK_ROLE | Available for freelance work</strong></p>
<p align="center">
  <img src="https://img.shields.io/badge/Status-Available_for_hire-brightgreen?style=for-the-badge" />
</p>

2. ABOUT:
## 💼 About
A professional 2-3 sentence pitch. What they do, who they help, and what makes them different. Client-focused language.

3. SERVICES:
## ✨ Services I Offer
| Service | Description |
|---------|-------------|
| 🌐 Web Development | Full-stack web apps with [tech] |
| 🔌 API Design | RESTful & GraphQL APIs |
| 📱 Mobile Apps | Cross-platform with [tech] |
| 🎯 Consulting | Architecture reviews & tech strategy |

4. SELECTED WORK:
## 🏆 Selected Work
For top 3-4 repos:
### [Project Name](link)
> Client/Description — Outcome achieved

**Tech:** badge1 badge2 badge3 | **Result:** [metric if available]

5. TECH STACK (compact):
## 🛠️ Tech Stack
A centered row of 10-12 shields.io for-the-badge badges for their primary tools.

6. TESTIMONIALS:
## 💬 What Clients Say
> "Quote about their work." — **Client Name**, Company

> "Another quote." — **Client Name**, Company

(Use placeholders with HTML comments if no data)

7. PROCESS:
## 🔄 My Process
\`\`\`
Discovery → Design → Build → Test → Ship → Support
\`\`\`
Brief one-line description of each phase.

8. STATS:
<p align="center">
  <img src="https://github-readme-stats.vercel.app/api?username=USERNAME&show_icons=true&theme=default&count_private=true&hide_border=true" width="45%" />
</p>

9. CTA:
## 📬 Let's Work Together
<p align="center">
<a href="mailto:EMAIL"><img src="https://img.shields.io/badge/Email_Me-D14836?style=for-the-badge&logo=gmail&logoColor=white" /></a>
<a href="CALENDLY"><img src="https://img.shields.io/badge/Book_a_Call-00A2FF?style=for-the-badge&logo=calendly&logoColor=white" /></a>
<a href="PORTFOLIO"><img src="https://img.shields.io/badge/Portfolio-000000?style=for-the-badge&logo=vercel&logoColor=white" /></a>
</p>

Use 💼✨🏆 emojis sparingly. Tone: professional, confident, approachable. Focus on outcomes and client value.`,
  },
  gamer: {
    id: 'gamer',
    name: 'Gamer / Streamer',
    description: 'High-energy, fun layout for game devs and content creators.',
    promptDirective: `Use a GAMER/STREAMER style. High energy, fun, gaming aesthetics. Structure:

1. HEADER (bold, animated):
[![Typing SVG](https://readme-typing-svg.demolab.com?font=Press+Start+2P&size=20&duration=4000&pause=1000&color=FF6B6B&center=true&vCenter=true&width=600&lines=PLAYER+ONE%3A+NAME;CLASS%3A+DEVELOPER;LEVEL%3A+EXPERIENCED;STATUS%3A+ONLINE)](https://git.io/typing-svg)

2. CHARACTER SHEET:
## 🎮 Character Sheet
\`\`\`
┌─────────────────────────────────┐
│  Name:     NAME                 │
│  Class:    Full-Stack Developer │
│  Location: LOCATION             │
│  Guild:    COMPANY              │
│  Level:    YEARS+ XP            │
│  Status:   🟢 Online            │
└─────────────────────────────────┘
\`\`\`

3. QUEST LOG (Projects):
## ⚔️ Quest Log
| Quest | Difficulty | Status | Reward |
|-------|-----------|--------|--------|
| [Repo1](link) | ⭐⭐⭐ | ✅ Complete | Stars stars |
| [Repo2](link) | ⭐⭐⭐⭐ | 🔄 In Progress | — |
| [Repo3](link) | ⭐⭐ | ✅ Complete | Stars stars |

4. SKILL TREE (Tech Stack):
## 🌳 Skill Tree
### Main Class: [Primary Language]
![Python](https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white)
### Sub Class: [Secondary]
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
### Support Skills: [Tools]
![Git](https://img.shields.io/badge/Git-F05032?style=for-the-badge&logo=git&logoColor=white)

5. ACHIEVEMENTS UNLOCKED:
## 🏆 Achievements Unlocked
- 🥇 First Repository Created
- ⭐ 100+ Stars Earned
- 🔥 365 Day Streak
- 🐛 1000 Bugs Squashed
- 🤝 First PR Merged to OSS

6. STATS (use a fun theme):
<p align="center">
  <img src="https://github-readme-stats.vercel.app/api?username=USERNAME&show_icons=true&theme=dracula&count_private=true" width="49%" />
  <img src="https://streak-stats.demolab.com/?user=USERNAME&theme=dracula" width="49%" />
</p>

7. NOW PLAYING:
## 🎵 Now Playing
![Spotify](https://img.shields.io/badge/Spotify-1ED760?style=for-the-badge&logo=spotify&logoColor=white)
<!-- Add spotify-now-playing widget if desired -->

8. SOCIAL LINKS:
## 📡 Multiplayer Links
<p align="center">
<a href="DISCORD"><img src="https://img.shields.io/badge/Discord-5865F2?style=for-the-badge&logo=discord&logoColor=white" /></a>
<a href="TWITCH"><img src="https://img.shields.io/badge/Twitch-9146FF?style=for-the-badge&logo=twitch&logoColor=white" /></a>
<a href="YOUTUBE"><img src="https://img.shields.io/badge/YouTube-FF0000?style=for-the-badge&logo=youtube&logoColor=white" /></a>
<a href="TWITTER"><img src="https://img.shields.io/badge/Twitter-1DA1F2?style=for-the-badge&logo=twitter&logoColor=white" /></a>
</p>

9. FOOTER:
<!-- ↑↑↓↓←→←→BA — You found the Konami code! 🎉 -->
<p align="center"><em>GG WP! Thanks for visiting my profile 🕹️</em></p>

Use 🎮🕹️⚡🏆🗡️ emojis liberally. Make it feel like a game UI. High energy, fun, nerdy.`,
  },
  student: {
    id: 'student',
    name: 'Student / Early Career',
    description: 'Coursework, internships, and first open-source wins.',
    promptDirective: `Use a STUDENT / EARLY CAREER style. Honest, curious, and growth-focused. Structure:

1. HEADER (centered typing SVG):
[![Typing SVG](https://readme-typing-svg.demolab.com?font=Fira+Code&weight=500&size=24&pause=1000&color=58A6FF&center=true&vCenter=true&width=520&lines=Hi%2C+I%27m+NAME;CS+Student+%40+UNIVERSITY;Learning+full-stack+development)](https://git.io/typing-svg)
Use their real school/major if available, otherwise keep a generic "Student" line with an HTML comment to customize.

2. ABOUT ME: 2-3 sentences. Year of study, major, current learning focus, and what kind of internship/co-op they want next. No inflated senior titles.

3. CURRENTLY LEARNING: A short checklist using real languages/tools from their profile:
- 🌱 Learning: [tech]
- 🧪 Building with: [tech]
- 📚 Reading: [topic]
Use HTML comments for anything not in the data.

4. CAMPUS & COURSEWORK PROJECTS: A clean table or cards built from their actual top repos:
| Project | What it does | Stack |
|---------|--------------|-------|
Link project names to repo URLs. If there are no strong repos, use 2-3 placeholder rows with <!-- Replace with your coursework project --> comments.

5. HACKATHONS & FIRST CONTRIBUTIONS: Bullet list with placeholders only:
- 🏆 [Hackathon Name] — [Project], [Result]
- 🤝 First merged PR: [Project](link)
- 🌟 [Open-source contribution]
Add: <!-- Replace with your real hackathons and contributions -->

6. SKILLS: A centered skill-icons row plus up to 6 shields.io badges for their real languages:
<p align="center">
  <img src="https://skillicons.dev/icons?i=python,js,react,nodejs,git&theme=dark&perline=8" alt="Skills" />
</p>
Only use icon slugs that exist on skillicons.dev. No fake proficiency percentages.

7. GITHUB STATS (compact, centered):
<p align="center">
  <img src="https://github-readme-stats.vercel.app/api?username=USERNAME&show_icons=true&theme=transparent&hide_border=true&count_private=true" width="49%" />
  <img src="https://github-readme-stats.vercel.app/api/top-langs/?username=USERNAME&layout=compact&theme=transparent&hide_border=true" width="40%" />
</p>

8. LET'S CONNECT: Centered badges for email, LinkedIn, and a green "Open to Internships" badge:
<p align="center">
  <img src="https://img.shields.io/badge/Open%20to-Internships-2ea44f?style=for-the-badge" />
  <a href="mailto:EMAIL"><img src="https://img.shields.io/badge/Email-D14836?style=for-the-badge&logo=gmail&logoColor=white" /></a>
  <a href="LINKEDIN_URL"><img src="https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white" /></a>
</p>

Rules: Keep the tone humble and specific. Never invent publications, awards, or years of experience. Prioritize real repo links over generic claims.`,
  },
  jobseeker: {
    id: 'jobseeker',
    name: 'Open to Work',
    description: 'Recruiter-ready, impact-first, ATS-friendly layout.',
    promptDirective: `Use an OPEN TO WORK / JOB SEEKER style. Professional, scannable, and recruiter-friendly. Structure:

1. HEADER (centered):
<h1 align="center">NAME</h1>
<p align="center"><strong>TARGET_ROLE · Open to opportunities</strong></p>
<p align="center">
  <img src="https://img.shields.io/badge/Open%20to_Work-brightgreen?style=for-the-badge&logo=github" />
  <img src="https://img.shields.io/badge/Remote-Full--time%20%7C%20Contract-0052CC?style=for-the-badge" />
  <img src="https://img.shields.io/badge/LOCATION-City%2C%20Country-8b949e?style=for-the-badge" />
</p>
Use their actual location and only badges that match the profile data. Add an HTML comment for anything the user must fill in.

2. PROFESSIONAL SUMMARY: 3 tight sentences. Target role, domains, strongest technologies, and one real measurable win if the profile/repo data supports it. No buzzword lists.

3. CORE SKILLS (keyword-rich for ATS):
| Category | Skills |
|----------|--------|
| Languages | ... |
| Frameworks & Libraries | ... |
| Data & Storage | ... |
| Cloud & Tooling | ... |
Use honest labels — no invented percentages or "expert" claims. Keep the keywords as plain text, not only badges.

4. FEATURED PROJECTS: Their best 3 repos as cards. For each include a repo pin card and 3 short bullets:
### [Project Name](repo link)
- Problem: what it solves
- Built: what they implemented
- Stack: plain-text tech names
<p align="center">
  <img src="https://github-readme-stats.vercel.app/api/pin/?username=USERNAME&repo=REPO_NAME&theme=default" />
</p>
Only use real repositories and real star counts.

5. EXPERIENCE: Reverse-chronological timeline only from real profile/bio data:
- **Year-Year** — Role @ Company — [one-line impact]
If no experience is available, add a placeholder block with <!-- Replace with your experience --> rather than inventing jobs.

6. EDUCATION & CERTIFICATIONS: A compact table or bullet list. Placeholders must be commented out unless real data exists.

7. WHAT I'M LOOKING FOR: 3-4 bullets covering role type, team size/stage, remote/hybrid, and domains of interest. Keep it specific and human.

8. CONTACT: Centered CTA badges:
<p align="center">
  <a href="mailto:EMAIL"><img src="https://img.shields.io/badge/Email_Me-D14836?style=for-the-badge&logo=gmail&logoColor=white" /></a>
  <a href="LINKEDIN_URL"><img src="https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white" /></a>
  <a href="RESUME_URL"><img src="https://img.shields.io/badge/Resume-PDF-d73a4a?style=for-the-badge&logo=adobeacrobatreader&logoColor=white" /></a>
  <a href="PORTFOLIO_URL"><img src="https://img.shields.io/badge/Portfolio-000000?style=for-the-badge&logo=vercel&logoColor=white" /></a>
</p>

Rules: Prioritize plain-text headings and skill keywords so recruiters and ATS search can find them. Use emojis sparingly (0-3 total). Never fabricate employers, degrees, certifications, or metrics. The vibe is "ready to interview, easy to evaluate."`,
  },
  aiengineer: {
    id: 'aiengineer',
    name: 'AI / LLM Engineer',
    description: 'Agents, RAG pipelines, evals, and model demos.',
    promptDirective: `Use an AI / LLM ENGINEER style. Technical, evidence-driven, and current. Structure:

1. HEADER (centered typing SVG):
[![Typing SVG](https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=26&duration=3000&pause=1000&color=7C3AED&center=true&vCenter=true&width=620&lines=AI+Engineer;Building+LLM-powered+products;RAG+%7C+Agents+%7C+Evals)](https://git.io/typing-svg)

2. ABOUT: 3 sentences on what they build with models — e.g., agent workflows, retrieval systems, evaluation harnesses, inference optimization. Mention their real stack and domain when available.

3. FEATURED AI PROJECTS: 2-4 cards from actual repos:
### [Project Name](repo link)
> One-line description
- **Problem:** [what it solves]
- **Architecture:** [LLM + retrieval + orchestration]
- **Result:** only real, verifiable outcomes
Add a repo pin card for the flagship project:
<p align="center">
  <img src="https://github-readme-stats.vercel.app/api/pin/?username=USERNAME&repo=REPO_NAME&theme=tokyonight" />
</p>

4. AI STACK — grouped with shields.io for-the-badge badges using real logo slugs where they exist:
### Languages & Core
Python, TypeScript, SQL
### Model & ML Frameworks
PyTorch, TensorFlow, Hugging Face, scikit-learn
### LLM App Layer
LangChain, LlamaIndex, FastAPI, OpenAI-compatible APIs
### Retrieval & Storage
pgvector, Pinecone, Weaviate, Redis, PostgreSQL
### Infra & Ops
Docker, Kubernetes, AWS, Modal, GitHub Actions
For tools without a simple-icons slug, omit the logo parameter rather than inventing one. Include 12-18 badges.

5. HOW I BUILD WITH LLMs: A short blockquote or list with 3 principles, e.g.:
> Evals before demos. Guardrails before scale. Latency and cost are product features.
Adapt to their actual repos; don't invent metrics.

6. CURRENTLY EXPLORING: Bullet list of real models/papers/topics if the bio or repos imply them; otherwise 2 placeholders with HTML comments.

7. STATS (centered summary cards):
<p align="center">
  <img src="https://github-profile-summary-cards.vercel.app/api/cards/profile-details?username=USERNAME&theme=github_dark" width="100%" />
</p>
<p align="center">
  <img src="https://github-profile-summary-cards.vercel.app/api/cards/most-commit-language?username=USERNAME&theme=github_dark" width="49%" />
  <img src="https://github-profile-summary-cards.vercel.app/api/cards/stats?username=USERNAME&theme=github_dark" width="49%" />
</p>

8. WRITING, TALKS & CONNECT: Only real links. If none, include commented placeholders. End with centered LinkedIn, X, Hugging Face, and email badges.

Rules: Never claim benchmarks, model rankings, or paper citations that aren't in the data. Prefer concrete architecture and evaluation language over hype.`,
  },
  security: {
    id: 'security',
    name: 'Security Engineer',
    description: 'AppSec, red team, CTFs, certs, and writeups.',
    promptDirective: `Use a SECURITY ENGINEER style. Sharp, credible, and ethics-forward. Structure:

1. HEADER (centered typing SVG):
[![Typing SVG](https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=26&duration=3000&pause=1000&color=EF4444&center=true&vCenter=true&width=620&lines=Security+Engineer;AppSec+%7C+Cloud+Security;CTF+Player+%26+Writeup+Author)](https://git.io/typing-svg)

2. ABOUT: 3 sentences on their security focus — application security, cloud security, detection engineering, or offensive security. Include their real domain/stack when available.

3. SECURITY TOOLKIT — grouped with shields.io for-the-badge badges:
### Languages & Scripting
Python, Bash, Go, PowerShell
### Offensive
Kali Linux, Burp Suite, Metasploit, Nmap, Ghidra
### Defensive & Detection
Wireshark, Suricata, Splunk, Sigma, YARA
### Cloud & Containers
AWS, Azure, Docker, Kubernetes, Terraform
Include 12-18 badges. Only use logo slugs that exist; otherwise omit the logo parameter.

4. CERTIFICATIONS: A badge row using only real certifications. If unknown, show 2-3 commented placeholders:
<!-- ![OSCP](https://img.shields.io/badge/OSCP-Certified-EF4444?style=for-the-badge) -->
Never imply a certification the user has not confirmed.

5. CTFS & WRITEUPS: Table of real events/writeups:
| Event | Challenge | Result | Writeup |
|-------|-----------|--------|---------|
If no data exists, leave placeholder rows inside HTML comments so the section is easy to fill in. Optionally link a HackTheBox/TryHackMe profile.

6. RESPONSIBLE DISCLOSURE: A short, professional note:
> All security testing I perform is authorized, scoped, and disclosed responsibly. For security reports, contact EMAIL.
This can live in a collapsed <details> block if the profile is long.

7. STATS (dark theme, centered):
<p align="center">
  <img src="https://github-readme-stats.vercel.app/api?username=USERNAME&show_icons=true&theme=dark&hide_border=true&count_private=true" width="49%" />
  <img src="https://streak-stats.demolab.com/?user=USERNAME&theme=dark&hide_border=true" width="49%" />
</p>

8. VISITOR COUNTER & CONNECT: Centered visitor badge plus email, LinkedIn, and blog/writeup links. Only real URLs.

Rules: Frame all offensive work as authorized testing, CTFs, or research. Never invent CVEs, bounties, certifications, or client engagements. The vibe is "trusted security professional," not "edgy hacker."`,
  },
  mobile: {
    id: 'mobile',
    name: 'Mobile Developer',
    description: 'iOS, Android, Flutter, and shipped apps.',
    promptDirective: `Use a MOBILE DEVELOPER style. Product-focused, platform-aware, and visual. Structure:

1. HEADER (centered typing SVG):
[![Typing SVG](https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=26&duration=3000&pause=1000&color=0EA5E9&center=true&vCenter=true&width=620&lines=Mobile+Developer;iOS+%26+Android;Flutter+%7C+React+Native)](https://git.io/typing-svg)

2. ABOUT: 2-3 sentences on platforms, app types, and craft focus (performance, offline-first, accessibility, delightful UI). Reference real apps if the repos show them.

3. FEATURED APPS: A table of real apps/repos:
| App | Platform | What it does | Links |
|-----|----------|--------------|-------|
| [App Name](repo/store link) | iOS / Android | One-line description | [Source] / [Store] |
Use store badges only when the user has a real listing:
![App Store](https://img.shields.io/badge/App_Store-0D96F6?style=for-the-badge&logo=app-store&logoColor=white)
![Google Play](https://img.shields.io/badge/Google_Play-414141?style=for-the-badge&logo=google-play&logoColor=white)
Otherwise use a repo pin card or a commented placeholder.

4. TECH STACK — grouped by platform:
### iOS
Swift, SwiftUI, UIKit, Combine
### Android
Kotlin, Jetpack Compose, Room, Coroutines
### Cross-Platform
Flutter, Dart, React Native, Expo
### Backend & Services
Firebase, Supabase, REST, GraphQL, Push Notifications
### Tooling
Xcode, Android Studio, Fastlane, GitHub Actions
Use 12-18 shields.io for-the-badge badges with real logo slugs.

5. NOW BUILDING: A short section with the current app/release. Use real data or a commented placeholder. Include 2-3 shipped-app metrics only if verifiable.

6. GITHUB STATS (centered):
<p align="center">
  <img src="https://github-readme-stats.vercel.app/api?username=USERNAME&show_icons=true&theme=transparent&hide_border=true&count_private=true" width="49%" />
  <img src="https://github-readme-stats.vercel.app/api/top-langs/?username=USERNAME&layout=compact&theme=transparent&hide_border=true" width="40%" />
</p>

7. LET'S CONNECT: Centered LinkedIn, email, and portfolio/store links. Only real URLs.

Rules: Never invent App Store rankings, downloads, or user numbers. Prefer real repo/store links. Keep the layout scannable on mobile GitHub views too — short headings and tables over wide badge walls.`,
  },
  manager: {
    id: 'manager',
    name: 'Engineering Manager',
    description: 'Technical leadership, teams, and delivery.',
    promptDirective: `Use an ENGINEERING MANAGER / TECH LEAD style. Calm, specific, and team-first. Structure:

1. HEADER (centered):
<h1 align="center">NAME</h1>
<p align="center"><strong>Engineering Manager · TEAM_SCOPE</strong></p>
<p align="center"><em>Building teams that ship reliable software</em></p>
Use a real team scope/domain if the bio supports it; otherwise keep it generic with an HTML comment.

2. ABOUT: 3 sentences on leadership approach, current scope, and the kind of teams they build. Use "we" when describing team outcomes.

3. WHAT I DO: A clean four-row table:
| Area | How I work |
|------|------------|
| 👥 People | Coaching, hiring, growth plans |
| ⚙️ Process | Roadmaps, delivery cadence, incident review |
| 🏗️ Architecture | Technical direction and trade-off reviews |
| 📣 Communication | Stakeholder alignment and clear written decisions |

4. IMPACT: Metrics table using only real, verifiable numbers:
| Metric | Value |
|--------|-------|
| Team size | [N] |
| Services owned | [N] |
| Release cadence | [e.g., weekly] |
| Uptime / reliability | [if real] |
If a number isn't available, put the row inside an HTML comment rather than inventing it.

5. SELECTED WORK: Products/systems from real repos or bio:
### [Product/System]
> One-line description
- **My role:** [lead/manager/architect]
- **Team:** [size and scope]
- **Outcome:** only verifiable results

6. WRITING, TALKS & MENTORING: Real links only. If none, commented placeholders. Mention mentoring/community work if the profile supports it.

7. STILL TECHNICAL: A compact skill-icons row or 8-10 shields badges for languages/tools they still use:
<p align="center">
  <img src="https://skillicons.dev/icons?i=ts,python,go,docker,aws,postgres&theme=dark&perline=8" alt="Technical background" />
</p>

8. CTA: Centered email, LinkedIn, and a "Happy to mentor" or "Open to speaking" badge only if accurate.

Rules: Credit the team, never take sole credit for collective outcomes. Avoid buzzword soup and fake scale metrics. Show judgment, not just tool logos.`,
  },
  indie: {
    id: 'indie',
    name: 'Indie Hacker / Maker',
    description: 'Build in public, ship products, share real numbers.',
    promptDirective: `Use an INDIE HACKER / MAKER style. Bootstrapped, transparent, and product-first. Structure:

1. HEADER: A full-width capsule-render banner:
![Header](https://capsule-render.vercel.app/api?type=waving&color=0:FF8A52,100:CF8BA3&height=180&section=header&text=NAME&fontSize=48&fontColor=ffffff&animation=fadeIn)
Follow with a centered one-line tagline:
<h3 align="center">Building small products that solve real problems</h3>

2. ABOUT: 2-3 sentences in first person. What they're shipping now, why they build independently, and what they're learning. No corporate voice.

3. CURRENTLY SHIPPING: A table of real products:
| Product | What it does | Status | Link |
|---------|--------------|--------|------|
| [Name](link) | One-line description | ![Live](https://img.shields.io/badge/status-live-2ea44f?style=flat-square) | Site / Repo |
Status badges: live = 2ea44f, beta = f59e0b, building = 8b949e. Only list real products; use commented placeholders otherwise.

4. FLAGSHIP PROJECT: A repo pin card for the main public repo:
<p align="center">
  <img src="https://github-readme-stats.vercel.app/api/pin/?username=USERNAME&repo=REPO_NAME&theme=tokyonight" />
</p>
Optionally add a star history chart for that repo (replace OWNER/REPO):
![Star History](https://api.star-history.com/svg?repos=OWNER/REPO&type=Date)

5. BUILD IN PUBLIC METRICS (optional): Only include if the user provided real numbers:
| Metric | Value |
|--------|-------|
| Users / customers | ... |
| MRR | ... |
| Launches | ... |
Wrap the whole table in an HTML comment if no data is available. NEVER invent revenue, users, or growth numbers.

6. HOW I BUILD: A 4-5 bullet principles list, e.g.:
- Ship small, ship often
- Talk to users before writing code
- Boring tech, interesting products
- Default to public
Adapt to their actual voice and repos.

7. FOLLOW THE BUILD: Centered badges for X/Twitter, blog, newsletter, Product Hunt, and email. Only real URLs; comment out placeholders.

8. TECH STACK: A centered skill-icons row for the tools they actually use:
<p align="center">
  <img src="https://skillicons.dev/icons?i=ts,nextjs,nodejs,postgres,cloudflare,figma&theme=dark&perline=8" alt="Stack" />
</p>

Rules: Transparency over polish. No fake MRR, waitlists, or launch results. The vibe is "solo builder showing their work," not a funded startup pitch.`,
  },
  writer: {
    id: 'writer',
    name: 'Writer / DevRel',
    description: 'Tutorials, talks, and developer education.',
    promptDirective: `Use a TECHNICAL WRITER / DEVREL style. Clear, approachable, and audience-aware. Structure:

1. HEADER (centered typing SVG):
[![Typing SVG](https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=26&duration=3000&pause=1000&color=06B6D4&center=true&vCenter=true&width=620&lines=Technical+Writer;Developer+Educator;Making+complex+things+click)](https://git.io/typing-svg)

2. ABOUT: 2-3 sentences on what they explain, who they write for, and their current role/community. Mention real topics from their bio or repos.

3. LATEST WRITING: A table of real articles:
| Article | Publication | Date |
|---------|-------------|------|
| [Title](link) | [Blog/Dev.to/Hashnode] | [Month Year] |
Only use real links. If none exist, add 2-3 rows inside HTML comments with <!-- Replace with your latest article -->.

4. TALKS & VIDEOS: Same pattern:
| Talk / Video | Event / Channel | Year |
|--------------|-----------------|------|
Use real links or commented placeholders.

5. NEWSLETTER / COURSE (optional): A short blockquote callout only if it exists:
> 📬 I write a newsletter about [topic] — [Subscribe](link)

6. TOPICS I WRITE ABOUT: A centered row of shields.io topic badges (plain text, no fake logos):
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![AI](https://img.shields.io/badge/AI-412991?style=for-the-badge&logo=openai&logoColor=white)
![DevOps](https://img.shields.io/badge/DevOps-0A0A0A?style=for-the-badge&logo=devdotto&logoColor=white)
Choose 4-6 topics that match their actual work.

7. TECH I DEMO: A centered skill-icons row:
<p align="center">
  <img src="https://skillicons.dev/icons?i=js,ts,python,react,nodejs,git&theme=dark&perline=8" alt="Technologies I write about" />
</p>

8. CONNECT: Centered badges for Dev.to, Hashnode, YouTube, X/Twitter, LinkedIn, and email. Only real URLs; comment out the rest.

Rules: Never invent article titles, publications, or talk credits. Prefer plain-text titles alongside links so the content is searchable. The vibe is "trusted explainer who ships useful tutorials."`,
  },
};

// ---------------------------------------------------------------------------
// GET /api/readme-generator/templates
// ---------------------------------------------------------------------------
router.get('/templates', (req, res) => {
  res.json({
    success: true,
    templates: Object.values(TEMPLATES).map(({ id, name, description }) => ({ id, name, description })),
  });
});

// ---------------------------------------------------------------------------
// POST /api/readme-generator/fetch-profile
// Fetches GitHub profile data for preview
// ---------------------------------------------------------------------------
router.post('/fetch-profile', verifyToken, async (req, res) => {
  try {
    const { username } = req.body;
    if (!username || typeof username !== 'string') {
      return res.status(400).json({ success: false, error: 'GitHub username is required' });
    }

    // Clean username (handles full URLs, @, trailing paths)
    let cleanUsername = username.trim();
    cleanUsername = cleanUsername.replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/^@/, '');
    cleanUsername = cleanUsername.split('/')[0].trim();

    if (!cleanUsername) {
      return res.status(400).json({ success: false, error: 'Invalid GitHub username' });
    }

    const githubToken = req.headers['x-github-token'] || null;
    const profile = await fetchGitHubProfile(cleanUsername, githubToken);

    res.json({ success: true, profile });
  } catch (error) {
    console.error('README Generator - Fetch Profile Error:', error);
    const statusCode = error.status || error.statusCode || 500;
    res.status(statusCode).json({
      success: false,
      error: error.message || 'Failed to fetch GitHub profile'
    });
  }
});

// ---------------------------------------------------------------------------
// POST /api/readme-generator/generate
// Generates README.md using AI
// ---------------------------------------------------------------------------
router.post('/generate', verifyToken, extractAIProvider, async (req, res) => {
  try {
    const { username, templateId, customInstructions } = req.body;

    if (!username || typeof username !== 'string') {
      return res.status(400).json({ success: false, error: 'GitHub username is required' });
    }
    if (!templateId || !TEMPLATES[templateId]) {
      return res.status(400).json({ success: false, error: 'Valid templateId is required' });
    }

    // Clean username
    let cleanUsername = username.trim();
    cleanUsername = cleanUsername.replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/^@/, '');
    cleanUsername = cleanUsername.split('/')[0].trim();

    if (!cleanUsername) {
      return res.status(400).json({ success: false, error: 'Invalid GitHub username' });
    }

    // Fetch GitHub profile
    const githubToken = req.headers['x-github-token'] || null;
    const profile = await fetchGitHubProfile(cleanUsername, githubToken);

    // Build AI prompt
    const template = TEMPLATES[templateId];
    const profileSummary = [
      `Name: ${profile.name}`,
      `Username: ${profile.username}`,
      `Bio: ${profile.bio || 'N/A'}`,
      `Company: ${profile.company || 'N/A'}`,
      `Location: ${profile.location || 'N/A'}`,
      `Blog: ${profile.blog || 'N/A'}`,
      `Public Repos: ${profile.public_repos}`,
      `Followers: ${profile.followers}`,
      `Total Stars: ${profile.totalStars}`,
      `Top Languages: ${profile.topLanguages.join(', ')}`,
      `Top Repositories:`,
      ...profile.topRepositories.map(r =>
        `  - ${r.name} (${r.language || 'N/A'}, ${r.stars}★): ${r.description || 'No description'}`
      ),
    ].join('\n');

    const prompt = `You are a world-class GitHub profile README designer. You craft visually stunning, information-rich profile READMEs that make developers stand out. You study the best profiles on GitHub (like those featured in "awesome-github-profile-readme" repos) and replicate their quality.

DEVELOPER PROFILE DATA:
${profileSummary}

TEMPLATE STYLE INSTRUCTIONS:
${template.promptDirective}

${customInstructions ? `ADDITIONAL USER INSTRUCTIONS:\n${customInstructions}\n` : ''}
CRITICAL RULES FOR OUTPUT QUALITY:

1. OUTPUT FORMAT: Output ONLY the raw markdown content. No explanations, no wrapping code fences, no commentary before or after.

2. SHIELDS.IO BADGES — Use REAL, working badge URLs with accurate brand colors:
   - Format: https://img.shields.io/badge/LABEL-COLOR?style=for-the-badge&logo=LOGO&logoColor=white
   - Use correct hex colors: Python=#3776AB, JavaScript=#F7DF1E, TypeScript=#3178C6, React=#20232A, Node.js=#43853D, Docker=#2496ED, AWS=#232F3E, Git=#F05032, Linux=#FCC624, etc.
   - Use correct logo slugs from simple-icons (e.g., logo=react, logo=node.js, logo=python, logo=docker, logo=kubernetes)
   - Include 10-20 badges for tech stack sections. Never use fake/invented badge URLs.

3. GITHUB WIDGETS — Use these EXACT URLs (replace USERNAME with "${cleanUsername}"):
   - Stats: https://github-readme-stats.vercel.app/api?username=${cleanUsername}&show_icons=true&count_private=true&theme=THEME
   - Streak: https://streak-stats.demolab.com/?user=${cleanUsername}&theme=THEME
   - Top Languages: https://github-readme-stats.vercel.app/api/top-langs/?username=${cleanUsername}&layout=compact&theme=THEME
   - Repo Pin: https://github-readme-stats.vercel.app/api/pin/?username=${cleanUsername}&repo=REPO_NAME&theme=THEME
   - Trophies: https://github-profile-trophy.vercel.app/?username=${cleanUsername}&theme=THEME&column=7&margin-w=8
   - Typing SVG: https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=28&duration=3000&pause=1000&color=COLOR&center=true&vCenter=true&width=600&lines=LINE1;LINE2;LINE3
   - Visitor counter: https://komarev.com/ghpvc/?username=${cleanUsername}&label=Profile%20views&color=COLOR&style=flat
   - Activity graph: https://github-readme-activity-graph.vercel.app/graph?username=${cleanUsername}&theme=THEME
   - Profile summary cards: https://github-profile-summary-cards.vercel.app/api/cards/profile-details?username=${cleanUsername}&theme=github_dark (also use /repos-per-language, /most-commit-language, /stats, and /productive-time with the same query string)
   - Skill icons: https://skillicons.dev/icons?i=SLUG1,SLUG2,SLUG3&theme=dark&perline=8 (only real, supported slugs from skillicons.dev)
   - Capsule header: https://capsule-render.vercel.app/api?type=waving&color=0:FF8A52,100:CF8BA3&height=180&section=header&text=NAME&fontSize=48&fontColor=ffffff&animation=fadeIn
   - Star history (maintainers only): https://api.star-history.com/svg?repos=OWNER/REPO&type=Date

4. HTML ALIGNMENT — Use proper HTML for centering and layout:
   - <div align="center"> or <p align="center"> for centered content
   - <img src="..." width="49%" /> for side-by-side stat cards
   - <br> for vertical spacing between sections
   - <table> for structured data when appropriate
   - <details><summary> for collapsible sections if content is long

5. REAL DATA ONLY — Use the developer's ACTUAL repos, languages, stars, and stats from the profile data above. NEVER invent fake repositories, fake star counts, or fake metrics. If data is missing, use tasteful placeholders with HTML comments like <!-- Replace with your actual data -->.

6. VISUAL HIERARCHY:
   - Use ## for main sections, ### for subsections
   - Add horizontal rules (---) between major sections for breathing room
   - Use > blockquotes for highlights/philosophy
   - Use **bold** for emphasis, *italics* for subtitles
   - Keep consistent spacing: one blank line between elements

7. PERSONALITY: Match the tone to the template style. Make it feel like a real human wrote it, not a generic template. Reference their actual projects, languages, and bio.

8. SETUP INSTRUCTIONS: Include this HTML comment at the very TOP of the output:
<!--
  📋 SETUP INSTRUCTIONS:
  1. Create a new repository named "${cleanUsername}/${cleanUsername}" (same as your username)
  2. Add this content as README.md in that repository
  3. GitHub will automatically display it on your profile!
  4. For the snake animation, add a GitHub Action workflow (see: github.com/Platane/snk)
-->

Generate the complete, production-ready README.md now:`;

    const provider = req.aiProvider;
    const result = await provider.generateContent(prompt);

    // Clean the response (remove wrapping code fences if present)
    let readme = result.text || '';
    readme = readme.replace(/^```markdown\n?/i, '').replace(/\n?```$/i, '').trim();

    res.json({
      success: true,
      readme,
      profile: {
        username: profile.username,
        name: profile.name,
        avatar_url: profile.avatar_url,
      },
      template: { id: template.id, name: template.name },
    });
  } catch (error) {
    console.error('README Generator - Generate Error:', error);
    const statusCode = error.status || error.statusCode || 500;
    res.status(statusCode).json({
      success: false,
      error: error.message || 'Failed to generate README'
    });
  }
});

export default router;
