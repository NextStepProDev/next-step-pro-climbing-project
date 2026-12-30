package pl.nextsteppro.climbing.api;

import pl.nextsteppro.climbing.infrastructure.i18n.LocalizedMessage;

import java.util.function.Supplier;

/**
 * The refusal for an id that names nothing, ready for {@code findById(id).orElseThrow(...)}.
 *
 * <p>A bare {@code orElseThrow()} answers the same question with {@code NoSuchElementException},
 * which no handler maps, so it fell to the catch-all as a 500 logged at ERROR. The window is
 * narrow but real: a request authenticated a moment before its account was deleted (the JWT
 * filter also serves principals from a short cache) reaches the service, whose own read then
 * finds nobody.
 *
 * <p>A supplier rather than a {@code default} method on the repository, deliberately: Mockito
 * stubs default methods too, so {@code repository.require(id)} would return {@code null} in every
 * unit test that stubs {@code findById} — silently, which is the one way this must not fail.
 */
public final class NotFound {

    private NotFound() {}

    public static Supplier<LocalizedMessage.Rejected> user() {
        return () -> new LocalizedMessage.Rejected("error.not.found.user");
    }

    public static Supplier<LocalizedMessage.Rejected> slot() {
        return () -> new LocalizedMessage.Rejected("error.not.found.slot");
    }

    public static Supplier<LocalizedMessage.Rejected> event() {
        return () -> new LocalizedMessage.Rejected("error.not.found.event");
    }
}
