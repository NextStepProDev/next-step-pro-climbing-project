package pl.nextsteppro.climbing.infrastructure.security;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PublishedJwtSecretGuardTest {

    private static PublishedJwtSecretGuard startWith(String secret) {
        JwtConfig config = new JwtConfig();
        config.setSecret(secret);
        return new PublishedJwtSecretGuard(config);
    }

    /** Reads the files rather than repeating the values: a new secret in either one must be refused too. */
    private static String committedSecret(String file) throws IOException {
        Matcher secret = Pattern.compile("(?m)^ {4}secret: (\\S+)$").matcher(Files.readString(Path.of(file)));
        assertTrue(secret.find(), "No app.jwt.secret found in " + file);
        return secret.group(1);
    }

    @Test
    void shouldRefuseEverySecretCommittedToTheRepository() throws IOException {
        String dev = committedSecret("src/main/resources/application-dev.yml");
        String test = committedSecret("src/test/resources/application-test.yml");

        assertThrows(IllegalStateException.class, () -> startWith(dev));
        assertThrows(IllegalStateException.class, () -> startWith(test));
        // No longer in .env.example, but the history keeps it.
        assertThrows(IllegalStateException.class,
            () -> startWith("DockerSecretStrongKeyForJWTTokenGenerationMustBeAtLeast256BitsLong"));
    }

    @Test
    void shouldLeaveTheExampleSecretEmptySoAnUnreadCopyDoesNotStart() throws IOException {
        String example = Files.readString(Path.of("../next-step-pro-climbing-hub/.env.example"));

        assertTrue(Pattern.compile("(?m)^JWT_SECRET=$").matcher(example).find(),
            "JwtConfig refuses an empty secret; a usable example value would be copied to a server");
    }

    @Test
    void shouldStartWithAPrivateSecret() {
        assertDoesNotThrow(() -> startWith("8f1c".repeat(16)));
    }
}
