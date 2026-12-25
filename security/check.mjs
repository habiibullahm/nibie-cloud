#!/usr/bin/env node
/**
 * Nibie Production Harness v0.1 - security and deployment evidence gate.
 *
 * Reads security/harness.json and security/exceptions.json, runs the configured
 * checks, and writes redacted identifier-only evidence. No raw scanner output,
 * request bodies, matched secrets or source snippets are written to evidence.
 *
 * Modes:
 *   local      developer convenience; missing scanners are reported, never fail
 *   advisory   CI validation; findings are reported and exit code stays 0
 *   enforce    CI gate; any unexcepted failure exits 1
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, lstatSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT_DEFAULT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MODES = new Set(['local', 'advisory', 'enforce'])
const CONTROL_ID = /^SEC-[A-Z0-9-]{2,32}$/
const EXCEPTION_ID = /^EX-[A-Za-z0-9._-]{3,40}$/
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/
const SEVERITY_RANK = { info: 0, low: 1, warning: 2, medium: 2, error: 3, high: 3, critical: 4 }
const MAX_FINDINGS = 50
const MAX_DETAIL = 240
/** Scanner output is a floor for coverage: these states mean the control gave no answer. */
const NO_ANSWER = new Set(['not_run', 'not_configured'])
// Bounded on purpose: an open-ended local part is quadratic on minified files.
const EMAIL = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){0,5}\.[A-Za-z]{2,24}/g
/** Hosts reserved for documentation and tests (RFC 2606 and 6761), plus addresses that are not people. */
const SAFE_EMAIL_HOST = /(?:^|\.)(?:example\.(?:com|org|net)|users\.noreply\.github\.com|github\.com|example|test|invalid|localhost|local)$/

function parseArgs(argv) {
  const args = { mode: 'local', evidence: null, markdown: null, previous: null, root: ROOT_DEFAULT }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--mode') args.mode = argv[++i]
    else if (arg.startsWith('--mode=')) args.mode = arg.slice('--mode='.length)
    else if (arg === '--evidence') args.evidence = argv[++i]
    else if (arg.startsWith('--evidence=')) args.evidence = arg.slice('--evidence='.length)
    else if (arg === '--markdown') args.markdown = argv[++i]
    else if (arg === '--previous') args.previous = argv[++i]
    else if (arg === '--root') args.root = resolve(argv[++i])
    else if (arg.startsWith('--root=')) args.root = resolve(arg.slice('--root='.length))
    else if (arg === '--help' || arg === '-h') args.help = true
    else throw new Error(`Unknown argument: ${arg}`)
  }
  return args
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function stripControl(value) {
  let out = ''
  for (const ch of String(value ?? '')) {
    const code = ch.codePointAt(0) ?? 0
    out += code >= 0x20 && code !== 0x7f ? ch : ' '
  }
  return out
}

