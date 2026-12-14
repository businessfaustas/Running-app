import type { SlotDetail, SlotSummary } from '@pacemates/shared'
import { describe, expect, it } from 'vitest'
import { groupBySeries, rosterCsv, rosterFileName } from './organizer'

const BOM = String.fromCharCode(0xfeff)
const base = { id: 'a', title: 'Ąžuolyno bėgimas', date: '2027-01-05', startTime: '18:00' }

describe('rosterCsv', () => {
  const slot = {
    ...base,
    participants: [
      { name: 'Jonas', status: 'ACCEPTED', joinedAt: '2027-01-01T10:00:00Z', isHost: true },
      {
        name: '=HYPERLINK("x")',
        status: 'ACCEPTED',
        joinedAt: '2027-01-02T10:00:00Z',
        isHost: false,
      },
      { name: 'Ona, Ūla', status: 'ACCEPTED', joinedAt: '2027-01-03T10:00:00Z', isHost: false },
    ],
  } as unknown as SlotDetail

  it('lists everyone with a header and a UTF-8 marker', () => {
    const csv = rosterCsv(slot)
    expect(csv.startsWith(`${BOM}Vardas,Statusas`)).toBe(true)
    expect(csv).toContain('Jonas,Dalyvauja,2027-01-01T10:00:00Z,Organizatorius')
  })

  it('stops names being run as spreadsheet formulas', () => {
    expect(rosterCsv(slot)).toContain(`"'=HYPERLINK(""x"")"`)
  })

  it('quotes names with commas', () => {
    expect(rosterCsv(slot)).toContain('"Ona, Ūla"')
  })
})

describe('rosterFileName', () => {
  it('makes a plain file name', () => {
    expect(rosterFileName(base)).toBe('azuolyno-begimas-2027-01-05.csv')
  })
})

describe('groupBySeries', () => {
  const s = (id: string, date: string, seriesId: string | null) =>
    ({ ...base, id, date, seriesId }) as SlotSummary
  it('groups sessions of a series in date order', () => {
    const groups = groupBySeries([
      s('3', '2027-01-19', 'x'),
      s('1', '2027-01-05', 'x'),
      s('9', '2027-01-07', null),
      s('2', '2027-01-12', 'x'),
    ])
    expect(groups.map((g) => g.map((x) => x.id))).toEqual([['1', '2', '3'], ['9']])
  })
})
