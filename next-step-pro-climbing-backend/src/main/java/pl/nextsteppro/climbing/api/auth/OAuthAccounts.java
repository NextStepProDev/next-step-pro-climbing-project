package pl.nextsteppro.climbing.api.auth;

import org.springframework.cache.annotation.CacheEvict;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pl.nextsteppro.climbing.config.EvictCalendarCaches;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;

/**
 * Writes the accounts that come from an OAuth sign-in, each in one transaction.
 *
 * <p>Its own bean because {@code OAuth2UserService#loadUser} talks to the provider over the network
 * and must not hold a database connection while it does.
 */
@Service
public class OAuthAccounts {

    private final UserRepository userRepository;
    private final AccountConfirmation accountConfirmation;
    private final UnverifiedAccountRemoval unverifiedAccountRemoval;

    public OAuthAccounts(UserRepository userRepository, AccountConfirmation accountConfirmation,
                         UnverifiedAccountRemoval unverifiedAccountRemoval) {
        this.userRepository = userRepository;
        this.accountConfirmation = accountConfirmation;
        this.unverifiedAccountRemoval = unverifiedAccountRemoval;
    }

    /**
     * Saves a brand-new account.
     *
     * @param providerVouched whether the provider stated it verified the address. Otherwise the
     *                        account stays unconfirmed: our own flag must not claim more than we know.
     */
    @Transactional
    public User create(User account, boolean providerVouched) {
        return save(account, providerVouched);
    }

    /**
     * Discards a registration that never confirmed its address and creates the owner's account in
     * its place.
     *
     * <p>⚠️ Replaced, never linked. Whoever registered it never proved the address is theirs, so
     * their password, name and consents must not end up on an account the provider has just proven
     * belongs to somebody. The person who did register it themselves loses nothing: an unconfirmed
     * account cannot sign in, so there is nothing in it. Unconfirmed admins go too, unlike in the
     * nightly sweep — the role comes from the configured list, not from the row.
     */
    @Transactional
    @EvictCalendarCaches
    @CacheEvict(value = "publicAscents", allEntries = true)
    public User replaceUnconfirmed(User unconfirmed, User account) {
        unverifiedAccountRemoval.remove(unconfirmed);
        // Hibernate writes inserts before deletes, so without this the new row would meet the old
        // one on the unique e-mail.
        userRepository.flush();
        return save(account, true);
    }

    private User save(User account, boolean providerVouched) {
        // Flushed before confirming: the confirmation writes an activity entry pointing at this
        // user, and that row cannot reference an account the database has not seen yet.
        User saved = userRepository.saveAndFlush(account);
        if (providerVouched) {
            accountConfirmation.confirm(saved, AccountConfirmation.ConfirmationSource.OAUTH);
        }
        return saved;
    }
}