export function sanitizeDetail(value) {
  return stripControl(value)
    .replace(EMAIL, '[email]')
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1[redacted]')
    .replace(/\b(sk|ghp|gho|github_pat|xoxb|xoxp)[-_A-Za-z0-9]{12,}\b/g, '[redacted]')
    .replace(/\b[0-9a-f]{32,}\b/gi, '[redacted]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_DETAIL)
}

function relativePath(root, file) {
  return relative(root, file).replaceAll('\\', '/')
}

function todayUtc() {
  return new Date().toISOString().slice(0, 10)
}

function validateDate(value) {
  if (typeof value !== 'string' || !DATE_ONLY.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/** Returns valid exceptions keyed by control and human-readable problems. */
export function validateExceptions(raw, product, today = todayUtc()) {
  const valid = []
  const problems = []
  if (!raw || raw.schema !== 'nibie.harness.exceptions/v1' || !Array.isArray(raw.exceptions)) {
    problems.push({ rule: 'exceptions_schema', message: 'security/exceptions.json has an unsupported schema.' })
    return { valid, problems }
  }
  const seen = new Set()
  for (const item of raw.exceptions) {
    const label = typeof item?.id === 'string' ? item.id : 'unnamed-exception'
    let invalid = false
    const fail = (rule, message) => {
      invalid = true
      problems.push({ rule, path: 'security/exceptions.json', detail: `${label}: ${message}` })
    }
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      fail('exception_shape', 'entry must be an object')
      continue
    }
    if (!EXCEPTION_ID.test(item.id ?? '')) fail('exception_id', 'id is invalid')
    else if (seen.has(item.id)) fail('exception_duplicate', 'id is duplicated')
    else seen.add(item.id)
    if (!CONTROL_ID.test(item.control ?? '')) fail('exception_control', 'control id is invalid')
    if (item.scope !== product) fail('exception_scope', `scope must equal "${product}"`)
    if (typeof item.reason !== 'string' || item.reason.trim().length < 12) fail('exception_reason', 'reason must explain the risk')
    if (typeof item.compensatingControl !== 'string' || item.compensatingControl.trim().length < 8) {
      fail('exception_compensating_control', 'compensating control is required')
    }
    if (!['low', 'medium', 'high'].includes(String(item.risk ?? '').toLowerCase())) fail('exception_risk', 'risk must be low, medium or high')
    if (String(item.approvedBy ?? '').toLowerCase() !== 'founder') fail('exception_approval', 'approvedBy must be founder')
    if (typeof item.approvalRef !== 'string' || item.approvalRef.trim().length < 3) fail('exception_approval_ref', 'approvalRef is required')
    if (!validateDate(item.expiresAt)) fail('exception_expiry', 'expiresAt must be YYYY-MM-DD')
    else if (item.expiresAt < today) fail('exception_expired', `expired on ${item.expiresAt}`)
    if (!validateDate(item.reviewAt)) fail('exception_review', 'reviewAt must be YYYY-MM-DD')
    else if (validateDate(item.expiresAt) && item.reviewAt > item.expiresAt) fail('exception_review', 'reviewAt must not be after expiresAt')
    const m = item.match
    if (m !== undefined && !((typeof m?.rule === 'string' && typeof m?.path === 'string') || (typeof m?.package === 'string' && /^GHSA-[a-z0-9-]+$/.test(m?.advisory ?? '')))) fail('exception_match', 'match needs rule+path or package+advisory')
    if (validateDate(item.expiresAt) && Date.parse(item.expiresAt) - Date.parse(today) > (m ? 90 : 180) * 864e5) fail('exception_too_long', 'expiry is too far away')
    if (!invalid) {
      valid.push({
        id: item.id,
        control: item.control,
        scope: item.scope,
        reason: sanitizeDetail(item.reason),
        compensatingControl: sanitizeDetail(item.compensatingControl),
        risk: String(item.risk).toLowerCase(),
        approvedBy: 'founder',
        approvalRef: sanitizeDetail(item.approvalRef),
        expiresAt: item.expiresAt,
        reviewAt: item.reviewAt,
        match: item.match,
      })
    }
  }
  return { valid, problems }
}

export function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    env: { ...process.env, ...(options.env ?? {}) },
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    timeout: options.timeout ?? 240_000,
    windowsHide: true,
    shell: options.shell ?? false,
  })
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    error: result.error,
  }
}

function missingTool(result) {
  return result.error?.code === 'ENOENT'
}

function tool(name, envName) {
  return process.env[envName] || name
}

function gitCommit(root) {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA
  const res = run('git', ['rev-parse', '--short=12', 'HEAD'], { cwd: root, timeout: 10_000 })
  return res.status === 0 ? res.stdout.trim() : null
}

function listWorkflowFiles(root) {
  const dir = join(root, '.github', 'workflows')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((name) => /\.ya?ml$/i.test(name))
    .sort()
    .map((name) => join(dir, name))
}

function stripYamlComments(text) {
  return text
    .split(/\r?\n/)
    .map((line) => {
      let quote = null
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i]
        if ((ch === '"' || ch === "'") && line[i - 1] !== '\\') {
          if (quote === ch) quote = null
          else if (quote === null) quote = ch
        } else if (ch === '#' && quote === null && (i === 0 || /\s/.test(line[i - 1]))) {
          return line.slice(0, i)
        }
      }
      return line
    })
    .join('\n')
}

