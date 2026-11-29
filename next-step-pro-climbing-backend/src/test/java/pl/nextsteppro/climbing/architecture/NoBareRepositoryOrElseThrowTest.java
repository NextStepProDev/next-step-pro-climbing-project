package pl.nextsteppro.climbing.architecture;

import org.junit.jupiter.api.Test;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * A repository lookup must say what to answer when the row is gone.
 *
 * <p>{@code findById(id).orElseThrow()} throws {@code NoSuchElementException}, which no handler
 * maps, so a missing row became a 500 logged at ERROR instead of a translated 400. There were
 * twenty-six, nearly all on the caller's own id — "it cannot be missing" is true until the account
 * is deleted while one of its requests is in flight. {@code orElseThrow()} on a stream
 * (a {@code min} over a list just checked non-empty) is a different question and is not matched.
 */
class NoBareRepositoryOrElseThrowTest {

    /**
     * {@code .findById(...)} / {@code .findByX(...)} followed directly by an argument-less
     * orElseThrow. The argument may hold one level of calls ({@code email.toLowerCase()},
     * {@code UUID.fromString(raw)}) — forbidding parentheses there let the commonest shape through.
     * The stream terminals {@code findFirst()} / {@code findAny()} are excluded: same prefix, but
     * the {@code min} question, not a lookup.
     */
    private static final Pattern BARE_LOOKUP =
        Pattern.compile("\\.find(?!(?:First|Any)\\(\\s*\\))\\w*\\((?:[^()]|\\([^()]*\\))*\\)\\s*\\.orElseThrow\\(\\s*\\)");

    @Test
    void shouldNameTheRefusalWhenARepositoryLookupFindsNothing() {
        List<String> offenders = new ArrayList<>();

        for (Path file : SourceFiles.mainJavaFiles()) {
            String source = SourceFiles.readWithoutComments(file);
            Matcher matcher = BARE_LOOKUP.matcher(source);
            while (matcher.find()) {
                int line = (int) source.substring(0, matcher.start()).lines().count();
                offenders.add("%s:%d  %s".formatted(file, line, matcher.group()));
            }
        }

        assertTrue(offenders.isEmpty(), """
            Found %d repository lookup(s) ending in a bare orElseThrow(). A missing row then \
            surfaces as NoSuchElementException — an unmapped 500 logged at ERROR.

            Pass the refusal: orElseThrow(NotFound.user()), or a LocalizedMessage.Rejected with \
            the right key.

            %s""".formatted(offenders.size(), String.join("\n", offenders)));
    }

    @Test
    void shouldRecogniseTheShapeItForbids() {
        // A gate whose pattern silently matches nothing is green and guards nothing.
        assertTrue(BARE_LOOKUP.matcher("userRepository.findById(adminId).orElseThrow();").find());
        assertTrue(BARE_LOOKUP.matcher("repo.findByEmail(email)\n    .orElseThrow()").find());
        // A call inside the argument is the common shape, not an edge: normalising or parsing the key.
        assertTrue(BARE_LOOKUP.matcher("repo.findByEmail(email.toLowerCase()).orElseThrow()").find());
        assertTrue(BARE_LOOKUP.matcher("repo.findById(UUID.fromString(raw)).orElseThrow()").find());
        assertFalse(BARE_LOOKUP.matcher("repo.findById(id).orElseThrow(NotFound.user())").find());
        assertFalse(BARE_LOOKUP.matcher("slots.stream().min(TimeSlot.CHRONOLOGICAL).orElseThrow()").find());
        // Stream terminals share the `find` prefix but answer the same question as `min` above.
        assertFalse(BARE_LOOKUP.matcher("slots.stream().findFirst().orElseThrow()").find());
        assertFalse(BARE_LOOKUP.matcher("slots.stream().filter(TimeSlot::isActive).findAny().orElseThrow()").find());
        // ...while a derived query that merely starts with "First" is still a repository lookup.
        assertTrue(BARE_LOOKUP.matcher("repo.findFirstByUserIdOrderByCreatedAtDesc(id).orElseThrow()").find());
    }
}
