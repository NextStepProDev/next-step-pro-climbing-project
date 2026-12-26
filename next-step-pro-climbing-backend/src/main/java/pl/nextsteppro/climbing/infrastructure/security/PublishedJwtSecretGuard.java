package pl.nextsteppro.climbing.infrastructure.security;

import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.util.Set;

/**
 * Refuses to start outside development with a signing secret that is printed in this repository.
 *
 * <p>⚠️ The repository is public, so whoever knows one of these can sign a token for any account,
 * an admin included. They are all long enough for {@link JwtConfig}, and copying
 * {@code .env.example} without reading it is an ordinary mistake that nothing else would notice:
 * the application works perfectly with such a secret.
 */
@Component
@Profile("!dev & !test")
class PublishedJwtSecretGuard {

    /** Every value ever committed, the git history included. Removing one from a file does not unpublish it. */
    private static final Set<String> PUBLISHED = Set.of(
        "dev-secret-key-change-in-production-minimum-32-characters",
        "test-only-jwt-secret-never-used-outside-the-test-suite",
        "DockerSecretStrongKeyForJWTTokenGenerationMustBeAtLeast256BitsLong"
    );

    PublishedJwtSecretGuard(JwtConfig jwtConfig) {
        if (PUBLISHED.contains(jwtConfig.getSecret().strip())) {
            throw new IllegalStateException("JWT_SECRET is a value published in the repository. "
                + "Generate a private one: openssl rand -hex 32");
        }
    }
}
