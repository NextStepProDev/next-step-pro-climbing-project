package pl.nextsteppro.climbing.api.reservation;

/**
 * Somebody else took the offered seat first. A type of its own because it is the one refusal that
 * also writes: the loser goes back to WAITING, so the transaction must commit
 * ({@code noRollbackFor}). As a plain {@link IllegalStateException} it undid that write, and the
 * person kept an open offer for a seat that was gone. Answers 409 like its parent.
 */
public class WaitlistRaceLostException extends IllegalStateException {
    public WaitlistRaceLostException(String message) {
        super(message);
    }
}
