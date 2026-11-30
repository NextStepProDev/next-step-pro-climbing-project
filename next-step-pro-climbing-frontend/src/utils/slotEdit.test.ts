import { describe, it, expect } from 'vitest'
import { canManageSlotInvites, slotUpdateRequest, type SlotEditForm } from './slotEdit'

const form = (overrides: Partial<SlotEditForm> = {}): SlotEditForm => ({
  date: '2030-06-10',
  startTime: '10:00',
  endTime: '12:00',
  maxParticipants: 6,
  title: 'Siła',
  kind: 'REGULAR',
  ...overrides,
})

describe('slotUpdateRequest — invitations', () => {
  it('leaves the invitations alone until the server list has arrived', () => {
    const request = slotUpdateRequest(form(), { manageable: true, loaded: false, userIds: [] })

    // Absent, not [] — [] would withdraw every invitation the slot has.
    expect('invitedUserIds' in request).toBe(false)
  })

  it('sends the picker list once it has loaded', () => {
    expect(slotUpdateRequest(form(), { manageable: true, loaded: true, userIds: ['u1'] }).invitedUserIds)
      .toEqual(['u1'])
  })

  it('clears them on a slot that cannot hold invitations', () => {
    expect(slotUpdateRequest(form({ kind: 'WINDOW' }), { manageable: false, loaded: false, userIds: ['u1'] })
      .invitedUserIds).toEqual([])
  })
})

describe('slotUpdateRequest — capacity', () => {
  const invites = { manageable: false, loaded: true, userIds: [] }

  it('leaves capacity out for an absence, so booked people fail as "cannot mark unavailable"', () => {
    expect('maxParticipants' in slotUpdateRequest(form({ kind: 'UNAVAILABLE' }), invites)).toBe(false)
  })

  it('gives a window one seat whatever the form held', () => {
    expect(slotUpdateRequest(form({ kind: 'WINDOW', maxParticipants: 9 }), invites).maxParticipants).toBe(1)
  })

  it('sends the flags that match the kind', () => {
    expect(slotUpdateRequest(form({ kind: 'UNAVAILABLE' }), invites))
      .toMatchObject({ isAvailabilityWindow: false, isUnavailable: true })
  })
})

describe('canManageSlotInvites', () => {
  it('allows invitations only on a bookable standalone slot', () => {
    expect(canManageSlotInvites('REGULAR', null)).toBe(true)
    expect(canManageSlotInvites('REGULAR', 'event-1')).toBe(false)
    expect(canManageSlotInvites('WINDOW', null)).toBe(false)
  })
})
