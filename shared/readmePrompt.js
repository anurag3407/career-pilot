// =============================================================================
// Shared README prompt builder — Express backend + Cloudflare Worker
// =============================================================================

/**
 * Builds the profile summary block fed to the AI model.
 */
export function buildProfileSummary(profile) {
  return [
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
    'Top Repositories:',
    ...profile.topRepositories.map(
      (r) => `  - ${r.name} (${r.language || 'N/A'}, ${r.stars}★): ${r.description || 'No description'}`
    ),
  ].join('\n');
}

/**
 * Builds the full generation prompt for a profile + template.
 */
export function buildReadmePrompt({ profile, template, cleanUsername, customInstructions }) {
  const profileSummary = buildProfileSummary(profile);

  return `You are a world-class GitHub profile README designer. You craft visually stunning, information-rich profile READMEs that make developers stand out. You study the best profiles on GitHub (like those featured in "awesome-github-profile-readme" repos) and replicate their quality.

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
   - Contributor wall: https://contrib.rocks/image?repo=OWNER/REPO
   - Holopin badges: https://holopin.me/USERNAME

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
}
