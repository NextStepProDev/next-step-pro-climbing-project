package pl.nextsteppro.climbing.api.auth;

import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import pl.nextsteppro.climbing.api.NotFound;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.infrastructure.i18n.LocalizedMessage;

import java.util.UUID;
import java.util.function.Function;
import java.util.function.Supplier;

/**
 * The one place an account's password is compared: login, password change and account deletion all
 * share its five attempts and the 15-minute lock after them.
 *
 * <p>⚠️ The attempt is counted BEFORE the password is compared, under a row lock. Counting the wrong
 * ones afterwards let every request that arrived meanwhile read "four so far" and guess as well, so
 * twenty at once were twenty guesses.
 *
 * <p>⚠️ Call it with no transaction open. Hashing takes a few hundred milliseconds and may queue
 * ({@code ThrottledPasswordEncoder}), and a caller's transaction would hold one of the eight database
 * connections all that time; each step here also needs a connection of its own, so eight such callers
 * would wait for each other. It also must not be rolled back with the caller, whose refusal is an
 * exception — hence {@code REQUIRES_NEW}.
 */
@Component
public class PasswordAttempts {

    private static final Logger log = LoggerFactory.getLogger(PasswordAttempts.class);

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final TransactionTemplate ownTransaction;

    public PasswordAttempts(UserRepository userRepository, PasswordEncoder passwordEncoder,
                            PlatformTransactionManager transactionManager) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.ownTransaction = new TransactionTemplate(transactionManager);
        this.ownTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    /**
     * Returns when the password is right, and the count starts over. Otherwise throws: {@code wrong},
     * or the lock with its remaining minutes when the account is locked or this attempt locked it.
     */
    public void require(UUID userId, @Nullable String password, Supplier<? extends RuntimeException> wrong) {
        User counted = locked(userId, user -> {
            refuseWhileLocked(user);
            user.incrementFailedLoginAttempts();
            return user;
        });

        if (matches(userId, password, counted.getPasswordHash())) {
            locked(userId, user -> {
                user.resetFailedLoginAttempts();
                return user;
            });
            return;
        }
        if (counted.isAccountLocked()) {
            log.warn("Account locked due to failed attempts: {}", userId);
        }
        refuseWhileLocked(counted);
        throw wrong.get();
    }

    private boolean matches(UUID userId, @Nullable String password, @Nullable String hash) {
        if (password == null || hash == null) {
            return false;
        }
        try {
            return passwordEncoder.matches(password, hash);
        } catch (LocalizedMessage.Conflict busy) {
            // Nothing was compared, so nothing was guessed: an overloaded server must not lock people out.
            locked(userId, user -> {
                user.takeBackLoginAttempt();
                return user;
            });
            throw busy;
        }
    }

    private static void refuseWhileLocked(User user) {
        if (user.isAccountLocked()) {
            throw new LocalizedMessage.Conflict("auth.login.locked", user.getRemainingLockoutMinutes());
        }
    }

    private User locked(UUID userId, Function<User, User> step) {
        return ownTransaction.execute(status ->
            step.apply(userRepository.findByIdForUpdate(userId).orElseThrow(NotFound.user())));
    }
}
