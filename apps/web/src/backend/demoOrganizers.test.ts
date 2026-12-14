import type { NewSlotInput } from '@pacemates/shared'
import { describe, expect, it } from 'vitest'
import { createDemoBackend, type KeyValueStorage } from './demo'
import { MESSAGES } from './messages'

const VILNIUS_NINE = new Date('2026-10-13T09:00:00+03:00')

function setup() {
  const data = new Map<string, string>()
  const storage: KeyValueStorage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  }
  return createDemoBackend({ storage, now: () => VILNIUS_NINE, latencyMs: 0 })
}

const slot: NewSlotInput = {
  title: 'Antradienio bėgimas',
  sportType: 'RUN',
  date: '2026-10-20',
  startTime: '18:30',
  endTime: '19:30',
  distanceKm: 8,
  targetPace: '5:30–6:00 /km',
  vibeTag: 'SOCIAL_CHAT',
  description: null,
  meetingPoint: { name: 'Žvejų uostas', lat: 55.71, lng: 21.13 },
  maxParticipants: 20,
}

async function signedIn() {
  const backend = setup()
  await backend.signUp({ name: 'Org Anizer', email: 'org@example.com', password: 'longenough1' })
  return backend
}

describe('club organizers (preview mode)', () => {
  it('refuses a series until the person is an organizer of that club', async () => {
    const backend = await signedIn()
    await expect(backend.createSeries({ clubSlug: 'klubas', weeks: 4, slot })).rejects.toThrow(
      MESSAGES.notOrganizer,
    )
  })

  it('posts one session a week, each with the club and a shared series id', async () => {
    const backend = await signedIn()
    await backend.requestOrganizer('klubas', null)
    expect(await backend.listMyOrganizerships()).toEqual([
      { clubSlug: 'klubas', status: 'APPROVED' },
    ])
    const made = await backend.createSeries({ clubSlug: 'klubas', weeks: 4, slot })
    expect(made.map((s) => s.date)).toEqual([
      '2026-10-20',
      '2026-10-27',
      '2026-11-03',
      '2026-11-10',
    ])
    expect(new Set(made.map((s) => s.seriesId)).size).toBe(1)
    expect(made.every((s) => s.clubSlug === 'klubas')).toBe(true)
    const listed = await backend.listSlots({ from: '2026-10-20', to: '2026-11-10' })
    expect(listed.filter((s) => s.clubSlug === 'klubas')).toHaveLength(4)
  })

  it('only allows 2 to 12 weeks', async () => {
    const backend = await signedIn()
    await backend.requestOrganizer('klubas', null)
    for (const weeks of [1, 13]) {
      await expect(backend.createSeries({ clubSlug: 'klubas', weeks, slot })).rejects.toThrow(
        MESSAGES.seriesWeeks,
      )
    }
  })

  it('cancels only the series sessions still to come', async () => {
    const backend = await signedIn()
    await backend.requestOrganizer('klubas', null)
    const made = await backend.createSeries({ clubSlug: 'klubas', weeks: 3, slot })
    expect(await backend.cancelSeries(made[0]!.seriesId!)).toBe(3)
    const listed = await backend.listSlots({ from: '2026-10-20', to: '2026-11-10' })
    expect(
      listed.filter((s) => s.clubSlug === 'klubas').every((s) => s.status === 'CANCELLED'),
    ).toBe(true)
  })
})