function runWorkflowPolicy(root, config) {
  const policy = config.workflowPolicy ?? {}
  const writeWorkflows = new Set(policy.writeWorkflows ?? [])
  // Safe only without a checkout of the pull request, which is checked below.
  const targetWorkflows = new Set(policy.pullRequestTargetWorkflows ?? [])
  const writeSecrets = policy.writeSecrets ?? []
  const writeCommands = policy.writeCommands ?? []
  const requireShaPins = policy.requireActionShaPins === true
  const findings = []
  const files = listWorkflowFiles(root)
  for (const file of files) {
    const path = relativePath(root, file)
    const name = basename(file)
    const raw = readFileSync(file, 'utf8')
    const text = stripYamlComments(raw)
    const lines = text.split(/\r?\n/)
    const isWrite = writeWorkflows.has(name)
    const add = (rule, line, detail) => findings.push({ rule, path, line, detail: sanitizeDetail(detail) })

    if (!/^permissions:\s*(?:#.*)?$/m.test(text) && !/^permissions:\s*\{/m.test(text)) {
      add('workflow_permissions', 1, 'workflow must declare top-level permissions')
    }
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i]
      if (/\bwrite-all\b/.test(line)) add('workflow_write_all', i + 1, 'write-all permissions are forbidden')
      if (/\bpull_request_target\b/.test(line) && !targetWorkflows.has(name)) add('workflow_pull_request_target', i + 1, 'pull_request_target is forbidden on production repositories')
      if (!isWrite) {
        for (const secret of writeSecrets) {
          if (new RegExp(`secrets\\.${secret.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(line)) {
            add('workflow_secret_boundary', i + 1, `production secret ${secret} is only allowed in approved write workflows`)
          }
        }
        for (const commandPattern of writeCommands) {
          let matched = false
          try {
            matched = new RegExp(commandPattern, 'i').test(line)
          } catch {
            matched = line.toLowerCase().includes(commandPattern.toLowerCase())
          }
          if (matched) add('workflow_write_boundary', i + 1, 'production write command is only allowed in approved write workflows')
        }
      }
      if (requireShaPins) {
        const uses = /^\s*uses:\s*([^#\s]+)/.exec(line)
        if (uses && !uses[1].startsWith('./') && !/@[0-9a-f]{40}$/i.test(uses[1])) {
          add('workflow_action_pin', i + 1, 'third-party action must be pinned to a full commit SHA')
        }
      }
    }
    if (targetWorkflows.has(name) && /actions\/checkout@/.test(text)) add('workflow_pull_request_target_checkout', 1, 'a pull_request_target workflow must not check out code')
    if (isWrite && /^\s*pull_request:\s*$/m.test(text)) {
      add('workflow_write_on_pr', 1, 'approved write workflow must not run on pull_request')
    }
  }
  return { files, findings }
}

function runGitleaks(root, tmp) {
  const exe = tool('gitleaks', 'NIBIE_GITLEAKS')
  const report = join(tmp, 'gitleaks.json')
  const res = run(exe, ['dir', root, '--redact', '--no-banner', '--report-format', 'json', '--report-path', report, '--exit-code', '0', '--log-level', 'error'])
  if (missingTool(res)) return { status: 'not_run', findings: [], summary: 'gitleaks is not installed' }
  if (res.error || res.status !== 0) return { status: 'fail', findings: [], summary: 'gitleaks could not complete' }
  let rows = []
  try {
    rows = JSON.parse(readFileSync(report, 'utf8'))
    if (!Array.isArray(rows)) rows = []
  } catch {
    return { status: 'fail', findings: [], summary: 'gitleaks report was unreadable' }
  }
  const findings = rows.map((row) => ({
    rule: sanitizeDetail(row.RuleID || 'secret'),
    path: sanitizeDetail(relativePath(root, resolve(root, row.File || ''))),
    line: Number.isInteger(row.StartLine) ? row.StartLine : null,
  }))
  return {
    status: findings.length > 0 ? 'fail' : 'pass',
    findings: findings.slice(0, MAX_FINDINGS),
    summary: findings.length > 0 ? `${findings.length} secret finding(s)` : 'no secret findings',
  }
}

function runSemgrep(root, tmp, config) {
  const exe = tool('semgrep', 'NIBIE_SEMGREP')
  const rules = resolve(root, config.semgrepConfig || 'security/semgrep.yml')
  if (!existsSync(rules)) return { status: 'fail', findings: [], summary: 'security/semgrep.yml is missing' }
  const report = join(tmp, 'semgrep.json')
  const args = [
    'scan', '--config', rules, '--json', '--metrics=off', '--disable-version-check', '--quiet', '--timeout', '20',
    '--exclude', 'node_modules', '--exclude', 'dist', '--exclude', 'out', '--exclude', '.next', '--exclude', 'coverage', '--exclude', 'build',
    '--exclude', '*.test.*', '--exclude', '*.spec.*', '--exclude', 'tests', '--exclude', 'test', '--exclude', 'e2e',
    '--output', report, '.',
  ]
  const res = run(exe, args, { cwd: root })
  if (missingTool(res)) return { status: 'not_run', findings: [], summary: 'semgrep is not installed' }
  let parsed
  try {
    parsed = JSON.parse(readFileSync(report, 'utf8'))
  } catch {
    return { status: 'fail', findings: [], summary: 'semgrep report was unreadable' }
  }
  const rawFindings = Array.isArray(parsed.results) ? parsed.results : []
  const findings = rawFindings.map((row) => ({
    rule: sanitizeDetail(String(row.check_id || '').split('.').pop()),
    severity: String(row.extra?.severity ?? 'INFO').toUpperCase(),
    path: sanitizeDetail(relativePath(root, resolve(root, row.path || ''))),
    line: Number.isInteger(row.start?.line) ? row.start.line : null,
  }))
  const errors = Array.isArray(parsed.errors) ? parsed.errors.length : 0
  if (res.error || (!existsSync(report) && res.status !== 0)) {
    return { status: 'fail', findings: [], summary: 'semgrep could not complete' }
  }
  const failing = findings.filter((finding) => SEVERITY_RANK[finding.severity.toLowerCase()] >= SEVERITY_RANK.high)
  const warnings = findings.length - failing.length
  if (errors > 0) return { status: 'fail', findings: [], summary: `semgrep reported ${errors} scan error(s)` }
  return {
    status: failing.length > 0 ? 'fail' : 'pass',
    findings: findings.slice(0, MAX_FINDINGS),
    summary: `${failing.length} high/critical finding(s), ${warnings} advisory finding(s)${errors ? `, ${errors} scan error(s)` : ''}`,
  }
}

function auditFindingsFromNpm(stdout) {
  let parsed
  try {
    parsed = JSON.parse(stdout)
  } catch {
    return { error: 'npm audit returned unreadable JSON' }
  }
  if (parsed.error && !parsed.vulnerabilities) return { error: 'npm audit returned an error response' }
  const vulns = parsed.vulnerabilities && typeof parsed.vulnerabilities === 'object' ? parsed.vulnerabilities : {}
  const out = []
  for (const [name, info] of Object.entries(vulns)) {
    const severity = String(info?.severity ?? 'unknown').toLowerCase()
    if (SEVERITY_RANK[severity] >= SEVERITY_RANK.high) {
      const via = info.via ?? []
      const ids = via.filter((v) => v && typeof v === 'object' && SEVERITY_RANK[v.severity] >= SEVERITY_RANK.high).map((v) => String(v.url ?? '').split('/').pop())
      for (const advisory of ids.length ? ids : [null]) out.push({ package: sanitizeDetail(name), severity, advisory, fixAvailable: Boolean(info.fixAvailable) })
    }
  }
  return { findings: out }
}

function auditFindingsFromPnpm(stdout) {
  let parsed
  try {
    parsed = JSON.parse(stdout)
  } catch {
    return { error: 'pnpm audit returned unreadable JSON' }
  }
  const out = []
  const advisories = parsed.advisories && typeof parsed.advisories === 'object' ? parsed.advisories : null
  if (advisories) {
    for (const info of Object.values(advisories)) {
      const severity = String(info?.severity ?? 'unknown').toLowerCase()
      if (SEVERITY_RANK[severity] >= SEVERITY_RANK.high) {
        out.push({ package: sanitizeDetail(info?.module_name ?? info?.moduleName ?? 'package'), severity, advisory: info?.github_advisory_id ?? /GHSA-[a-z0-9-]+/.exec(info?.url ?? '')?.[0] ?? null })
      }
    }
  }
  const packages = parsed.packages && typeof parsed.packages === 'object' ? parsed.packages : parsed.vulnerabilities && typeof parsed.vulnerabilities === 'object' ? parsed.vulnerabilities : null
  if (packages) {
    for (const [name, info] of Object.entries(packages)) {
      const severity = String(info?.severity ?? 'unknown').toLowerCase()
      if (SEVERITY_RANK[severity] >= SEVERITY_RANK.high) out.push({ package: sanitizeDetail(name), severity })
    }
  }
  if (out.length === 0 && parsed.error) return { error: 'pnpm audit returned an error response' }
  if (out.length === 0 && !advisories && !packages && !Array.isArray(parsed)) {
    return { error: 'pnpm audit returned an unsupported response' }
  }
  const dedup = new Map(out.map((item) => [`${item.package}:${item.severity}:${item.advisory ?? ''}`, item]))
  return { findings: [...dedup.values()] }
}

function runDependencyAudit(root, config) {
  const entries = Array.isArray(config.audits) && config.audits.length > 0 ? config.audits : [{ manager: 'npm', dir: '.' }]
  const findings = []
  const failures = []
  for (const entry of entries) {
    const cwd = resolve(root, entry.dir ?? '.')
    const label = sanitizeDetail(entry.dir ?? '.')
    const manager = entry.manager === 'pnpm' ? 'pnpm' : 'npm'
    const exe = manager === 'pnpm' ? tool('pnpm', 'NIBIE_PNPM') : 'npm'
    const res = run(exe, ['audit', '--json'], { cwd, shell: true })
    const notInstalled = missingTool(res) || (res.status === 127 && !res.stdout.trim()) || (res.status === 1 && !res.stdout.trim() && /not recognized|not found|ENOENT/i.test(res.stderr))
    if (notInstalled) return { status: 'not_run', findings: [], summary: `${manager} audit tool is not installed` }
    if (res.error) {
      failures.push(`${manager} audit at ${label} could not start`)
      continue
    }
    // npm/pnpm audit exit non-zero when vulnerabilities exist; parse stdout when possible.
    const parsed = manager === 'pnpm' ? auditFindingsFromPnpm(res.stdout) : auditFindingsFromNpm(res.stdout)
    if (parsed.error) {
      failures.push(`${parsed.error} at ${label}`)
      continue
    }
    findings.push(...parsed.findings.map((item) => ({ ...item, path: label })))
  }
  if (failures.length > 0) return { status: 'fail', partial: true, findings: findings.slice(0, MAX_FINDINGS), summary: failures.join('; ') }
  return {
    status: findings.length > 0 ? 'fail' : 'pass',
    findings: findings.slice(0, MAX_FINDINGS),
    summary: findings.length > 0 ? `${findings.length} high/critical dependency finding(s)` : 'no high/critical dependency findings',
  }
}

/**
 * Finds tracked files that look like customer lists. One stray address is normal in a repository; many different ones in
 * a single file are an export. Only the count is reported, never an address. `reviewedFiles` names files whose addresses
 * are made up, such as a test for a mail filter.
 */
export function runPersonalData(root, config = {}) {
  const max = config.maxPerFile ?? 5
  const allowed = new Set((config.allowDomains ?? []).map((domain) => domain.toLowerCase()))
  const res = run('git', ['ls-files', '-z'], { cwd: root, timeout: 30_000 })
  if (missingTool(res) || res.error || res.status !== 0) return { status: 'not_run', findings: [], summary: 'git could not list the tracked files' }
  const reviewed = new Set(config.reviewedFiles ?? [])
  const findings = []
  let unread = 0
  const files = res.stdout.split('\0').filter((file) => file && !reviewed.has(file))
  for (const file of files) {
    const full = join(root, file)
    let bytes
    try {
      // A tracked file can be missing from the working tree, and a symbolic link can point outside the repository.
      if (!lstatSync(full).isFile()) continue
      bytes = readFileSync(full)
    } catch (error) {
      if (error?.code !== 'ENOENT') unread += 1
      continue
    }
    if (!bytes.includes(64) || bytes.subarray(0, 8000).includes(0)) continue
    const people = new Set()
    const text = bytes.toString('utf8')
    // Look around each @ only: matching the whole text takes 25 seconds on a repository with minified files.
    for (let at = text.indexOf('@'); at !== -1; at = text.indexOf('@', at + 1)) {
      const address = text.slice(Math.max(0, at - 64), at + 256).match(EMAIL)?.find((found) => text.startsWith(found, at - found.indexOf('@')))
      const host = address?.slice(address.indexOf('@') + 1).toLowerCase()
      if (host && !SAFE_EMAIL_HOST.test(host) && !allowed.has(host)) people.add(address.toLowerCase())
    }
    if (people.size > max) findings.push({ rule: 'personal_data', path: file, line: null, severity: 'high', detail: `${people.size} different email addresses` })
  }
  if (unread > 0) return { status: 'fail', findings: [], summary: `${unread} tracked file(s) could not be read` }
  return {
    status: findings.length > 0 ? 'fail' : 'pass',
    findings: findings.slice(0, MAX_FINDINGS),
    summary: findings.length > 0 ? `${findings.length} file(s) look like a customer list` : `${files.length} tracked file(s) checked`,
  }
}

function runActionlint(root) {
  const files = listWorkflowFiles(root)
  if (files.length === 0) return { status: 'pass', findings: [], summary: 'no workflows' }
  const exe = tool('actionlint', 'NIBIE_ACTIONLINT')
  const res = run(exe, ['-no-color', '-oneline', ...files], { cwd: root })
  if (missingTool(res)) return { status: 'not_run', findings: [], summary: 'actionlint is not installed' }
  const lines = `${res.stdout}\n${res.stderr}`.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const findings = []
  for (const line of lines) {
    const match = /^(.+?):(\d+):(\d+):\s*(.+?)(?:\s+\[(.+)\])?$/.exec(line)
    if (!match) continue
    const path = relativePath(root, resolve(root, match[1]))
    findings.push({ rule: sanitizeDetail(match[5] || 'actionlint'), path, line: Number(match[2]), detail: sanitizeDetail(match[4]) })
  }
  if (res.error) return { status: 'fail', findings: [], summary: 'actionlint could not complete' }
  if (res.status !== 0 && findings.length === 0) findings.push({ rule: 'actionlint', path: '.github/workflows', line: null, detail: 'actionlint failed' })
  return {
    status: res.status === 0 ? 'pass' : 'fail',
    findings: findings.slice(0, MAX_FINDINGS),
    summary: res.status === 0 ? 'workflow syntax and expressions valid' : `${findings.length} workflow lint finding(s)`,
  }
}

function runCustom(root, control) {
  if (!Array.isArray(control.command) || control.command.length === 0) {
    return { status: 'fail', findings: [], summary: 'custom control command is missing' }
  }
  const [exe, ...args] = control.command
  const res = run(exe, args, { cwd: resolve(root, control.cwd ?? '.') })
  if (missingTool(res)) return { status: 'not_run', findings: [], summary: `${exe} is not installed` }
  if (res.error || res.status !== 0) {
    const last = `${res.stdout}\n${res.stderr}`.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(-3).join(' | ')
    return {
      status: 'fail',
      findings: [{ rule: control.id, path: sanitizeDetail(control.cwd ?? '.'), line: null, detail: sanitizeDetail(last || 'command failed') }],
      summary: sanitizeDetail(last || 'command failed'),
    }
  }
  return { status: 'pass', findings: [], summary: sanitizeDetail(control.success ?? 'command passed') }
}

const blocks = (f) => {
  const rank = SEVERITY_RANK[String(f.severity ?? 'high').toLowerCase()]
  return rank === undefined || rank >= SEVERITY_RANK.high
}
const covers = (m, f) => (m.package ? f.package === m.package && f.advisory === m.advisory : f.rule === m.rule && f.path === m.path)

export function applyExceptions(controls, valid) {
  return controls.map((control) => {
    const mine = valid.filter((e) => e.control === control.id)
    if (control.status === 'not_configured') {
      const e = mine.find((x) => !x.match)
      return e ? { ...control, status: 'exception', summary: `approved exception ${e.id} until ${e.expiresAt}`, exceptions: [e] } : control
    }
    // A scanner that failed has nothing to match, and a capped list may hide more: both keep blocking.
    if (control.status !== 'fail' || !control.findings?.length || control.findings.length >= MAX_FINDINGS) return control
    const used = new Set()
    // Accepted findings stay in the evidence, marked: one that just disappears would be read as resolved.
    const findings = control.findings.map((f) => {
      const e = mine.find((x) => x.match && covers(x.match, f))
      if (!e) return f
      used.add(e)
      return { ...f, exception: { id: e.id, expiresAt: e.expiresAt } }
    })
    if (used.size === 0) return control
    const open = findings.filter((f) => !f.exception && blocks(f))
    if (open.length > 0) return { ...control, findings, exceptions: [...used], summary: `${open.length} finding(s) not covered by an exception` }
    return { ...control, findings, status: 'exception', summary: `covered by ${[...used].map((e) => e.id).join(', ')}`, exceptions: [...used] }
  })
}

const SEVERITY_NAME = { info: 'low', low: 'low', warning: 'medium', medium: 'medium', moderate: 'medium', error: 'high', high: 'high', critical: 'critical' }

/**
 * Same problem, same ID, on every run: the line number and the wording are left out because they move. Repeats inside
 * one file become one finding with a count.
 */
export function identifyFindings(product, control) {
  const byId = new Map()
  for (const finding of control.findings ?? []) {
    const key = [product, control.id, finding.rule ?? '', finding.package ?? '', finding.advisory ?? '', finding.path ?? ''].join('|')
    const id = `NF-${createHash('sha256').update(key).digest('hex').slice(0, 12)}`
    const seen = byId.get(id)
    if (seen) seen.count += 1
    else {
      const fallback = control.id === 'SEC-SECRET-01' ? 'critical' : 'high'
      byId.set(id, { id, ...finding, severity: SEVERITY_NAME[String(finding.severity ?? fallback).toLowerCase()] ?? 'high', count: 1 })
    }
  }
  return [...byId.values()]
}

/** False when the control gave no full answer, so a finding missing from it must not be read as fixed. */
export function isComplete(control) {
  if (control.partial || NO_ANSWER.has(control.status)) return false
  if ((control.findings ?? []).length >= MAX_FINDINGS) return false
  return control.status !== 'fail' || (control.findings ?? []).length > 0
}

/** New, still open and resolved finding IDs against an earlier run of the same product. */
export function compareEvidence(previous, current) {
  const ids = (evidence) => new Map(evidence.controls.flatMap((control) => (control.findings ?? []).map((finding) => [finding.id, control.id])))
  const before = ids(previous)
  const after = ids(current)
  const complete = new Set(current.controls.filter((control) => control.complete).map((control) => control.id))
  return {
    new: [...after.keys()].filter((id) => !before.has(id)),
    open: [...after.keys()].filter((id) => before.has(id)),
    resolved: [...before].filter(([id, control]) => !after.has(id) && complete.has(control)).map(([id]) => id),
    unknown: [...before].filter(([id, control]) => !after.has(id) && !complete.has(control)).map(([id]) => id),
  }
}

export function toMarkdown(evidence) {
  const cell = (value) => String(value ?? '').replaceAll('|', '\\|')
  const lines = [
    `## Security gate: ${evidence.product}`,
    '',
    `Result: **${evidence.result}** (${evidence.mode}), ${evidence.generatedAt}, ${Math.round((evidence.durationMs ?? 0) / 100) / 10} s`,
    '',
    '| Control | Status | Complete | Summary |',
    '|---|---|---|---|',
    ...evidence.controls.map((c) => `| ${c.id} | ${c.status} | ${c.complete ? 'yes' : '**no**'} | ${cell(c.summary)} |`),
  ]
  const findings = evidence.controls.flatMap((c) => c.findings.map((f) => ({ control: c.id, ...f })))
  if (findings.length > 0) {
    lines.push('', '| Finding | Severity | Control | Where |', '|---|---|---|---|')
    for (const f of findings) lines.push(`| ${f.id} | ${f.severity}${f.exception ? ` (accepted until ${f.exception.expiresAt})` : ''} | ${f.control} | ${cell([f.package, f.advisory, f.rule, f.path].filter(Boolean).join(' '))} |`)
  }
  if (evidence.changes) lines.push('', `New: ${evidence.changes.new.length}. Resolved: ${evidence.changes.resolved.length}. Not checked this time: ${evidence.changes.unknown.length}.`)
  return `${lines.join('\n')}\n`
}

/** What to do about a failing control, for whoever reads the evidence away from the repository. */
const REMEDIATION = {
  'SEC-SECRET-01': 'Revoke the credential first, then remove it from the code.',
  'SEC-PII-01': 'Move the export out of Git and ignore its folder. Decide separately whether the history needs a rewrite.',
  'SEC-SAST-01': 'Fix the reported line, or record a time-limited exception with a reason.',
  'SEC-SUPPLY-01': 'Update the package to a fixed version.',
  'SEC-WORKFLOW-01': 'Change the workflow so that it follows the policy in security/harness.json.',
  'SEC-EXCEPTION-01': 'Fix, renew or remove the exception record.',
  'PLT-BRANCH-01': 'Add a ruleset that blocks force pushes and deletion and requires the CI check.',
  'PLT-REPO-01': 'Give workflows a read-only token by default and turn on Dependabot alerts.',
  'PLT-DEPLOY-01': 'Limit the environment to the main branch and move deploy secrets into it.',
  'PLT-RUNNER-01': 'Give every runner its own system user and set NoNewPrivileges.',
  'PLT-BACKUP-01': 'Start the scheduled backup and check its log.',
  'PLT-BACKUP-02': 'Restore the latest copy into an isolated database and record the date.',
  'PLT-PUBLIC-01': 'Set the missing header, redirect or certificate on the site.',
  'PLT-MAIL-01': 'Check the DMARC reports, then move the policy to quarantine.',
  'PLT-DRIFT-01': 'Copy starter/security/check.mjs from the foundation again.',
}

export function buildEvidence({ config, mode, controls, problems, root, startedAt = Date.now(), previous = null }) {
  const failedStates = new Set(['fail', 'not_run', 'not_configured'])
  const raw = [...controls]
  if (problems.length > 0) {
    raw.push({
      id: 'SEC-EXCEPTION-01',
      title: 'Security exceptions are valid and current',
      status: 'fail',
      summary: `${problems.length} invalid or expired exception record(s)`,
      findings: problems.slice(0, MAX_FINDINGS),
    })
  }
  const all = raw.map((control) => ({ ...control, remediation: REMEDIATION[control.id] ?? null, complete: isComplete(control), findings: identifyFindings(config.product, control) }))
  const rawFailures = all.filter((control) => failedStates.has(control.status))
  const exceptionsUsed = all.some((control) => control.status === 'exception')
  const effectiveFailure = rawFailures.length > 0
  const result = effectiveFailure ? (mode === 'enforce' ? 'fail' : 'would_fail') : exceptionsUsed ? 'pass_with_exceptions' : 'pass'
  const evidence = {
    schema: 'nibie.harness.evidence/v1',
    product: config.product,
    profile: config.profile,
    mode,
    commit: gitCommit(root),
    runId: process.env.GITHUB_RUN_ID ?? null,
    generatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    durationMs: Date.now() - startedAt,
    policyVersion: config.policyVersion ?? '2026-12-25.1',
    result,
    controls: all,
    redaction: 'identifier-only',
  }
  if (previous?.schema === evidence.schema && previous.product === evidence.product) evidence.changes = compareEvidence(previous, evidence)
  return evidence
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    console.log('Usage: node security/check.mjs [--mode local|advisory|enforce] [--evidence <file>] [--markdown <file>] [--previous <evidence file>] [--root <dir>]')
    return
  }
  if (!MODES.has(args.mode)) throw new Error('--mode must be local, advisory or enforce')
  const startedAt = Date.now()
  const root = args.root
  const configPath = join(root, 'security', 'harness.json')
  if (!existsSync(configPath)) throw new Error('security/harness.json is missing')
  const config = readJson(configPath)
  if (config.schema !== 'nibie.harness.config/v1' || typeof config.product !== 'string' || typeof config.profile !== 'string') {
    throw new Error('security/harness.json has an unsupported schema')
  }
  const exceptionsPath = join(root, 'security', 'exceptions.json')
  const rawExceptions = existsSync(exceptionsPath) ? readJson(exceptionsPath) : { schema: 'nibie.harness.exceptions/v1', exceptions: [] }
  const { valid, problems } = validateExceptions(rawExceptions, config.product)

  const tmp = mkdtempSync(join(tmpdir(), 'nibie-harness-'))
  const controls = []
  const timed = (check) => {
    const from = Date.now()
    return { ...check(), durationMs: Date.now() - from }
  }
  try {
    controls.push({ id: 'SEC-SECRET-01', title: 'No committed secrets', ...timed(() => runGitleaks(root, tmp)) })
    controls.push({ id: 'SEC-PII-01', title: 'No customer lists in Git', ...timed(() => runPersonalData(root, config.personalData)) })

    controls.push({ id: 'SEC-SAST-01', title: 'Static application security scan', ...timed(() => runSemgrep(root, tmp, config)) })

    controls.push({ id: 'SEC-SUPPLY-01', title: 'Dependency vulnerability gate', ...timed(() => runDependencyAudit(root, config)) })

    const workflows = runWorkflowPolicy(root, config)
    const lint = runActionlint(root)
    const workflowFindings = [...workflows.findings, ...lint.findings]
    const workflowStatus = workflows.findings.length > 0 || lint.status === 'fail' ? 'fail' : lint.status === 'not_run' ? 'not_run' : 'pass'
    controls.push({
      id: 'SEC-WORKFLOW-01',
      title: 'Workflow permissions, write path and action pinning',
      status: workflowStatus,
      partial: lint.status === 'not_run',
      findings: workflowFindings.slice(0, MAX_FINDINGS),
      summary: workflowStatus === 'pass' ? `${workflows.files.length} workflow(s) checked; ${lint.summary}` : `${workflowFindings.length} workflow policy/lint finding(s)`,
    })

    for (const custom of config.customControls ?? []) {
      const result = runCustom(root, custom)
      controls.push({ id: custom.id, title: custom.title ?? custom.id, ...result })
    }

    for (const deferred of config.deferredControls ?? []) {
      controls.push({
        id: deferred.id,
        title: deferred.title ?? deferred.id,
        status: 'not_configured',
        findings: [],
        summary: sanitizeDetail(deferred.reason || 'not configured for this repository'),
      })
    }

    const withExceptions = applyExceptions(controls, valid)
    const previous = args.previous && existsSync(resolve(root, args.previous)) ? readJson(resolve(root, args.previous)) : null
    const evidence = buildEvidence({ config, mode: args.mode, controls: withExceptions, problems, root, startedAt, previous })
    controls.length = 0
    controls.push(...withExceptions)

    console.log(`Nibie harness: ${config.product} [${config.profile}] mode=${args.mode}`)
    for (const control of evidence.controls) {
      const marker = control.status === 'pass' ? 'PASS' : control.status === 'exception' ? 'EXEMPT' : control.status === 'not_configured' ? 'GAP' : control.status === 'not_run' ? 'SKIP' : 'FAIL'
      console.log(`${marker.padEnd(6)} ${control.id.padEnd(18)} ${control.summary}`)
      for (const finding of (control.findings ?? []).slice(0, 10)) {
        if (finding.package) {
          console.log(`         - ${finding.package} [${finding.severity ?? 'unknown'}] in ${finding.path ?? '.'}${finding.exception ? ' (accepted)' : ''}`)
          continue
        }
        const where = finding.line ? `${finding.path ?? '.'}:${finding.line}` : finding.path ?? '.'
        console.log(`         - ${finding.rule ?? 'finding'} ${where}${finding.detail ? ` (${finding.detail})` : ''}${finding.exception ? ' (accepted)' : ''}`)
      }
      if ((control.findings ?? []).length > 10) console.log(`         ... ${control.findings.length - 10} more finding(s) in evidence`)
    }
    console.log(`Result: ${evidence.result}`)
    if (args.evidence) {
      const out = resolve(root, args.evidence)
      writeFileSync(out, `${JSON.stringify(evidence, null, 2)}\n`, 'utf8')
      console.log(`Evidence: ${out}`)
    }
    if (args.markdown) appendFileSync(resolve(root, args.markdown), toMarkdown(evidence), 'utf8')
    const enforceFailure = args.mode === 'enforce' && evidence.result === 'fail'
    process.exitCode = enforceFailure ? 1 : 0
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  main().catch((error) => {
    console.error(`Nibie harness error: ${sanitizeDetail(error instanceof Error ? error.message : String(error))}`)
    process.exitCode = 1
  })
}
