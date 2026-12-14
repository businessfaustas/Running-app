import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/*
 * Database safety rules, checked against the migration files so a forgotten line can't ship:
 * with Supabase the database *is* the API, so every table and function is an endpoint and
 * must say who may use it.
 */

const dir = join(import.meta.dirname, '../../../supabase/migrations')
const sql = readdirSync(dir)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(dir, f), 'utf8'))
  .join('\n')

// Tables created with quoted names (drizzle) or plain ones (hand-written SQL).
const tables = [
  ...sql.matchAll(/create table\s+(?:if not exists\s+)?(?:"?public"?\.)?"?(\w+)"?\s*\(/gi),
]
  .map((m) => m[1]!)
  .filter((name) => !['rate_limit_hits'].includes(name)) // lives in the private schema
describe('migrations', () => {
  it('finds the public tables', () => {
    expect(tables.length).toBeGreaterThanOrEqual(9)
  })

  it.each(tables)('turns on row-level security for %s', (table) => {
    expect(sql).toMatch(
      new RegExp(`alter table\\s+(?:"?public"?\\.)?"?${table}"?\\s+enable row level security`, 'i'),
    )
  })

  it('makes every SECURITY DEFINER function pin its search_path (no schema hijacking)', () => {
    const definers = [...sql.matchAll(/create (?:or replace )?function[\s\S]*?\$\$[\s\S]*?\$\$/gi)]
      .map((m) => m[0])
      .filter((fn) => /security definer/i.test(fn))
    expect(definers.length).toBeGreaterThan(5)
    for (const fn of definers) {
      expect(fn, fn.slice(0, 80)).toMatch(/set search_path/i)
    }
  })

  it('keeps the private schema closed to the public', () => {
    expect(sql).toMatch(/revoke all on schema private from public/i)
  })

  // Reports can be filed without an account (the "Pranešk" form is open to everyone, as
  // content-reporting rules expect). It is insert-only, rate limited by a trigger and has no
  // read access. Anything else anonymous people may write has to be added here on purpose.
  const ANON_MAY_INSERT = new Set(['public.content_reports'])

  it('lets anonymous visitors write only where it is deliberate', () => {
    const grants = [...sql.matchAll(/grant\s+([a-z, ]+?)\s+on\s+([\w."]+)\s+to\s+([^;]+);/gi)]
    const anonWrites = grants
      .filter(
        ([, privileges, , roles]) =>
          /\banon\b/i.test(roles!) && /\b(all|insert|update|delete)\b/i.test(privileges!),
      )
      .map(([, , target]) => target!.replaceAll('"', ''))
    for (const target of anonWrites)
      expect(ANON_MAY_INSERT, `anon can write to ${target}`).toContain(target)
    // …and the one exception is insert-only.
    expect(sql).not.toMatch(
      /grant\s+(?:all|select|update|delete)[^;]*on\s+public\.content_reports[^;]*\banon\b/i,
    )
  })

  // Paid plans: only the payment webhook (service role) may ever write, so people can't give
  // themselves Plus from the browser.
  it('lets people read, but never write, their own plan and race passes', () => {
    for (const table of ['subscriptions', 'race_passes', 'stripe_events']) {
      expect(sql).toMatch(
        new RegExp(`revoke all on [^;]*public\\.${table}[^;]* from anon, authenticated`, 'i'),
      )
      for (const m of sql.matchAll(
        new RegExp(`grant\\s+([a-z, ]+?)\\s+on\\s+[^;]*public\\.${table}[^;]*to\\s+([^;]+);`, 'gi'),
      )) {
        expect(m[1], `${table} grant`).toMatch(/^\s*select\s*$/i)
        expect(m[2]).not.toMatch(/\banon\b/i)
      }
    }
    expect(sql).not.toMatch(
      /grant[^;]*\b(insert|update|delete|all)\b[^;]*public\.(subscriptions|race_passes)/i,
    )
  })

  // Club organizers: people may ask (as PENDING) and read their own request; only the operator
  // approves, so nobody can make themselves an organizer from the browser.
  it('never lets people approve themselves as club organizers', () => {
    const grants = [
      ...sql.matchAll(
        /grant\s+([a-z, ]+?(?:\([^)]*\))?)\s+on\s+public\.club_organizers\s+to\s+([^;]+);/gi,
      ),
    ]
    expect(grants.length).toBeGreaterThan(0)
    for (const [, privileges, roles] of grants) {
      expect(roles).not.toMatch(/\banon\b/i)
      expect(privileges).not.toMatch(/\b(update|delete|all)\b/i)
      // Inserts are limited to columns that exclude `status`.
      if (/insert/i.test(privileges!)) expect(privileges).not.toMatch(/\bstatus\b/i)
    }
    expect(sql).toMatch(/with check \([^;]*status = 'PENDING'/i)
  })

  it('only lets approved organizers post series, and keeps the series function off anon', () => {
    expect(sql).toMatch(/is_club_organizer\(p_club\)/)
    expect(sql).toMatch(
      /revoke all on function public\.create_slot_series\(jsonb, text, integer\) from public/i,
    )
    expect(sql).not.toMatch(/grant[^;]*create_slot_series[^;]*\banon\b/i)
  })
})
