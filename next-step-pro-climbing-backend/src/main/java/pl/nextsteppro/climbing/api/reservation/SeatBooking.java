package pl.nextsteppro.climbing.api.reservation;

import org.jspecify.annotations.Nullable;
import pl.nextsteppro.climbing.domain.reservation.Reservation;
import pl.nextsteppro.climbing.domain.reservation.ReservationRepository;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlot;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.infrastructure.i18n.LocalizedMessage;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Writes a booking: a new row, or the cancelled row the pair (user, slot) already has — the
 * unique key allows only one, so booking again always reuses it.
 *
 * <p>Seven paths did this by hand (booking a slot, an event, confirming a slot or event waitlist
 * offer, the admin adding a participant to a slot or an event, assigning a guest to an account)
 * and had drifted on what a reused row keeps — see {@link Reservation#reactivate}. The capacity
 * and window checks stay with each caller: they are where those paths really differ.
 *
 * <p>Not a Spring bean, like {@link Occupancy}: each service builds one from the repository it
 * already has, so their constructors and tests stay as they are.
 */
public final class SeatBooking {

    private final ReservationRepository reservationRepository;

    public SeatBooking(ReservationRepository reservationRepository) {
        this.reservationRepository = reservationRepository;
    }

    /** The booking written, and whether it took back a cancelled row (the activity log says which). */
    public record Booked(Reservation reservation, boolean reactivated) {}

    /**
     * Books one slot. Callers check "already booked" first with their own message; reaching a
     * confirmed row here is refused with the same one rather than a unique-key violation.
     */
    public Booked book(User user, TimeSlot slot, int participants, @Nullable String comment, boolean byAdmin) {
        Reservation existing = reservationRepository.findByUserIdAndTimeSlotId(user.getId(), slot.getId());
        if (existing != null && !existing.isCancelled()) {
            throw new LocalizedMessage.Conflict("reservation.already.exists");
        }
        Reservation saved = reservationRepository.save(take(existing, user, slot, participants, comment, byAdmin));
        return new Booked(saved, existing != null);
    }

    /**
     * Books every given day of an event — a registered participant holds a reservation on each
     * one. One lookup for all days instead of one per day. A day already confirmed is left as it
     * is (the admin path relied on that), so the count is of days booked by this call.
     */
    public int bookEveryDay(User user, List<TimeSlot> days, int participants, @Nullable String comment, boolean byAdmin) {
        if (days.isEmpty()) return 0;
        Map<UUID, Reservation> existing = reservationRepository
            .findByUserIdAndTimeSlotIdIn(user.getId(), days.stream().map(TimeSlot::getId).toList()).stream()
            .collect(Collectors.toMap(r -> r.getTimeSlot().getId(), Function.identity()));
        int booked = 0;
        for (TimeSlot day : days) {
            Reservation row = existing.get(day.getId());
            if (row != null && !row.isCancelled()) continue;
            reservationRepository.save(take(row, user, day, participants, comment, byAdmin));
            booked++;
        }
        return booked;
    }

    private static Reservation take(@Nullable Reservation cancelled, User user, TimeSlot slot,
                                    int participants, @Nullable String comment, boolean byAdmin) {
        if (cancelled != null) {
            cancelled.reactivate(participants, comment, byAdmin);
            return cancelled;
        }
        Reservation fresh = new Reservation(user, slot);
        fresh.setParticipants(participants);
        fresh.setComment(comment);
        fresh.setCreatedByAdmin(byAdmin);
        return fresh;
    }
}
