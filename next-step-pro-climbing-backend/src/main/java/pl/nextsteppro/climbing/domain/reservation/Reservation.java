package pl.nextsteppro.climbing.domain.reservation;

import jakarta.persistence.*;
import org.jspecify.annotations.Nullable;
import pl.nextsteppro.climbing.domain.StoredText;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlot;
import pl.nextsteppro.climbing.domain.user.User;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "reservations", uniqueConstraints = {
    @UniqueConstraint(columnNames = {"user_id", "time_slot_id"})
})
public class Reservation {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "time_slot_id", nullable = false)
    private TimeSlot timeSlot;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private ReservationStatus status = ReservationStatus.CONFIRMED;

    @Column(nullable = false)
    private int participants = 1;

    @Column(length = 500)
    @Nullable
    private String comment;

    // Reservation added manually by the admin from the panel — the "new reservations" badge skips it
    // (the admin does not need a notification about their own action).
    @Column(name = "created_by_admin", nullable = false)
    private boolean createdByAdmin = false;

    /**
     * When the seat was taken — the last time, see {@link #reactivate}. Every reader means that:
     * the "new reservations" badge, the "new" marker in the admin list, the coach's per-athlete
     * badge, the booking time on participant lists. Updatable for that reason.
     */
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected Reservation() {}

    public Reservation(User user, TimeSlot timeSlot) {
        this.user = user;
        this.timeSlot = timeSlot;
    }

    @PrePersist
    void onCreate() {
        createdAt = Instant.now();
        updatedAt = Instant.now();
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }

    public UUID getId() {
        return id;
    }

    public User getUser() {
        return user;
    }

    public TimeSlot getTimeSlot() {
        return timeSlot;
    }

    /**
     * Initialises the lazy associations that the {@code @Async} mail methods will read.
     *
     * <p>{@code MailService.send*(Reservation)} runs on the mail executor and dereferences
     * {@code getUser()} and {@code getTimeSlot()} there. With {@code open-in-view: false} the
     * request's persistence context is gone by then, so an uninitialised proxy throws
     * {@code LazyInitializationException} — which the async decorator swallows, so the mail simply
     * never arrives and nothing is logged. Touching a non-identifier getter forces the load while
     * the entity is still managed; {@code getId()} would not, because Hibernate answers that from
     * the proxy without going to the database.
     *
     * <p>It lives on the entity rather than in one of the services because both
     * {@code ReservationService} and the admin services hand reservations to those mail methods,
     * and which associations a mail reader needs is a property of this row, not of any caller.
     * The audit on 2026-08-29 found {@code AdminParticipantService.cancelReservationByAdmin}
     * sending without it and working anyway — but only because the mail thread happened to reach
     * the caller's session before it closed. That is a race, not a contract.
     */
    public void touchForAsyncMail() {
        getUser().getEmail();
        getTimeSlot().getDate();
        // getDisplayTitle() falls back to the event's title, so the event is read on the mail thread too
        if (getTimeSlot().getEvent() != null) {
            getTimeSlot().getEvent().getTitle();
        }
    }

    public ReservationStatus getStatus() {
        return status;
    }

    public void cancel() {
        this.status = ReservationStatus.CANCELLED;
    }

    public void cancelByAdmin() {
        this.status = ReservationStatus.CANCELLED_BY_ADMIN;
    }

    /**
     * Takes the seat again on the row a cancelled booking left behind. (user, slot) is unique, so
     * booking again cannot insert a row — and the old row must then read as the new booking it is.
     *
     * <p>Seven booking paths used to do this by hand and each reset a different part: none renewed
     * {@code createdAt}, so somebody who cancelled and booked again never lit the admin's "new
     * reservations" dot; none reset {@code createdByAdmin}, so the dot also followed whoever made
     * the first, cancelled booking; and the waitlist paths kept the old booking's comment.
     */
    public void reactivate(int participants, @Nullable String comment, boolean createdByAdmin) {
        if (!isCancelled()) {
            throw new IllegalStateException("Only a cancelled reservation can be taken again: " + id);
        }
        this.status = ReservationStatus.CONFIRMED;
        this.participants = participants;
        this.comment = comment;
        this.createdByAdmin = createdByAdmin;
        this.createdAt = Instant.now();
    }

    public boolean isConfirmed() {
        return status == ReservationStatus.CONFIRMED;
    }

    public boolean isCancelled() {
        return status == ReservationStatus.CANCELLED || status == ReservationStatus.CANCELLED_BY_ADMIN;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public int getParticipants() {
        return participants;
    }

    public void setParticipants(int participants) {
        this.participants = participants;
    }

    @Nullable
    public String getComment() {
        return comment;
    }

    public void setComment(@Nullable String comment) {
        this.comment = comment;
    }

    public boolean isCreatedByAdmin() {
        return createdByAdmin;
    }

    public void setCreatedByAdmin(boolean createdByAdmin) {
        this.createdByAdmin = createdByAdmin;
    }

    @Nullable
    public static String sanitizeComment(@Nullable String comment) {
        return StoredText.escapeAndCap(comment, 500);
    }
}
