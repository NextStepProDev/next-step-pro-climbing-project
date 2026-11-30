import { slotKindFlags, type SlotKind } from './slotKind'

/*
 * Saving an edited slot. Two forms edit a slot — inline in the calendar's SlotDetailModal and the
 * EditSlotModal of the Slots panel — and each built its own request; one even said "the same
 * guard as SlotDetailModal" in a comment, which is the copy admitting it is a copy. The rules
 * that matter live in the request, not in either form, so the request is built here once.
 */

/** What both edit forms hold. */
export interface SlotEditForm {
  date: string
  startTime: string
  endTime: string
  maxParticipants: number
  title: string
  kind: SlotKind
}

/** The invitations as an edit form knows them. */
export interface SlotEditInvites {
  /** Held seats belong to a bookable standalone slot; an event's day slot keeps them on the event. */
  manageable: boolean
  /** Whether the server's list has arrived — see `invitedUserIds` below. */
  loaded: boolean
  userIds: string[]
}

export interface UpdateTimeSlotRequest {
  date?: string
  startTime?: string
  endTime?: string
  maxParticipants?: number
  title?: string
  isAvailabilityWindow?: boolean
  isUnavailable?: boolean
  sendNotifications?: boolean
  invitedUserIds?: string[]
}

/** Whether the invitations can be managed on a slot of this kind, standalone or an event's day. */
export function canManageSlotInvites(kind: SlotKind, eventId: string | null | undefined): boolean {
  return kind === 'REGULAR' && !eventId
}

export function slotUpdateRequest(form: SlotEditForm, invites: SlotEditInvites): UpdateTimeSlotRequest {
  return {
    date: form.date,
    startTime: form.startTime,
    endTime: form.endTime,
    // Capacity is left out for an absence, so a slot that still has people booked fails as
    // "cannot mark unavailable" rather than as a capacity error. A window always takes one.
    ...(form.kind === 'UNAVAILABLE'
      ? {}
      : { maxParticipants: form.kind === 'WINDOW' ? 1 : form.maxParticipants }),
    title: form.title || '',
    ...slotKindFlags(form.kind),
    // ⚠️ Three states, and the middle one is the whole protection: absent means "leave them
    // alone", [] means "withdraw them all". Until the server's list has arrived (or when it
    // failed) the field must be absent — sending [] for a title change silently withdrew every
    // invitation, and the admin heard about it from the people who stopped coming.
    ...(!invites.manageable
      ? { invitedUserIds: [] }
      : invites.loaded
        ? { invitedUserIds: invites.userIds }
        : {}),
  }
}
