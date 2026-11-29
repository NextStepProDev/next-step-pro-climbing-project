package pl.nextsteppro.climbing.domain;

import java.time.ZoneId;

/**
 * The one time zone of this domain. Every term in the database is a Polish local date and time,
 * while the production container runs in UTC — so every "now" compared with a term has to be
 * {@code LocalDateTime.now(AppTime.WARSAW)}; a bare {@code now()} is off by up to two hours
 * ({@code NoBareNowTest}).
 *
 * <p>It used to be declared privately in 23 classes, each with its own copy of the reason.
 */
public final class AppTime {

    public static final ZoneId WARSAW = ZoneId.of("Europe/Warsaw");

    private AppTime() {}
}
