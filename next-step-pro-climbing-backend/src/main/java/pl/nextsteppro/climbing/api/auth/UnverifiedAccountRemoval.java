package pl.nextsteppro.climbing.api.auth;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import pl.nextsteppro.climbing.api.reservation.UserSeatReleaseService;
import pl.nextsteppro.climbing.api.trainingcalendar.CommentFileSupport;
import pl.nextsteppro.climbing.domain.auth.AuthTokenRepository;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;

/**
 * Deletes one registration nobody ever confirmed. Shared by the nightly retention sweep and by
 * Google sign-in ({@link OAuthAccounts}), so the two cannot drift apart on the order of the steps.
 *
 * <p>Same sequence as {@code UserService#deleteAccount} and the admin's delete: cancelling the
 * reservations is only half the job, the freed seats have to reach the queues. No "your account was
 * deleted" mail — nobody proved they own this address, which is the whole reason the account is going.
 *
 * <p>Joins the caller's transaction and never opens one: the caller also owns clearing the caches.
 */
@Component
public class UnverifiedAccountRemoval {

    private final UserSeatReleaseService userSeatReleaseService;
    private final CommentFileSupport commentFileSupport;
    private final AuthTokenRepository authTokenRepository;
    private final UserRepository userRepository;

    public UnverifiedAccountRemoval(UserSeatReleaseService userSeatReleaseService, CommentFileSupport commentFileSupport,
                                    AuthTokenRepository authTokenRepository, UserRepository userRepository) {
        this.userSeatReleaseService = userSeatReleaseService;
        this.commentFileSupport = commentFileSupport;
        this.authTokenRepository = authTokenRepository;
        this.userRepository = userRepository;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void remove(User user) {
        userSeatReleaseService.releaseSeatsAndNotifyWaitlists(user.getId());
        commentFileSupport.purgeForUser(user.getId());
        authTokenRepository.deleteAllByUserId(user.getId());
        userRepository.delete(user);
    }
}
