package pl.nextsteppro.climbing.api.admin;

import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;

/**
 * Refuses an account whose address was never confirmed. Such a user cannot log in at all
 * ({@code AuthService#login} rejects them), so an invitation, a seat or a role handed to them
 * is a record only they could act on — and they never will; the reservation mail lands in an
 * address nobody proved they own. Guards the four places that bind a user to something (both
 * invite syncs, both manual sign-ups, in {@link AdminService}) plus the two that hand out
 * standing (making an admin, flagging an athlete, in {@link AdminUserService}) — one rule,
 * so it lives once.
 *
 * <p>400 rather than 409: the request names a user the API does not accept, which is a bad
 * argument, not a state conflict.
 */
final class VerifiedAccounts {

    private VerifiedAccounts() {}

    static void require(User user, MessageService msg) {
        if (!user.isEmailVerified()) {
            throw new IllegalArgumentException(msg.get("admin.user.unverified", user.getFullName()));
        }
    }
}
