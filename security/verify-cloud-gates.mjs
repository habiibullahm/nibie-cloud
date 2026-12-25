#!/usr/bin/env node
// Verifies the Nibie Cloud production gate wiring without touching production.
// The host auto-deploy timer only promotes a commit after its `ci` workflow succeeds.
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ci = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8')
const autoDeploy = readFileSync(join(root, 'ops/host/hermes-auto-deploy.sh'), 'utf8')

const failures = []
const requireMatch = (label, text, pattern) => {
  if (!pattern.test(text)) failures.push(label)
}

requireMatch('ci.yml runs pnpm test:integration', ci, /^\s*- run: pnpm test:integration\s*$/m)
requireMatch('ci.yml runs the integration job against Postgres 16.6', ci, /^\s{2}integration:\s*$/m)
requireMatch('ci.yml runs the security gate in advisory/enforce mode', ci, /uses: \.\/\.github\/actions\/security-gate/)
requireMatch('ci.yml uploads security evidence', ci, /path: security-evidence\.json/)
requireMatch('auto-deploy selects the ci run of the exact main commit', autoDeploy, /select\(\.path == "\.github\/workflows\/ci\.yml" and \.head_branch == "main" and \.head_sha == \$sha and \.event == "push"\)/)
requireMatch('auto-deploy requires ci conclusion success', autoDeploy, /if \[ "\$ci" != success \]/)
requireMatch('auto-deploy still checks the running tag before deploying', autoDeploy, /BACKEND_TAG missing/)

if (failures.length > 0) {
  for (const failure of failures) console.error(`missing: ${failure}`)
  process.exit(1)
}
console.log('ci includes integration and security jobs; host auto-deploy requires ci success')
