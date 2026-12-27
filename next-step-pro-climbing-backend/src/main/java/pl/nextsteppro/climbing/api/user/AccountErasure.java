package pl.nextsteppro.climbing.api.user;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import pl.nextsteppro.climbing.api.contact.ContactConversationErasure;
import pl.nextsteppro.climbing.api.reservation.UserSeatReleaseService;
import pl.nextsteppro.climbing.api.trainingcalendar.AttachmentSupport;
import pl.nextsteppro.climbing.api.trainingcalendar.CommentFileSupport;
import pl.nextsteppro.climbing.domain.auth.AuthTokenRepository;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.infrastructure.security.JwtAuthenticationFilter;
import pl.nextsteppro.climbing.infrastructure.storage.FileStorageService;
import pl.nextsteppro.climbing.infrastructure.storage.StoredFiles;

import java.util.UUID;

/**
 * Removes a confirmed account and everything the database cascade cannot reach. One place for both
 * ways an account goes (its owner, an admin): they used to carry a copy each, and the admin's copy
 * left the profile photo on a public address for good.
 *
 * <p>A registration nobody confirmed is {@code UnverifiedAccountRemoval}'s job, and it must stay
 * separate: it may not touch the guest conversation under that address, because nobody proved
 * the address is theirs.
 *
 * <p>Joins the caller's transaction; the caller also sends the mail and clears the caches.
 */
@Component
public class AccountErasure {

    static final String AVATAR_FOLDER = "avatars";

    private final UserSeatReleaseService userSeatReleaseService;
    private final CommentFileSupport commentFileSupport;
    private final AttachmentSupport attachmentSupport;
    private final ContactConversationErasure contactConversationErasure;
    private final FileStorageService fileStorageService;
    private final AuthTokenRepository authTokenRepository;
    private final UserRepository userRepository;
    private final JwtAuthenticationFilter jwtAuthenticationFilter;

    public AccountErasure(UserSeatReleaseService userSeatReleaseService,
                          CommentFileSupport commentFileSupport,
                          AttachmentSupport attachmentSupport,
                          ContactConversationErasure contactConversationErasure,
                          FileStorageService fileStorageService,
                          AuthTokenRepository authTokenRepository,
                          UserRepository userRepository,
                          JwtAuthenticationFilter jwtAuthenticationFilter) {
        this.userSeatReleaseService = userSeatReleaseService;
        this.commentFileSupport = commentFileSupport;
        this.attachmentSupport = attachmentSupport;
        this.contactConversationErasure = contactConversationErasure;
        this.fileStorageService = fileStorageService;
        this.authTokenRepository = authTokenRepository;
        this.userRepository = userRepository;
        this.jwtAuthenticationFilter = jwtAuthenticationFilter;
    }

    /** @return how many reservations were cancelled on the way */
    @Transactional(propagation = Propagation.MANDATORY)
    public int erase(User user) {
        UUID userId = user.getId();
        // First, while the rows exist: the freed seats have to be offered to whoever is queued for
        // them. The ordering inside is load-bearing, see UserSeatReleaseService.
        int cancelledReservations = userSeatReleaseService.releaseSeatsAndNotifyWaitlists(userId);

        // The rows below go with the cascade, their files on disk do not. The orphan sweeps would
        // catch a miss, but "eventually" is the wrong answer to an erasure request.
        if (user.getAvatarFilename() != null) {
            StoredFiles.deleteQuietly(fileStorageService, user.getAvatarFilename(), AVATAR_FOLDER, "avatar");
        }
        commentFileSupport.purgeForUser(userId);
        // Reference-counted: one file can also hang off a template or a copy on somebody else's calendar.
        attachmentSupport.purgeForUser(userId);
        // What they wrote from the contact form while signed out sits in a guest conversation under
        // their address, out of reach of the cascade.
        contactConversationErasure.eraseChatOf(user);

        authTokenRepository.deleteAllByUserId(userId);
        userRepository.delete(user);
        // Without this the deleted account stays signed in for up to the filter's 60 s cache.
        jwtAuthenticationFilter.evictUser(userId);
        return cancelledReservations;
    }
}
